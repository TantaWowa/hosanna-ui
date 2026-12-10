import { describe, expect, it } from 'vitest';
import { resolveTestStreamBaseUrl } from './stream-config';

describe('Roku and browser test stream configuration', () => {
  it('normalizes a clear fixture base URL', () => {
    const env = { HS_TEST_STREAM_BASE_URL: 'http://192.0.2.44:5180/fixtures/' };

    expect(resolveTestStreamBaseUrl(env)).toBe('http://192.0.2.44:5180/fixtures');
  });

  it('rejects credential-bearing fixture URLs', () => {
    expect(() => resolveTestStreamBaseUrl({
      HS_TEST_STREAM_BASE_URL: 'http://user:password@192.0.2.44:5180/fixtures',
    })).toThrow(/without credentials/i);
    expect(() => resolveTestStreamBaseUrl({
      HS_TEST_STREAM_BASE_URL: 'http://192.0.2.44:5180/fixtures?token=visible',
    })).toThrow(/without credentials, a query, or a fragment/i);

  });
});
