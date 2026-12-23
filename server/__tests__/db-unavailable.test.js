// The app is created without running initDb(), which is the state the
// server is in while it waits for an unreachable database.
const { closePool, request } = require('./helpers');
const { createApp } = require('../app');

describe('When the database is not ready', () => {
  const app = createApp();

  afterAll(async () => {
    await closePool();
  });

  test('GET /healthz returns 503 so the platform health check fails', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('unavailable');
    expect(res.body.database).toBe(false);
  });

  test('API routes answer 503 immediately instead of hanging', async () => {
    const res = await request(app).get('/api/listings');
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/database unavailable/i);
  });

  test('GET / still responds', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
  });
});
