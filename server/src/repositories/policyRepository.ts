/**
 * Policy Repository
 * Database operations for the policies table (renovacion-polizas PR-1).
 *
 * AUTH-2: ownership comes ONLY from the session-derived `userId` argument.
 * R1.3: provenance ('analysis' | 'incumbent_pdf' | 'manual') is recorded,
 * with an optional source_analysis_id link for promoted quotes.
 * R1.4: persistence is whitelisted — ramo-specific data lives only in the
 * minimized ramo_details jsonb; extraneous top-level fields are stripped.
 */

import { supabase, handleDbError } from './baseRepository';
import { listClients } from './clientRepository';
import type { TablesInsert, TablesUpdate, Json } from '../types/database';

/** The 10 ramos supported transversally from day one. */
export const POLICY_RAMOS = [
  'autos',
  'pyme',
  'copropiedades',
  'salud',
  'vida_grupo',
  'transporte',
  'casco',
  'casco_embarcacion',
  'equipo',
  'equipo_maquinaria',
  'cumplimiento',
  'hogar',
] as const;

export type PolicyRamo = (typeof POLICY_RAMOS)[number];

export type PolicyProvenance = 'analysis' | 'incumbent_pdf' | 'manual';

/** Minimized per-ramo data (R1.4). Shape validated per ramo at the API layer. */
export type RamoDetails = Record<string, unknown>;

export interface PolicyRecord {
  id: string;
  user_id: string;
  org_id: string | null;
  client_id: string;
  ramo: string;
  insurer: string;
  policy_number: string | null;
  premium: number | null;
  start_date: string | null;
  end_date: string | null;
  coverages: unknown[];
  deductibles: unknown[];
  provenance: PolicyProvenance;
  source_analysis_id: string | null;
  ramo_details: RamoDetails;
  created_at: string;
  updated_at: string;
}

/** Only these fields may be persisted. No ownership columns. */
export interface CreatePolicyInput {
  client_id: string;
  ramo: string;
  insurer: string;
  policy_number?: string | null;
  premium?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  coverages?: unknown[];
  deductibles?: unknown[];
  provenance?: PolicyProvenance;
  source_analysis_id?: string | null;
  ramo_details?: RamoDetails;
}

/** client_id and ownership columns are immutable after creation. */
export interface UpdatePolicyInput {
  ramo?: string;
  insurer?: string;
  policy_number?: string | null;
  premium?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  coverages?: unknown[];
  deductibles?: unknown[];
  provenance?: PolicyProvenance;
  source_analysis_id?: string | null;
  ramo_details?: RamoDetails;
}

const POLICY_COLUMNS = '*';

export async function createPolicy(
  userId: string,
  input: CreatePolicyInput,
  orgId?: string | null
): Promise<PolicyRecord | null> {
  const payload: TablesInsert<'policies'> = {
    user_id: userId,
    client_id: input.client_id,
    ramo: input.ramo,
    insurer: input.insurer,
    provenance: input.provenance ?? 'manual',
  };
  if (orgId) payload.org_id = orgId;
  if (input.policy_number !== undefined) payload.policy_number = input.policy_number;
  if (input.premium !== undefined) payload.premium = input.premium;
  if (input.start_date !== undefined) payload.start_date = input.start_date;
  if (input.end_date !== undefined) payload.end_date = input.end_date;
  if (input.coverages !== undefined) payload.coverages = input.coverages as unknown as Json;
  if (input.deductibles !== undefined) payload.deductibles = input.deductibles as unknown as Json;
  if (input.source_analysis_id !== undefined) payload.source_analysis_id = input.source_analysis_id;
  if (input.ramo_details !== undefined)
    payload.ramo_details = input.ramo_details as unknown as Json;

  const { data, error } = await supabase
    .from('policies')
    .insert(payload)
    .select(POLICY_COLUMNS)
    .single();

  if (error) {
    handleDbError(error, 'Failed to create policy');
  }

  return data as unknown as PolicyRecord | null;
}

async function getTechnicalAccessibleClientIds(
  userId: string,
  orgId?: string | null,
  role?: string | null
): Promise<Set<string>> {
  const clients = await listClients(userId, orgId, role);
  return new Set(clients.map((c) => c.id));
}

function canTechnicalAccessPolicy(
  userId: string,
  policy: PolicyRecord,
  accessibleClientIds: Set<string>
): boolean {
  if (policy.user_id === userId) return true;
  if (policy.client_id && accessibleClientIds.has(policy.client_id)) return true;
  return false;
}

export async function listPolicies(
  userId: string,
  orgId?: string | null,
  role?: string | null,
  options?: { limit?: number; offset?: number }
): Promise<PolicyRecord[]> {
  let query = supabase.from('policies').select(POLICY_COLUMNS);

  if (orgId) {
    query = query.or(`org_id.eq.${orgId},user_id.eq.${userId}`);
  } else {
    query = query.eq('user_id', userId);
  }

  let orderedQuery = query.order('end_date', { ascending: true });
  const limit = options?.limit;
  const offset = options?.offset ?? 0;
  if (
    limit !== undefined &&
    limit > 0 &&
    offset >= 0 &&
    typeof (orderedQuery as { range?: unknown }).range === 'function'
  ) {
    orderedQuery = (
      orderedQuery as unknown as { range: (from: number, to: number) => typeof orderedQuery }
    ).range(offset, offset + limit - 1);
  }

  const { data, error } = await orderedQuery;

  if (error) {
    handleDbError(error, 'Failed to list policies');
  }

  const rows = (data as unknown as PolicyRecord[]) || [];
  if (role === 'ally_technical') {
    const accessibleClientIds = await getTechnicalAccessibleClientIds(userId, orgId, role);
    return rows.filter((p) => canTechnicalAccessPolicy(userId, p, accessibleClientIds));
  }
  return rows;
}

export async function getPolicyById(
  userId: string,
  id: string,
  orgId?: string | null,
  role?: string | null
): Promise<PolicyRecord | null> {
  let query = supabase.from('policies').select(POLICY_COLUMNS).eq('id', id);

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
    handleDbError(error, 'Failed to fetch policy by id');
  }

  const record = data as unknown as PolicyRecord | null;
  if (record && role === 'ally_technical') {
    const accessibleClientIds = await getTechnicalAccessibleClientIds(userId, orgId, role);
    if (!canTechnicalAccessPolicy(userId, record, accessibleClientIds)) {
      return null;
    }
  }
  return record;
}

export async function updatePolicy(
  userId: string,
  id: string,
  input: UpdatePolicyInput,
  orgId?: string | null,
  role?: string | null
): Promise<PolicyRecord | null> {
  if (role === 'ally_technical') {
    const allowed = await getPolicyById(userId, id, orgId, role);
    if (!allowed) return null;
  }

  const payload: TablesUpdate<'policies'> = { updated_at: new Date().toISOString() };
  if (input.ramo !== undefined) payload.ramo = input.ramo;
  if (input.insurer !== undefined) payload.insurer = input.insurer;
  if (input.policy_number !== undefined) payload.policy_number = input.policy_number;
  if (input.premium !== undefined) payload.premium = input.premium;
  if (input.start_date !== undefined) payload.start_date = input.start_date;
  if (input.end_date !== undefined) payload.end_date = input.end_date;
  if (input.coverages !== undefined) payload.coverages = input.coverages as unknown as Json;
  if (input.deductibles !== undefined) payload.deductibles = input.deductibles as unknown as Json;
  if (input.provenance !== undefined) payload.provenance = input.provenance;
  if (input.source_analysis_id !== undefined) payload.source_analysis_id = input.source_analysis_id;
  if (input.ramo_details !== undefined)
    payload.ramo_details = input.ramo_details as unknown as Json;

  let query = supabase.from('policies').update(payload).eq('id', id);

  if (orgId) {
    query = query.or(`org_id.eq.${orgId},user_id.eq.${userId}`);
  } else {
    query = query.eq('user_id', userId);
  }

  const { data, error } = await query.select(POLICY_COLUMNS).single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    handleDbError(error, 'Failed to update policy');
  }

  return data as unknown as PolicyRecord | null;
}

export async function deletePolicy(
  userId: string,
  id: string,
  orgId?: string | null,
  role?: string | null
): Promise<boolean> {
  if (role === 'ally_technical') {
    const allowed = await getPolicyById(userId, id, orgId, role);
    if (!allowed) return false;
  }

  let query = supabase.from('policies').delete().eq('id', id);

  if (orgId) {
    query = query.or(`org_id.eq.${orgId},user_id.eq.${userId}`);
  } else {
    query = query.eq('user_id', userId);
  }

  const { error } = await query;

  if (error) {
    handleDbError(error, 'Failed to delete policy');
  }

  return true;
}

/**
 * System-job read for the campaign scheduler (renovacion-polizas PR-4):
 * batch fetch of policies by id. Scheduler-only — routes use the
 * user-scoped accessors above.
 */
export async function listPoliciesByIds(ids: string[]): Promise<PolicyRecord[]> {
  if (ids.length === 0) {
    return [];
  }
  const { data, error } = await supabase.from('policies').select(POLICY_COLUMNS).in('id', ids);

  if (error) {
    handleDbError(error, 'Failed to list policies by ids');
  }
  return (data as unknown as PolicyRecord[]) || [];
}
