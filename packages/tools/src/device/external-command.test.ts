import { describe, expect, it } from 'vitest';
import { redactExternalOutput, requirePackageFile } from './external-command';

describe('external vendor commands', () => {
  it('resolves package paths without invoking a shell', () => {
    expect(requirePackageFile('/project', 'dist/app.wgt', '.wgt')).toBe('/project/dist/app.wgt');
    expect(() => requirePackageFile('/project', 'dist/app.zip', '.wgt')).toThrow(/Expected a .wgt/);
  });

  it('redacts credentials from vendor command failures', () => {
    expect(redactExternalOutput('password=supersecret token: abcdefghijklmnopqrstuvwxyz123456'))
      .toBe('password=<redacted> token: <redacted>');
    expect(redactExternalOutput('private-key=abcdefghijklmnopqrstuvwxyz123456'))
      .not.toContain('abcdefghijklmnopqrstuvwxyz123456');
  });

  it('redacts quoted, multiword, flag, bearer, query, and URL credentials', () => {
    const output = redactExternalOutput([
      'passphrase="multi word signing phrase"',
      "--password 'developer mode phrase'",
      '"privateKey": "/Users/example/.ssh/vendor-key"',
      'Bearer eyJhbGciOiJIUzI1NiJ9.longpayload.signature',
      'https://developer:device-password@example.test/install',
      'https://example.test/callback?token=query-token-value&next=install',
    ].join('\n'));

    expect(output).toContain('passphrase=<redacted>');
    expect(output).toContain('--password <redacted>');
    expect(output).toContain('"privateKey": <redacted>');
    expect(output).toContain('Bearer <redacted>');
    expect(output).toContain('https://<redacted>@example.test/install');
    expect(output).toContain('token=<redacted>&next=install');
    expect(output).not.toMatch(/multi word|developer mode|vendor-key|device-password|query-token-value/);
  });
});
