import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import type { FakeSupabase } from './helpers/fakeSupabase';

const holder = vi.hoisted(() => ({
  fake: null as unknown as FakeSupabase,
}));

vi.mock('../../server/src/config/database', async () => {
  const { createFakeSupabase } = await import('./helpers/fakeSupabase');
  const fakeInstance = createFakeSupabase();
  const origFrom = fakeInstance.client.from.bind(fakeInstance.client);
  (fakeInstance.client as unknown as { from: (t: string) => unknown }).from = (table: string) => {
    const builder = origFrom(table) as Record<string, unknown>;
    if (typeof builder.or !== 'function') {
      builder.or = () => builder;
    }
    if (typeof builder.upsert !== 'function') {
      builder.upsert = (row: Record<string, unknown>) => builder.insert(row);
    }
    return builder;
  };
  holder.fake = fakeInstance;
  return {
    supabase: fakeInstance.client,
    createSupabaseClient: () => fakeInstance.client,
    createSupabaseAnonClient: () => fakeInstance.client,
  };
});

import fs from 'fs';
import os from 'os';
import path from 'path';
import clientRoutes from '../../server/src/routes/clientRoutes';
import chatRoutes from '../../server/src/routes/chat';
import monitoringRoutes from '../../server/src/routes/monitoring';
import daasRoutes from '../../server/src/routes/daasRoutes';
import { authGate } from '../../server/src/middleware/authGate';
import { clearUserAccountStatusCache } from '../../server/src/middleware/auth';
import { errorHandler } from '../../server/src/middleware/errorHandler';
import { getUserOrganization } from '../../server/src/repositories/organizationRepository';
import { deleteCumplimientoCase } from '../../server/src/services/cumplimientoCaseService';
import { validateDocxMagicBytes } from '../../server/src/middleware/upload';

const ORG_1 = '11111111-1111-4111-8111-111111111111';
const TECH_OWNER = 'tech-owner-uuid';
const TECH_VIEWER = 'tech-viewer-uuid';
const TECH_EDITOR = 'tech-editor-uuid';
const TECH_OUTSIDER = 'tech-outsider-uuid';

function tokenFor(userId: string, role = 'ally_technical', orgId = ORG_1) {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      role,
      orgId,
      app_metadata: { role, org_id: orgId },
    })
  ).toString('base64url');
  return `Bearer ${header}.${payload}.sig`;
}

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api', authGate);
  app.use('/api/clients', clientRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/monitoring', monitoringRoutes);
  app.use('/api/v1/daas', daasRoutes);
  app.use(errorHandler);
  return app;
}

describe('Security Hardening Dec 2026 — F1-T1', () => {
  beforeEach(() => {
    clearUserAccountStatusCache();
    holder.fake.replaceRows('organizations', [
      { id: ORG_1, name: 'Corredores S.A.', status: 'ACTIVE' },
    ]);
    holder.fake.replaceRows('organization_members', [
      { id: 'm1', org_id: ORG_1, user_id: TECH_OWNER, role: 'ally_technical', status: 'ACTIVE' },
      { id: 'm2', org_id: ORG_1, user_id: TECH_VIEWER, role: 'ally_technical', status: 'ACTIVE' },
      { id: 'm3', org_id: ORG_1, user_id: TECH_EDITOR, role: 'ally_technical', status: 'ACTIVE' },
      { id: 'm4', org_id: ORG_1, user_id: TECH_OUTSIDER, role: 'ally_technical', status: 'ACTIVE' },
    ]);
    holder.fake.replaceRows('clients', [
      {
        id: 'client-1',
        user_id: TECH_OWNER,
        org_id: ORG_1,
        assigned_to: TECH_OWNER,
        name: 'Cliente Compartido',
        lead_status: 'en_gestion',
      },
    ]);
    holder.fake.replaceRows('client_shares', [
      {
        id: 'sh-view',
        client_id: 'client-1',
        org_id: ORG_1,
        shared_with_user_id: TECH_VIEWER,
        shared_by_user_id: TECH_OWNER,
        permission: 'view',
      },
      {
        id: 'sh-edit',
        client_id: 'client-1',
        org_id: ORG_1,
        shared_with_user_id: TECH_EDITOR,
        shared_by_user_id: TECH_OWNER,
        permission: 'edit',
      },
    ]);
  });

  it('blocks view-shared ally_technical from editing, deleting, changing status, or re-sharing', async () => {
    const app = buildApp();
    const viewerToken = tokenFor(TECH_VIEWER);

    // Can read
    const getRes = await request(app)
      .get('/api/clients/client-1')
      .set('Authorization', viewerToken);
    expect(getRes.status).toBe(200);

    // Cannot edit, change lead-status, delete, or share
    expect(
      (
        await request(app)
          .put('/api/clients/client-1')
          .set('Authorization', viewerToken)
          .send({ name: 'Hack' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch('/api/clients/client-1/lead-status')
          .set('Authorization', viewerToken)
          .send({ leadStatus: 'cerrado' })
      ).status
    ).toBe(403);
    expect(
      (await request(app).delete('/api/clients/client-1').set('Authorization', viewerToken)).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/clients/client-1/share')
          .set('Authorization', viewerToken)
          .send({ sharedWithUserId: TECH_OUTSIDER, permission: 'edit' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/clients/client-1/share/${TECH_EDITOR}`)
          .set('Authorization', viewerToken)
      ).status
    ).toBe(403);
  });

  it('allows edit-shared ally_technical to update but blocks delete and re-sharing', async () => {
    const app = buildApp();
    const editorToken = tokenFor(TECH_EDITOR);

    expect(
      (
        await request(app)
          .put('/api/clients/client-1')
          .set('Authorization', editorToken)
          .send({ name: 'Cliente Editado' })
      ).status
    ).toBe(200);

    expect(
      (await request(app).delete('/api/clients/client-1').set('Authorization', editorToken)).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/clients/client-1/share')
          .set('Authorization', editorToken)
          .send({ sharedWithUserId: TECH_OUTSIDER })
      ).status
    ).toBe(403);
  });

  it('immediately blocks SUSPENDED/INACTIVE users in authGate and getUserOrganization', async () => {
    const app = buildApp();
    holder.fake.replaceRows('organization_members', [
      { id: 'm1', org_id: ORG_1, user_id: TECH_OWNER, role: 'ally_technical', status: 'SUSPENDED' },
    ]);

    const res = await request(app).get('/api/clients').set('Authorization', tokenFor(TECH_OWNER));
    expect(res.status).toBe(401);

    const org = await getUserOrganization(TECH_OWNER);
    expect(org).toBeNull();
  });

  it('F1-T2: protects monitoring /feedback, chat report IDOR, and cumplimiento delete intra-org', async () => {
    const app = buildApp();
    const techToken = tokenFor(TECH_OWNER);

    // 1. GET /api/monitoring/feedback requires super_admin
    const fbRes = await request(app)
      .get('/api/monitoring/feedback')
      .set('Authorization', techToken);
    expect(fbRes.status).toBe(403);

    // 2. GET /api/chat/threads/report/:reportId blocks cross-tenant report access
    holder.fake.replaceRows('analysis_history', [
      { id: 'rep-other', user_id: 'other-user', org_id: '22222222-2222-4222-8222-222222222222' },
    ]);
    const chatRes = await request(app)
      .get('/api/chat/threads/report/rep-other')
      .set('Authorization', techToken);
    expect(chatRes.status).toBe(403);

    // 3. ally_technical cannot delete another user's cumplimiento case in the same org
    holder.fake.replaceRows('cumplimiento_cases', [
      { id: 'cump-1', user_id: TECH_EDITOR, org_id: ORG_1, title: 'Caso ajeno' },
    ]);
    await expect(
      deleteCumplimientoCase('cump-1', { userId: TECH_OWNER, orgId: ORG_1, role: 'ally_technical' })
    ).rejects.toThrow(/creador|administrador/i);

    // 4. validateDocxMagicBytes checks PK\x03\x04
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docx-magic-'));
    const validPath = path.join(tmpDir, 'ok.docx');
    const badPath = path.join(tmpDir, 'bad.docx');
    fs.writeFileSync(validPath, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]));
    fs.writeFileSync(badPath, Buffer.from('not-a-zip'));
    expect(validateDocxMagicBytes(validPath)).toBe(true);
    expect(validateDocxMagicBytes(badPath)).toBe(false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
