import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('build-config-secrets', () => {
  let tmpDir: string;

  beforeEach(() => {
    vi.restoreAllMocks();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-config-secrets-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function encode(value: unknown): string {
    return Buffer.from(JSON.stringify(value)).toString('base64');
  }

  it('restores environment secret overlays into secrets/<env>.json', async () => {
    const { restoreBuildConfigSecrets } = await import('./build-config-secrets');
    const result = restoreBuildConfigSecrets({
      cwd: tmpDir,
      processEnv: {
        BUILD_CONFIG_SECRETS_DEV_BASE64: encode({
          services: { config: { API_KEY: 'secret-dev' } },
        }),
      },
    });

    expect(result.restored).toEqual([{ kind: 'env', name: 'dev', path: 'secrets/dev.json' }]);
    expect(JSON.parse(fs.readFileSync(path.join(tmpDir, 'secrets/dev.json'), 'utf8'))).toEqual({
      services: { config: { API_KEY: 'secret-dev' } },
    });
  });

  it('restores profile secret overlays into secrets/profiles/<profile>.json', async () => {
    const { restoreBuildConfigSecrets } = await import('./build-config-secrets');
    const result = restoreBuildConfigSecrets({
      cwd: tmpDir,
      processEnv: {
        BUILD_CONFIG_PROFILE_SECRETS_STUDIO_BASE64: encode({
          remoteDebug: { host: '127.0.0.1' },
        }),
      },
    });

    expect(result.restored).toEqual([{ kind: 'profile', name: 'studio', path: 'secrets/profiles/studio.json' }]);
    expect(JSON.parse(fs.readFileSync(path.join(tmpDir, 'secrets/profiles/studio.json'), 'utf8'))).toEqual({
      remoteDebug: { host: '127.0.0.1' },
    });
  });

  it('can filter to one environment', async () => {
    const { restoreBuildConfigSecrets } = await import('./build-config-secrets');
    const result = restoreBuildConfigSecrets({
      cwd: tmpDir,
      env: 'prod',
      processEnv: {
        BUILD_CONFIG_SECRETS_DEV_BASE64: encode({ services: { config: { API_KEY: 'dev' } } }),
        BUILD_CONFIG_SECRETS_PROD_BASE64: encode({ services: { config: { API_KEY: 'prod' } } }),
      },
    });

    expect(result.restored.map(item => item.path)).toEqual(['secrets/prod.json']);
    expect(fs.existsSync(path.join(tmpDir, 'secrets/dev.json'))).toBe(false);
  });

  it('rejects invalid env var names and non-object JSON', async () => {
    const { restoreBuildConfigSecrets } = await import('./build-config-secrets');
    expect(() => restoreBuildConfigSecrets({
      cwd: tmpDir,
      processEnv: {
        'BUILD_CONFIG_SECRETS_../DEV_BASE64': encode({}),
      },
    })).toThrow('Invalid build config secret env');

    expect(() => restoreBuildConfigSecrets({
      cwd: tmpDir,
      processEnv: {
        BUILD_CONFIG_SECRETS_DEV_BASE64: encode(['not-an-object']),
      },
    })).toThrow('must decode to a JSON object');
  });

  it('does not print secret values', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const { restoreBuildConfigSecrets } = await import('./build-config-secrets');
    restoreBuildConfigSecrets({
      cwd: tmpDir,
      processEnv: {
        BUILD_CONFIG_SECRETS_DEV_BASE64: encode({ services: { config: { API_KEY: 'do-not-log' } } }),
      },
    });

    expect(infoSpy.mock.calls.flat().join('\n')).not.toContain('do-not-log');
    expect(infoSpy.mock.calls.flat().join('\n')).toContain('secrets/dev.json');
  });
});
