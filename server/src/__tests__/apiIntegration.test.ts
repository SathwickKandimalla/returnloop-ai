import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createReturnLoopApp, createSandboxAuthVerifier } from '../app.js';
import { loadAppConfig } from '../config/env.js';
import { OfficialGeminiService } from '../services/geminiService.js';
import { InMemoryDataRepository, InMemoryObjectStorage } from '../services/inMemoryRepository.js';

async function buildTestApp() {
  const config = await loadAppConfig({ APP_RUNTIME_MODE: 'local', GEMINI_API_KEY: '' });
  const repo = new InMemoryDataRepository();
  const storage = new InMemoryObjectStorage();
  const gemini = new OfficialGeminiService('', 'gemini-2.5-flash');
  const authVerifier = createSandboxAuthVerifier();
  return createReturnLoopApp({ config, repo, storage, gemini, authVerifier });
}

// Valid minimal PNG header (8-byte PNG signature + IHDR chunk bytes)
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
]);

describe('ReturnLoop AI Express API Integration', () => {
  it('returns health status and rejects unauthenticated protected requests with 401', async () => {
    const { app } = await buildTestApp();
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.matchWeights.visual).toBe(0.35);

    const unauthItems = await request(app).get('/api/items');
    expect(unauthItems.status).toBe(401);

    const unauthAgents = await request(app).get('/api/agents/activity');
    expect(unauthAgents.status).toBe(401);
  });

  it('rejects spoofed/invalid image files via magic-byte check with 400', async () => {
    const { app } = await buildTestApp();
    const res = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer local:user_alpha:Alice')
      .field('type', 'lost')
      .field('title', 'Blue Sony Headphones')
      .field('description', 'Lost wireless headphones near North Library study desk')
      .field('category', 'electronics')
      .field('occurredAt', new Date().toISOString())
      .field('campusZone', 'north_library')
      .field('buildingOrSpot', '3rd Floor Quiet Study')
      .attach('image', Buffer.from('not-a-real-image-file-payload'), 'fake.jpg');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Unsupported or corrupted image/i);
  });

  it('runs full end-to-end pipeline without leaking private answers and enforces ownership authz', async () => {
    const { app } = await buildTestApp();
    const now = Date.now();
    const secretAnswer = 'Silver dragon keychain inside pocket';

    // 1. User A reports lost headphones with valid PNG upload
    const lostRes = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer local:user_alice:Alice')
      .field('type', 'lost')
      .field('title', 'Midnight Blue Sony Headphones')
      .field('description', 'Left Sony wireless headphones in dark fabric case on 3rd floor desk.')
      .field('category', 'electronics')
      .field('occurredAt', new Date(now - 4 * 3600 * 1000).toISOString())
      .field('campusZone', 'north_library')
      .field('buildingOrSpot', 'North Library 3rd Floor')
      .attach('image', VALID_PNG_BUFFER, 'headphones.png');

    expect(lostRes.status).toBe(201);
    const lostId = lostRes.body.item.id;

    // 2. User B reports found headphones with private verification answer
    const foundRes = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer local:user_bob:Bob')
      .field('type', 'found')
      .field('title', 'Blue Sony Wireless Headphones')
      .field('description', 'Found Sony wireless headphones in dark fabric case at North Library 3rd floor.')
      .field('category', 'electronics')
      .field('occurredAt', new Date(now - 1 * 3600 * 1000).toISOString())
      .field('campusZone', 'north_library')
      .field('buildingOrSpot', 'North Library 3rd Floor')
      .field('privateQuestion', 'What charm is tucked inside the case pocket?')
      .field('privateAnswer', secretAnswer);

    expect(foundRes.status).toBe(201);
    expect(foundRes.body.candidates.length).toBeGreaterThanOrEqual(1);
    const matchId = foundRes.body.candidates[0].id;

    // 3. Ensure private answer NEVER appears in item detail, matches, or agent logs
    const detailRes = await request(app)
      .get(`/api/items/${lostId}`)
      .set('Authorization', 'Bearer local:user_alice:Alice');
    expect(detailRes.status).toBe(200);
    expect(JSON.stringify(detailRes.body)).not.toContain(secretAnswer);

    // 4. Demo endpoint must remain strictly isolated from real user items
    const demoItemsRes = await request(app).get('/api/demo/items');
    expect(demoItemsRes.status).toBe(200);
    expect(JSON.stringify(demoItemsRes.body)).not.toContain(lostId);

    // 5. Unrelated User C gets 403 when trying to edit Alice's attributes or start Alice/Bob's verification
    const forbidEdit = await request(app)
      .patch(`/api/items/${lostId}/attributes`)
      .set('Authorization', 'Bearer local:user_charlie:Charlie')
      .send({ brandOrText: 'Bose' });
    expect(forbidEdit.status).toBe(403);

    const forbidStart = await request(app)
      .post('/api/verifications/start')
      .set('Authorization', 'Bearer local:user_charlie:Charlie')
      .send({ matchId });
    expect(forbidStart.status).toBe(403);

    // 6. Alice starts verification, answers secret, passes -> Recovery created
    const startVer = await request(app)
      .post('/api/verifications/start')
      .set('Authorization', 'Bearer local:user_alice:Alice')
      .send({ matchId });
    expect(startVer.status).toBe(201);
    const verificationId = startVer.body.verification.id;
    const questionId = startVer.body.verification.questions[0].id;
    expect(JSON.stringify(startVer.body)).not.toContain(secretAnswer);

    const submitVer = await request(app)
      .post(`/api/verifications/${verificationId}/submit`)
      .set('Authorization', 'Bearer local:user_alice:Alice')
      .send({ answers: { [questionId]: secretAnswer } });
    expect(submitVer.status).toBe(200);
    expect(submitVer.body.verification.status).toBe('verified');
    expect(submitVer.body.recovery).toBeDefined();
    const recoveryId = submitVer.body.recovery.id;

    // 7. Schedule handover and require BOTH Alice and Bob to confirm
    const sched = await request(app)
      .post(`/api/recoveries/${recoveryId}/schedule`)
      .set('Authorization', 'Bearer local:user_alice:Alice')
      .send({ meetingLocation: 'North Library Front Desk', meetingTime: 'Today 4:00 PM' });
    expect(sched.status).toBe(200);
    expect(sched.body.recovery.status).toBe('handover_scheduled');

    const confirmAlice = await request(app)
      .post(`/api/recoveries/${recoveryId}/confirm`)
      .set('Authorization', 'Bearer local:user_alice:Alice')
      .send({});
    expect(confirmAlice.status).toBe(200);
    expect(confirmAlice.body.completed).toBe(false);

    const confirmBob = await request(app)
      .post(`/api/recoveries/${recoveryId}/confirm`)
      .set('Authorization', 'Bearer local:user_bob:Bob')
      .send({});
    expect(confirmBob.status).toBe(200);
    expect(confirmBob.body.completed).toBe(true);
    expect(confirmBob.body.recovery.status).toBe('recovered');

    // 8. Verify real agent activity logs recorded all 5 agents without leaking secrets
    const activityRes = await request(app)
      .get('/api/agents/activity')
      .set('Authorization', 'Bearer local:user_alice:Alice');
    expect(activityRes.status).toBe(200);
    const agentNames = activityRes.body.summaries.map((s: { agentName: string }) => s.agentName);
    expect(agentNames).toEqual([
      'IntakeAgent',
      'MatchingAgent',
      'VerificationAgent',
      'NotificationAgent',
      'RecoveryAgent'
    ]);
    for (const summary of activityRes.body.summaries) {
      expect(summary.totalRuns).toBeGreaterThanOrEqual(1);
    }
    expect(JSON.stringify(activityRes.body)).not.toContain(secretAnswer);
  });
});

