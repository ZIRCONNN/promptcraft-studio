import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { POST } from '../../../api/gemini.js';

describe('api/gemini.js access code validation', () => {
  const originalAccessCode = process.env.ACCESS_CODE;
  const originalApiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-api-key';
  });

  afterEach(() => {
    process.env.ACCESS_CODE = originalAccessCode;
    process.env.GEMINI_API_KEY = originalApiKey;
  });

  it('allows requests without access code when process.env.ACCESS_CODE is empty or unset', async () => {
    process.env.ACCESS_CODE = '';

    const req = new Request('http://localhost/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'invalid_mode_test', userQuery: 'hello' }),
    });

    const res = await POST(req);
    // Should NOT be 401 (Access code required); it reaches mode validation and returns 400
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('Invalid mode.');
  });

  it('rejects requests with 401 when process.env.ACCESS_CODE is set and code is missing or incorrect', async () => {
    process.env.ACCESS_CODE = 'production-secret-code';

    const req = new Request('http://localhost/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'run', userQuery: 'hello' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBe('Access code required.');
  });

  it('accepts requests when correct access code is provided', async () => {
    process.env.ACCESS_CODE = 'production-secret-code';

    const req = new Request('http://localhost/api/gemini', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-access-code': 'production-secret-code',
      },
      body: JSON.stringify({ mode: 'invalid_mode_test', userQuery: 'hello' }),
    });

    const res = await POST(req);
    // Passes access code check and proceeds to validation (status 400 for invalid mode)
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('Invalid mode.');
  });

  it('recognizes new models in ALLOWED_MODELS and calculates cost', () => {
    import('../promptUtils.js').then(({ ALLOWED_MODELS, calculateCost }) => {
      expect(ALLOWED_MODELS).toContain('gemini-3.8-flash');
      expect(ALLOWED_MODELS).toContain('gemini-3.5-flash-lite');
      expect(ALLOWED_MODELS).toContain('gemini-3.1-flash-lite');

      const cost = calculateCost('gemini-3.5-flash-lite', 1000, 1000);
      expect(cost.total).toBeGreaterThan(0);
    });
  });
});
