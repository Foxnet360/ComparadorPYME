/**
 * Renewal Repository (renovacion-polizas PR-4, task 1.16)
 * Database operations for `renewals` + `renewal_events`.
 *
 * AUTH-2: every operation is scoped by the session-derived userId argument;
 * ownership is never taken from the client.
 * R3.1: applyTransition persists the state change AND the audit event
 * (from/to/actor/timestamp) so the lifecycle is fully traceable.
 * R3.3: createRenewal maps the one-open-per-(policy, cycle) unique partial
 * index violation (23505) to a domain conflict instead of throwing.
 */

import { supabase, handleDbError } from './baseRepository';
import { listPolicies } from './policyRepository';
import type { TablesInsert, TablesUpdate, Json } from '../types/database';
import type { RenewalOutcome, RenewalState, TransitionPlan } from '../services/renewalStateMachine';

export interface RenewalRecord {
  id: string;
  user_id: string;
  org_id: string | null;
  policy_id: string;
  cycle_start: string;
  state: RenewalState;
  outcome: RenewalOutcome | null;
  final_premium: number | null;
  loss_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface RenewalEventRecord {
  id: string;
  renewal_id: string;
  from_state: RenewalState | null;
  to_state: RenewalState;
  actor_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

const COLUMNS = '*';

/** Postgres unique_violation — raised by the one-open-per-cycle index. */
const UNIQUE_VIOLATION = '23505';

export type CreateRenewalResult =
  | { kind: 'created'; renewal: RenewalRecord }
  | { kind: 'conflict' };

async function getTechnicalAccessiblePolicyIds(
  userId: string,
  orgId?: string | null,
  role?: string | null
): Promise<Set<string>> {
  const policies = await listPolicies(userId, orgId, role);
  return new Set(policies.map((p) => p.id));
}

function canTechnicalAccessRenewal(
  userId: string,
  renewal: RenewalRecord,
  accessiblePolicyIds: Set<string>
): boolean {
  if (renewal.user_id === userId) return true;
  if (renewal.policy_id && accessiblePolicyIds.has(renewal.policy_id)) return true;
  return false;
}

export async function listRenewals(
  userId: string,
  state?: RenewalState,
  orgId?: string | null,
  role?: string | null,
  options?: { limit?: number; offset?: number }
): Promise<RenewalRecord[]> {
  let query = supabase.from('renewals').select(COLUMNS);

  if (orgId) {
    query = query.or(`org_id.eq.${orgId},user_id.eq.${userId}`);
  } else {
    query = query.eq('user_id', userId);
  }

  query = query.order('cycle_start', { ascending: true });
  if (state) {
    query = (query as unknown as { eq: (c: string, v: unknown) => typeof query }).eq(
      'state',
      state
    );
  }

  const limit = options?.limit;
  const offset = options?.offset ?? 0;
  if (
    limit !== undefined &&
    limit > 0 &&
    offset >= 0 &&
    typeof (query as { range?: unknown }).range === 'function'
  ) {
    query = (query as unknown as { range: (from: number, to: number) => typeof query }).range(
      offset,
      offset + limit - 1
    );
  }

  const { data, error } = await query;
  if (error) {
    handleDbError(error, 'Failed to list renewals');
  }
  const rows = (data as unknown as RenewalRecord[]) || [];
  if (role === 'ally_technical') {
    const accessiblePolicyIds = await getTechnicalAccessiblePolicyIds(userId, orgId, role);
    return rows.filter((r) => canTechnicalAccessRenewal(userId, r, accessiblePolicyIds));
  }
  return rows;
}

export async function getRenewalById(
  userId: string,
  id: string,
  orgId?: string | null,
  role?: string | null
): Promise<RenewalRecord | null> {
  let query = supabase.from('renewals').select(COLUMNS).eq('id', id);

  if (orgId) {
    query = query.or(`org_id.eq.${orgId},user_id.eq.${userId}`);
  } else {
    query = query.eq('user_id', userId);
  }

  const { data, error } = await query.single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    handleDbError(error, 'Failed to fetch renewal by id');
  }
  const record = data as unknown as RenewalRecord | null;
  if (record && role === 'ally_technical') {
    const accessiblePolicyIds = await getTechnicalAccessiblePolicyIds(userId, orgId, role);
    if (!canTechnicalAccessRenewal(userId, record, accessiblePolicyIds)) {
      return null;
    }
  }
  return record;
}

/**
 * R3.3: inserts an open renewal for (policy, cycle). The unique partial index
 * guarantees at most one open row; a violation means the cycle is already
 * tracked and is reported as a conflict, not an error.
 */
export async function createRenewal(
  userId: string,
  input: { policy_id: string; cycle_start: string },
  orgId?: string | null
): Promise<CreateRenewalResult> {
  const payload: TablesInsert<'renewals'> = {
    user_id: userId,
    policy_id: input.policy_id,
    cycle_start: input.cycle_start,
    state: 'detected',
  };
  if (orgId) payload.org_id = orgId;

  const { data, error } = await supabase.from('renewals').insert(payload).select(COLUMNS).single();

  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      return { kind: 'conflict' };
    }
    handleDbError(error, 'Failed to create renewal');
  }
  return { kind: 'created', renewal: data as unknown as RenewalRecord };
}

/**
 * R3.1: applies a validated transition plan to an owned renewal and appends
 * the audit event. Returns null when the renewal is missing or not owned —
 * no event is written in that case (no existence leak, no orphan audit).
 */
export async function applyTransition(
  userId: string,
  renewalId: string,
  plan: TransitionPlan,
  actorId: string,
  orgId?: string | null,
  role?: string | null
): Promise<RenewalRecord | null> {
  if (role === 'ally_technical') {
    const allowed = await getRenewalById(userId, renewalId, orgId, role);
    if (!allowed) return null;
  }

  const patch: TablesUpdate<'renewals'> = {
    state: plan.patch.state,
    updated_at: new Date().toISOString(),
  };
  if (plan.patch.outcome !== undefined) patch.outcome = plan.patch.outcome;
  if (plan.patch.final_premium !== undefined) patch.final_premium = plan.patch.final_premium;
  if (plan.patch.loss_reason !== undefined) patch.loss_reason = plan.patch.loss_reason;

  let updateQuery = supabase.from('renewals').update(patch).eq('id', renewalId);

  if (orgId) {
    updateQuery = updateQuery.or(`org_id.eq.${orgId},user_id.eq.${userId}`);
  } else {
    updateQuery = updateQuery.eq('user_id', userId);
  }

  const { data, error } = await updateQuery.select(COLUMNS).single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    handleDbError(error, 'Failed to apply renewal transition');
  }

  const eventPayload: Record<string, unknown> = {};
  if (plan.patch.outcome !== undefined) eventPayload.outcome = plan.patch.outcome;
  if (plan.patch.final_premium !== undefined) eventPayload.final_premium = plan.patch.final_premium;
  if (plan.patch.loss_reason !== undefined) eventPayload.loss_reason = plan.patch.loss_reason;

  const { error: eventError } = await supabase.from('renewal_events').insert({
    renewal_id: renewalId,
    from_state: plan.from,
    to_state: plan.to,
    actor_id: actorId,
    payload: eventPayload as unknown as Json,
  });

  if (eventError) {
    handleDbError(eventError, 'Failed to record renewal event');
  }

  return data as unknown as RenewalRecord;
}

export async function listRenewalEvents(renewalId: string): Promise<RenewalEventRecord[]> {
  const { data, error } = await supabase
    .from('renewal_events')
    .select(COLUMNS)
    .eq('renewal_id', renewalId)
    .order('created_at', { ascending: true });

  if (error) {
    handleDbError(error, 'Failed to list renewal events');
  }
  return (data as unknown as RenewalEventRecord[]) || [];
}

/**
 * System-job reads for the detection scheduler (task 1.18). Intentionally NOT
 * user-scoped: the job runs with the service role and scans across tenants;
 * tenant isolation (XC-1) is preserved because each detected renewal inherits
 * the user_id of its policy. Never call these from session-scoped routes.
 */
export async function listPoliciesWithEndDate(): Promise<
  Array<{ id: string; user_id: string; org_id: string | null; end_date: string | null }>
> {
  const { data, error } = await supabase
    .from('policies')
    .select('id, user_id, org_id, end_date')
    .not('end_date', 'is', null);

  if (error) {
    handleDbError(error, 'Failed to list policies with end_date');
  }
  return (
    (data as unknown as Array<{
      id: string;
      user_id: string;
      org_id: string | null;
      end_date: string | null;
    }>) || []
  );
}

export async function listOpenRenewalsForPolicies(
  policyIds: string[]
): Promise<Array<{ policy_id: string; cycle_start: string }>> {
  if (policyIds.length === 0) {
    return [];
  }
  const { data, error } = await supabase
    .from('renewals')
    .select('policy_id, cycle_start')
    .in('policy_id', policyIds)
    .neq('state', 'closed');

  if (error) {
    handleDbError(error, 'Failed to list open renewals for policies');
  }
  return (data as unknown as Array<{ policy_id: string; cycle_start: string }>) || [];
}

/**
 * System-job read for the campaign scheduler (task 1.19): every non-closed
 * renewal of a tenant. Scheduler-only — routes use listRenewals instead.
 */
export async function listOpenRenewals(userId: string): Promise<RenewalRecord[]> {
  const { data, error } = await supabase
    .from('renewals')
    .select(COLUMNS)
    .eq('user_id', userId)
    .neq('state', 'closed')
    .order('cycle_start', { ascending: true });

  if (error) {
    handleDbError(error, 'Failed to list open renewals');
  }
  return (data as unknown as RenewalRecord[]) || [];
}
