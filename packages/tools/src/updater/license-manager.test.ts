import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  KEYGEN_HSC_PRODUCT_ID_DEFAULT,
  validateLicense,
  getLicenseInfo,
  getLicenseCredential,
  getLicenseKey,
  getLicenseConfigurationWarnings,
  storeLicenseKey,
  licenseKeyPath,
  getProductId,
} from './license-manager';

const makeFetchResponse = (status: number, body: unknown, headers: Record<string, string> = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: (k: string): string | null => headers[k.toLowerCase()] || headers[k] || null },
  json: async (): Promise<unknown> => body,
  text: async (): Promise<string> => JSON.stringify(body),
}) as unknown as Response;

describe('license-manager', () => {
  const origEnv = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    (globalThis as unknown as { fetch: unknown }).fetch = fetchMock;
    delete process.env.HSC_LICENSE_KEY;
    process.env.HOSANNA_KEYGEN_PRODUCT_ID = 'test-product-id';
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.restoreAllMocks();
  });

  describe('getProductId', () => {
    it('uses HOSANNA_KEYGEN_PRODUCT_ID when set', () => {
      expect(getProductId()).toBe('test-product-id');
    });

    it('uses the baked HSC product id by default', () => {
      delete process.env.HOSANNA_KEYGEN_PRODUCT_ID;
      expect(getProductId()).toBe(KEYGEN_HSC_PRODUCT_ID_DEFAULT);
    });
  });

  describe('license key resolution', () => {
    it('uses HSC_LICENSE_KEY before the activated key file', () => {
      process.env.HSC_LICENSE_KEY = ' env-key ';
      expect(getLicenseKey()).toBe('env-key');
      expect(getLicenseCredential()).toEqual({
        key: 'env-key',
        source: 'environment',
      });
    });

    it('does not consult legacy source-license environment aliases', () => {
      const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-home-'));
      const homedirSpy = vi.spyOn(os, 'homedir').mockReturnValue(tmpHome);
      process.env.HOSANNA_SOURCE_LICENSE_KEY = 'legacy-source-key';
      process.env.HOSANNA_LICENSE_KEY = 'legacy-hosanna-key';
      try {
        expect(getLicenseKey()).toBeUndefined();
      } finally {
        homedirSpy.mockRestore();
        fs.rmSync(tmpHome, { recursive: true, force: true });
      }
    });

    it('stores and reads back the key file with restricted permissions', () => {
      const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-home-'));
      const homedirSpy = vi.spyOn(os, 'homedir').mockReturnValue(tmpHome);
      try {
        const filePath = storeLicenseKey('my-license-key');
        expect(filePath).toBe(licenseKeyPath());
        expect(getLicenseKey()).toBe('my-license-key');
        expect(getLicenseCredential()).toEqual({
          key: 'my-license-key',
          source: 'activated-file',
          filePath,
        });
        const mode = fs.statSync(filePath).mode & 0o777;
        expect(mode).toBe(0o600);
      } finally {
        homedirSpy.mockRestore();
        fs.rmSync(tmpHome, { recursive: true, force: true });
      }
    });

    it('warns about conflicting credential and product overrides without exposing keys', () => {
      const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-home-'));
      const homedirSpy = vi.spyOn(os, 'homedir').mockReturnValue(tmpHome);
      process.env.HSC_LICENSE_KEY = 'environment-license';
      try {
        storeLicenseKey('activated-license');
        const warnings = getLicenseConfigurationWarnings();
        expect(warnings).toEqual([
          expect.stringContaining('HSC_LICENSE_KEY overrides'),
          expect.stringContaining('HOSANNA_KEYGEN_PRODUCT_ID overrides'),
        ]);
        expect(warnings.join(' ')).not.toContain('environment-license');
        expect(warnings.join(' ')).not.toContain('activated-license');
      } finally {
        homedirSpy.mockRestore();
        fs.rmSync(tmpHome, { recursive: true, force: true });
      }
    });
  });

  describe('validateLicense', () => {
    it('returns a valid result with the license id', async () => {
      fetchMock.mockResolvedValueOnce(makeFetchResponse(200, {
        meta: { valid: true, code: 'VALID', detail: 'is valid' },
        data: { id: 'lic-123', attributes: { expiry: '2027-01-01T00:00:00Z' } },
      }));
      const result = await validateLicense('key-1');
      expect(result.valid).toBe(true);
      expect(result.licenseId).toBe('lic-123');
      expect(result.expiry).toBe('2027-01-01T00:00:00Z');
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toContain('/licenses/actions/validate-key');
      expect(JSON.parse((init as RequestInit).body as string)).toEqual({
        meta: { key: 'key-1', scope: { product: 'test-product-id' } },
      });
    });

    it('returns invalid (not throws) for an expired/unknown key', async () => {
      fetchMock.mockResolvedValueOnce(makeFetchResponse(200, {
        meta: { valid: false, code: 'EXPIRED', detail: 'is expired' },
        data: { id: 'lic-123' },
      }));
      const result = await validateLicense('key-1');
      expect(result.valid).toBe(false);
      expect(result.code).toBe('EXPIRED');
    });
  });

  describe('getLicenseInfo', () => {
    it('fetches entitlements for a valid license', async () => {
      fetchMock
        .mockResolvedValueOnce(makeFetchResponse(200, {
          meta: { valid: true, code: 'VALID' },
          data: { id: 'lic-123' },
        }))
        .mockResolvedValueOnce(makeFetchResponse(200, {
          data: [
            { attributes: { code: 'SRC_FULL' } },
            { attributes: { code: 'PLAT_ROKU' } },
            { attributes: { code: 'TIER_CLEAR' } },
          ],
        }));
      const info = await getLicenseInfo('key-1');
      expect(info.entitlements).toEqual(['SRC_FULL', 'PLAT_ROKU', 'TIER_CLEAR']);
    });

    it('paginates entitlements', async () => {
      fetchMock
        .mockResolvedValueOnce(makeFetchResponse(200, {
          meta: { valid: true, code: 'VALID' }, data: { id: 'lic-123' },
        }))
        .mockResolvedValueOnce(makeFetchResponse(200, {
          data: [{ attributes: { code: 'SRC_CORE' } }],
          links: { next: 'https://api.keygen.sh/next-entitlements' },
        }))
        .mockResolvedValueOnce(makeFetchResponse(200, {
          data: [{ attributes: { code: 'PLAT_WEB' } }], links: { next: null },
        }));
      await expect(getLicenseInfo('key-1')).resolves.toMatchObject({ entitlements: ['SRC_CORE', 'PLAT_WEB'] });
    });

    it('skips entitlements for an invalid license', async () => {
      fetchMock.mockResolvedValueOnce(makeFetchResponse(200, {
        meta: { valid: false, code: 'SUSPENDED' },
        data: { id: 'lic-123' },
      }));
      const info = await getLicenseInfo('key-1');
      expect(info.entitlements).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

});
