import http from 'node:http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import vercelHandler from '../../../api/index.js';

describe('Vercel Serverless API Handler', () => {
  it('serves /api/health, /api/demo/summary, and /api/demo/agents/activity without Firebase or GCS', async () => {
    const server = http.createServer((req, res) => {
      void vercelHandler(req as never, res as never);
    });

    const health = await request(server).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.runtimeMode).toBe('local');

    const summary = await request(server).get('/api/demo/summary');
    expect(summary.status).toBe(200);
    expect(summary.body.lostItems).toBe(3);
    expect(summary.body.foundItems).toBe(3);

    const activity = await request(server).get('/api/demo/agents/activity');
    expect(activity.status).toBe(200);
    expect(activity.body.summaries).toHaveLength(5);
    expect(activity.body.events.length).toBeGreaterThanOrEqual(3);
  });
});

