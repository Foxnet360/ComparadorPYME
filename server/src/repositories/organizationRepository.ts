/**
 * Organization Repository
 * Database operations for public.organizations and public.organization_members
 */

import { supabase, handleDbError } from './baseRepository';
import type { TablesInsert, TablesUpdate, Json } from '../types/database';

export interface OrganizationRecord {
  id: string;
  name: string;
  nit: string | null;
  contact_email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface OrganizationMemberRecord {
  id: string;
  org_id: string;
  user_id: string;
  role: 'super_admin' | 'ally_admin' | 'ally_technical';
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  created_at: string;
  updated_at: string;
}

export interface CreateOrganizationInput {
  name: string;
  nit?: string | null;
  contact_email?: string | null;
  phone?: string | null;
  settings?: Record<string, unknown>;
}

export interface AddMemberInput {
  org_id: string;
  user_id: string;
  role: 'super_admin' | 'ally_admin' | 'ally_technical';
}

const ORG_COLUMNS = '*';
const MEMBER_COLUMNS = '*';

export async function createOrganization(
  input: CreateOrganizationInput
): Promise<OrganizationRecord | null> {
  const payload: TablesInsert<'organizations'> = {
    name: input.name,
    status: 'ACTIVE',
    settings: (input.settings || {}) as unknown as Json,
  };
  if (input.nit !== undefined) payload.nit = input.nit;
  if (input.contact_email !== undefined) payload.contact_email = input.contact_email;
  if (input.phone !== undefined) payload.phone = input.phone;

  const { data, error } = await supabase
    .from('organizations')
    .insert(payload)
    .select(ORG_COLUMNS)
    .single();

  if (error) {
    handleDbError(error, 'Failed to create organization');
  }

  return data as unknown as OrganizationRecord | null;
}

export async function getOrganizationById(id: string): Promise<OrganizationRecord | null> {
  const { data, error } = await supabase
    .from('organizations')
    .select(ORG_COLUMNS)
    .eq('id', id)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    handleDbError(error, 'Failed to fetch organization by id');
  }

  return data as unknown as OrganizationRecord | null;
}

export async function listOrganizations(): Promise<OrganizationRecord[]> {
  const { data, error } = await supabase
    .from('organizations')
    .select(ORG_COLUMNS)
    .order('created_at', { ascending: false });

  if (error) {
    handleDbError(error, 'Failed to list organizations');
  }

  return (data as unknown as OrganizationRecord[]) || [];
}

export async function updateOrganization(
  id: string,
  input: Partial<CreateOrganizationInput> & { status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' }
): Promise<OrganizationRecord | null> {
  const payload: TablesUpdate<'organizations'> = {
    updated_at: new Date().toISOString(),
  };
  if (input.name !== undefined) payload.name = input.name;
  if (input.nit !== undefined) payload.nit = input.nit;
  if (input.contact_email !== undefined) payload.contact_email = input.contact_email;
  if (input.phone !== undefined) payload.phone = input.phone;
  if (input.status !== undefined) payload.status = input.status;
  if (input.settings !== undefined) payload.settings = input.settings as unknown as Json;

  const { data, error } = await supabase
    .from('organizations')
    .update(payload)
    .eq('id', id)
    .select(ORG_COLUMNS)
    .single();

  if (error) {
    handleDbError(error, 'Failed to update organization');
  }

  return data as unknown as OrganizationRecord | null;
}

export async function deleteOrganization(id: string): Promise<boolean> {
  const { error } = await supabase.from('organizations').delete().eq('id', id);

  if (error) {
    handleDbError(error, 'Failed to delete organization');
  }

  return true;
}

export async function addOrganizationMember(
  input: AddMemberInput
): Promise<OrganizationMemberRecord | null> {
  const payload: TablesInsert<'organization_members'> = {
    org_id: input.org_id,
    user_id: input.user_id,
    role: input.role,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('organization_members')
    .upsert(payload, { onConflict: 'org_id,user_id' })
    .select(MEMBER_COLUMNS)
    .single();

  if (error) {
    handleDbError(error, 'Failed to add organization member');
  }

  return data as unknown as OrganizationMemberRecord | null;
}

export async function listOrganizationMembers(orgId: string): Promise<OrganizationMemberRecord[]> {
  const { data, error } = await supabase
    .from('organization_members')
    .select(MEMBER_COLUMNS)
    .eq('org_id', orgId)
    .order('created_at', { ascending: false });

  if (error) {
    handleDbError(error, 'Failed to list organization members');
  }

  return (data as unknown as OrganizationMemberRecord[]) || [];
}

export async function removeOrganizationMember(orgId: string, userId: string): Promise<boolean> {
  const { error } = await supabase
    .from('organization_members')
    .delete()
    .eq('org_id', orgId)
    .eq('user_id', userId);

  if (error) {
    handleDbError(error, 'Failed to remove organization member');
  }

  return true;
}

export async function getUserOrganization(
  userId: string
): Promise<{ organization: OrganizationRecord; role: string } | null> {
  const { data: members, error: memberError } = await supabase
    .from('organization_members')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (memberError || !members || members.length === 0) {
    return null;
  }

  const activeMembers = (members as unknown as OrganizationMemberRecord[]).filter(
    (m) => !m.status || m.status === 'ACTIVE'
  );
  if (activeMembers.length === 0) {
    return null;
  }

  const typedMember = activeMembers[0]!;
  const org = await getOrganizationById(typedMember.org_id);
  if (!org) {
    return null;
  }

  return {
    organization: org,
    role: typedMember.role,
  };
}

export async function getOrganizationMember(
  userId: string,
  orgId?: string
): Promise<OrganizationMemberRecord | null> {
  let query = supabase.from('organization_members').select(MEMBER_COLUMNS).eq('user_id', userId);

  if (orgId) {
    query = query.eq('org_id', orgId);
  }

  const { data, error } = await query.order('created_at', { ascending: false }).limit(1);

  if (error || !data || data.length === 0) {
    return null;
  }

  return data[0] as unknown as OrganizationMemberRecord;
}

export async function updateOrganizationMember(
  userId: string,
  updates: {
    role?: 'super_admin' | 'ally_admin' | 'ally_technical';
    status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
    org_id?: string;
  },
  currentOrgId?: string
): Promise<OrganizationMemberRecord | null> {
  let query = supabase
    .from('organization_members')
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', userId);

  if (currentOrgId) {
    query = query.eq('org_id', currentOrgId);
  }

  const { data, error } = await query.select(MEMBER_COLUMNS).limit(1);

  if (error) {
    handleDbError(error, 'Failed to update organization member');
  }

  return data && data.length > 0 ? (data[0] as unknown as OrganizationMemberRecord) : null;
}

export async function updateAuthUser(
  userId: string,
  updates: {
    name?: string;
    email?: string;
    password?: string;
    role?: string;
    org_id?: string;
    org_name?: string;
    phone?: string;
    status?: string;
  }
): Promise<void> {
  // Fetch existing user to preserve other metadata
  const { data: userData, error: getUserError } = await supabase.auth.admin.getUserById(userId);
  if (getUserError || !userData?.user) {
    throw new Error(getUserError?.message || 'User not found in auth');
  }

  const existing = userData.user;
  const newMetadata: Record<string, unknown> = {
    ...existing.user_metadata,
  };
  const newAppMetadata: Record<string, unknown> = {
    ...existing.app_metadata,
  };

  if (updates.name !== undefined) newMetadata.name = updates.name;
  if (updates.role !== undefined) {
    newMetadata.role = updates.role;
    newAppMetadata.role = updates.role;
  }
  if (updates.org_id !== undefined) {
    newMetadata.org_id = updates.org_id;
    newMetadata.ally_id = updates.org_id;
    newAppMetadata.org_id = updates.org_id;
  }
  if (updates.org_name !== undefined) {
    newMetadata.org_name = updates.org_name;
    newMetadata.intermediary_name = updates.org_name;
  }
  if (updates.phone !== undefined) {
    newMetadata.phone = updates.phone;
  }
  if (updates.status !== undefined) {
    newMetadata.status = updates.status;
    newAppMetadata.status = updates.status;
  }

  const authUpdatePayload: Parameters<typeof supabase.auth.admin.updateUserById>[1] = {
    user_metadata: newMetadata,
    app_metadata: newAppMetadata,
  };

  if (updates.status === 'SUSPENDED' || updates.status === 'INACTIVE') {
    (authUpdatePayload as Record<string, unknown>).ban_duration = '876000h';
  } else if (updates.status === 'ACTIVE') {
    (authUpdatePayload as Record<string, unknown>).ban_duration = 'none';
  }

  if (updates.email !== undefined && updates.email !== existing.email) {
    authUpdatePayload.email = updates.email;
  }
  if (updates.password !== undefined && updates.password.trim().length > 0) {
    authUpdatePayload.password = updates.password.trim();
  }
  if (updates.phone !== undefined) {
    authUpdatePayload.phone = updates.phone;
  }

  const { error: updateError } = await supabase.auth.admin.updateUserById(
    userId,
    authUpdatePayload
  );
  if (updateError) {
    throw new Error(`Failed to update auth user: ${updateError.message}`);
  }
}

export async function deleteUserFromAuth(userId: string): Promise<boolean> {
  const { error } = await supabase.auth.admin.deleteUser(userId);
  if (error) {
    throw new Error(`Failed to delete user from auth: ${error.message}`);
  }
  return true;
}

export interface DirectoryMemberRecord {
  id: string;
  user_id: string;
  email: string;
  name: string;
  role: 'super_admin' | 'ally_admin' | 'ally_technical';
  org_id: string;
  org_name: string;
  status: string;
  created_at: string;
}

export async function getOrganizationDirectory(): Promise<DirectoryMemberRecord[]> {
  const { data, error } = await supabase.rpc('get_organization_directory');
  if (error) {
    handleDbError(error, 'Failed to fetch organization directory');
  }
  return (data as unknown as DirectoryMemberRecord[]) || [];
}
