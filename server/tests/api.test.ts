import { createDefaultWorkspacePayload } from '@statesync/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/prisma/client.js';

const app = createApp();

describe('StateSync REST API Integration Tests', () => {
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const emailA = `usera-${uniqueSuffix}@statesync.test`;
  const emailB = `userb-${uniqueSuffix}@statesync.test`;
  const password = 'Password123!';

  let tokenA = '';
  let tokenB = '';
  let userAId = '';
  let workspaceId = '';
  let deviceAId = '';
  let deviceBId = '';
  let conflictId = '';
  let snapshotId = '';

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
  });

  it('registers users, hashes passwords, and returns JWT + default workspace', async () => {
    const resA = await request(app).post('/api/auth/register').send({
      name: 'Test User A',
      email: emailA,
      password,
    });
    expect(resA.status).toBe(201);
    expect(resA.body.success).toBe(true);
    expect(resA.body.data.token).toBeTruthy();
    tokenA = resA.body.data.token;
    userAId = resA.body.data.user.id;
    workspaceId = resA.body.data.defaultWorkspaceId;

    const resB = await request(app).post('/api/auth/register').send({
      name: 'Test User B',
      email: emailB,
      password,
    });
    expect(resB.status).toBe(201);
    tokenB = resB.body.data.token;
  });

  it('rejects duplicate registration and invalid login', async () => {
    const dup = await request(app).post('/api/auth/register').send({
      name: 'Dup',
      email: emailA,
      password,
    });
    expect(dup.status).toBe(409);

    const badLogin = await request(app).post('/api/auth/login').send({
      email: emailA,
      password: 'wrong-password',
    });
    expect(badLogin.status).toBe(401);
  });

  it('enforces server-side authorization across users', async () => {
    const unauth = await request(app).get('/api/workspaces');
    expect(unauth.status).toBe(401);

    const crossAccess = await request(app)
      .get(`/api/state/latest/${workspaceId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossAccess.status).toBe(404);
  });

  it('registers two devices and synchronizes versioned state with idempotency', async () => {
    const regA = await request(app)
      .post('/api/devices/register')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ deviceName: 'Laptop A', browser: 'Chrome' });
    expect(regA.status).toBe(201);
    deviceAId = regA.body.data.device.id;

    const regB = await request(app)
      .post('/api/devices/register')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ deviceName: 'Tablet B', browser: 'Safari' });
    expect(regB.status).toBe(201);
    deviceBId = regB.body.data.device.id;

    const payload = createDefaultWorkspacePayload(workspaceId, 'Product Growth Ops');
    payload.unsavedNotes = 'Edited on Laptop A';
    (payload as unknown as Record<string, unknown>).password = 'should-be-stripped';

    const syncKey = `idem-${uniqueSuffix}-1`;
    const sync1 = await request(app)
      .post('/api/state/sync')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workspaceId,
        deviceId: deviceAId,
        baseVersion: 1,
        statePayload: payload,
        idempotencyKey: syncKey,
      });

    expect(sync1.status).toBe(200);
    expect(sync1.body.data.status).toBe('synced');
    expect(sync1.body.data.snapshot.version).toBe(2);
    expect(sync1.body.data.snapshot.statePayload.password).toBeUndefined();
    snapshotId = sync1.body.data.snapshot.id;

    // Duplicate event with same idempotencyKey must be handled safely without incrementing version
    const dupSync = await request(app)
      .post('/api/state/sync')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workspaceId,
        deviceId: deviceAId,
        baseVersion: 1,
        statePayload: payload,
        idempotencyKey: syncKey,
      });
    expect(dupSync.status).toBe(200);
    expect(dupSync.body.data.status).toBe('duplicate');
    expect(dupSync.body.data.snapshot.version).toBe(2);
  });

  it('auto-merges non-overlapping edits from outdated baseVersion', async () => {
    const payloadB = createDefaultWorkspacePayload(workspaceId, 'Product Growth Ops');
    payloadB.workflowStage = 'review'; // Device B only changed workflowStage from v1

    const syncB = await request(app)
      .post('/api/state/sync')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workspaceId,
        deviceId: deviceBId,
        baseVersion: 1,
        statePayload: payloadB,
        idempotencyKey: `idem-${uniqueSuffix}-2`,
      });

    expect(syncB.status).toBe(200);
    expect(syncB.body.data.status).toBe('merged');
    expect(syncB.body.data.snapshot.version).toBe(3);
    expect(syncB.body.data.snapshot.statePayload.unsavedNotes).toBe('Edited on Laptop A');
    expect(syncB.body.data.snapshot.statePayload.workflowStage).toBe('review');
  });

  it('detects conflicts on overlapping critical edits and resolves cleanly', async () => {
    // Device A updates unsavedNotes at v3 -> v4
    const latestRes = await request(app)
      .get(`/api/state/latest/${workspaceId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    const v3Payload = latestRes.body.data.snapshot.statePayload;

    const payloadA = structuredClone(v3Payload);
    payloadA.unsavedNotes = 'Device A final notes';

    const syncA = await request(app)
      .post('/api/state/sync')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workspaceId,
        deviceId: deviceAId,
        baseVersion: 3,
        statePayload: payloadA,
        idempotencyKey: `idem-${uniqueSuffix}-3`,
      });
    expect(syncA.status).toBe(200);
    expect(syncA.body.data.snapshot.version).toBe(4);

    // Device B edits unsavedNotes from outdated baseVersion 3 -> triggers 409 conflict!
    const payloadB = structuredClone(v3Payload);
    payloadB.unsavedNotes = 'Device B conflicting notes';

    const syncConflict = await request(app)
      .post('/api/state/sync')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workspaceId,
        deviceId: deviceBId,
        baseVersion: 3,
        statePayload: payloadB,
        idempotencyKey: `idem-${uniqueSuffix}-4`,
      });
    expect(syncConflict.status).toBe(409);
    expect(syncConflict.body.error.code).toBe('CONFLICT_DETECTED');
    conflictId = syncConflict.body.data.conflict.id;

    // Resolve conflict manually
    const merged = structuredClone(payloadA);
    merged.unsavedNotes = 'Merged: Device A + Device B';
    const resolveRes = await request(app)
      .post('/api/conflicts/resolve')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        conflictId,
        strategy: 'MANUAL',
        resolvedPayload: merged,
        deviceId: deviceAId,
      });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.conflict.status).toBe('RESOLVED');
    expect(resolveRes.body.data.snapshot.version).toBe(5);
    expect(resolveRes.body.data.snapshot.statePayload.unsavedNotes).toBe(
      'Merged: Device A + Device B'
    );
    snapshotId = resolveRes.body.data.snapshot.id;
  });

  it('logs recovery sessions and supports device revocation', async () => {
    const latestRec = await request(app)
      .get('/api/recovery/latest')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(latestRec.status).toBe(200);
    expect(latestRec.body.data.recoverable.snapshot.version).toBe(5);

    const resumeRes = await request(app)
      .post('/api/recovery/resume')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workspaceId,
        snapshotId,
        action: 'RESUMED',
      });
    expect(resumeRes.status).toBe(201);
    expect(resumeRes.body.data.recoverySession.action).toBe('RESUMED');

    const historyRes = await request(app)
      .get('/api/recovery/history')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.sessions.length).toBeGreaterThanOrEqual(1);

    const revokeRes = await request(app)
      .delete(`/api/devices/${deviceBId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(revokeRes.status).toBe(200);
  });
});
