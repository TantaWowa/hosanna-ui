/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildCdpEndpointCandidates } from './playwright-cdp-endpoints.js';

describe('buildCdpEndpointCandidates', () => {
  const originalEnv = process.env.HOSANNA_PLAYWRIGHT_CDP;

  beforeEach(() => {
    delete process.env.HOSANNA_PLAYWRIGHT_CDP;
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.HOSANNA_PLAYWRIGHT_CDP;
    } else {
      process.env.HOSANNA_PLAYWRIGHT_CDP = originalEnv;
    }
  });

  it('returns only explicit tool URL when set (no fallback)', () => {
    expect(buildCdpEndpointCandidates('http://127.0.0.1:9999')).toEqual(['http://127.0.0.1:9999']);
  });

  it('defaults to 9223 then 9222 when no env', () => {
    expect(buildCdpEndpointCandidates()).toEqual([
      'http://127.0.0.1:9223',
      'http://127.0.0.1:9222',
    ]);
  });

  it('prepends env then adds defaults without duplicate ports', () => {
    process.env.HOSANNA_PLAYWRIGHT_CDP = 'http://127.0.0.1:9222';
    expect(buildCdpEndpointCandidates()).toEqual([
      'http://127.0.0.1:9222',
      'http://127.0.0.1:9223',
    ]);
  });
});
