import { describe, it, expect, beforeEach } from 'vitest';
import { ApiError, userMessage, getAccessCode, setAccessCode, getByokKeys } from '../geminiClient';
import { calculateCost, estimateTokens } from '../promptUtils';

describe('geminiClient and BYOK management', () => {
  beforeEach(() => {
    const storageMock = (() => {
      let store = {};
      return {
        getItem: (key) => store[key] || null,
        setItem: (key, value) => { store[key] = value.toString(); },
        clear: () => { store = {}; },
        removeItem: (key) => { delete store[key]; },
      };
    })();

    globalThis.localStorage = storageMock;
    globalThis.sessionStorage = storageMock;
  });

  it('stores and retrieves access codes safely', () => {
    expect(getAccessCode()).toBe('');
    setAccessCode('test-secret-code');
    expect(getAccessCode()).toBe('test-secret-code');
  });

  it('stores and retrieves byok keys safely', () => {
    expect(getByokKeys()).toEqual({});
    localStorage.setItem('promptcraft_byok', JSON.stringify({ gemini: 'test-gemini-key' }));
    expect(getByokKeys()).toEqual({ gemini: 'test-gemini-key' });
  });

  it('formats user friendly error messages accurately', () => {
    expect(userMessage(new ApiError('Rate limit exceeded', 429))).toContain('Rate limit reached');
    expect(userMessage(new ApiError('Access denied', 401))).toContain('Access code missing');
    expect(userMessage(new ApiError('Internal Error', 500))).toContain('temporarily unavailable');
  });

  it('calculates cost and token speed metrics live', () => {
    const text = 'Testing streaming token generation and telemetry calculation.';
    const tokens = estimateTokens(text);
    expect(tokens).toBeGreaterThan(0);

    const cost = calculateCost('gemini-3.8-flash', tokens, tokens * 2);
    expect(cost.total).toBeGreaterThan(0);
    expect(cost.formatted).toBeDefined();
  });
});
