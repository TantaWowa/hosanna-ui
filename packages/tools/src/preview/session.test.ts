import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { listenPreview, previewFiles } from './server';
import { PreviewSession, validateSessionId } from './session';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hst-preview-session-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

it('isolates registry, device presets, and fixture sequences across two concurrent sessions, and supports reset and explicit reuse', async () => {
  const fixturesPath = join(dir, 'fixtures.json');
  writeFileSync(
    fixturesPath,
    JSON.stringify({
      fixtures: [
        {
          id: 'step-counter',
          url: 'https://service.invalid/step',
          responses: [
            { status: 200, json: { step: 1 } },
            { status: 200, json: { step: 2 } },
          ],
        },
        {
          id: 'preset-a-only',
          preset: 'living-room',
          url: 'https://service.invalid/config',
          response: { status: 200, json: { tier: 'fhd' } },
        },
        {
          id: 'preset-b-only',
          preset: 'bedroom',
          url: 'https://service.invalid/config',
          response: { status: 200, json: { tier: 'hd' } },
        },
      ],
    })
  );

  const presetsPath = join(dir, 'presets.json');
  writeFileSync(
    presetsPath,
    JSON.stringify({
      presets: {
        'living-room': {
          name: 'living-room',
          device: { id: 'ultra', model: '4850X', locale: 'en_US' },
          registry: { profile: { name: 'RoomA' } },
          fixtures: 'fixtures.json',
        },
        bedroom: {
          name: 'bedroom',
          device: { id: 'express-hd', model: '3960X', locale: 'es_MX' },
          registry: { profile: { name: 'RoomB' } },
          fixtures: 'fixtures.json',
        },
      },
    })
  );

  const fixturesHash = sha256(fixturesPath);
  const presetsHash = sha256(presetsPath);
  const stateDir = join(dir, 'state');

  const sessionA = new PreviewSession({
    preset: `${presetsPath}#living-room`,
    sessionId: 'session-a',
    reuseSession: true,
    stateDir,
  });
  const sessionB = new PreviewSession({
    preset: `${presetsPath}#bedroom`,
    sessionId: 'session-b',
    reuseSession: true,
    stateDir,
  });

  // Initial preset isolation.
  expect(sessionA.device.model).toBe('4850X');
  expect(sessionB.device.model).toBe('3960X');
  expect(sessionA.registry.read('profile', 'name')).toBe('RoomA');
  expect(sessionB.registry.read('profile', 'name')).toBe('RoomB');

  // Mutate sessionA registry, device, and fixture sequence; sessionB stays isolated.
  expect(sessionA.applyRegistryOperation({ op: 'write', section: 'profile', key: 'theme', value: 'dark' })).toBe(true);
  sessionA.updateDevice({ audioGuideEnabled: true, locale: 'fr_CA' });
  expect(JSON.parse((await sessionA.dispatchServiceRequest({ url: 'https://service.invalid/step' })).body)).toEqual({ step: 1 });
  expect(JSON.parse((await sessionA.dispatchServiceRequest({ url: 'https://service.invalid/step' })).body)).toEqual({ step: 2 });
  expect(JSON.parse((await sessionA.dispatchServiceRequest({ url: 'https://service.invalid/config' })).body)).toEqual({ tier: 'fhd' });

  expect(sessionB.registry.read('profile', 'theme')).toBeNull();
  expect(sessionB.device.audioGuideEnabled).toBe(false);
  expect(sessionB.device.locale).toBe('es_MX');
  expect(JSON.parse((await sessionB.dispatchServiceRequest({ url: 'https://service.invalid/step' })).body)).toEqual({ step: 1 });
  expect(JSON.parse((await sessionB.dispatchServiceRequest({ url: 'https://service.invalid/config' })).body)).toEqual({ tier: 'hd' });

  // Explicit reuse loads persisted state for session-a, while non-reuse and other sessions start clean.
  const reusedA = new PreviewSession({
    preset: `${presetsPath}#living-room`,
    sessionId: 'session-a',
    reuseSession: true,
    stateDir,
  });
  expect(reusedA.reused).toBe(true);
  expect(reusedA.registry.read('profile', 'theme')).toBe('dark');
  expect(reusedA.device.audioGuideEnabled).toBe(true);
  expect(reusedA.device.locale).toBe('fr_CA');

  const freshSameId = new PreviewSession({
    preset: `${presetsPath}#living-room`,
    sessionId: 'session-a',
  });
  expect(freshSameId.reused).toBe(false);
  expect(freshSameId.registry.read('profile', 'theme')).toBeNull();
  expect(freshSameId.device.locale).toBe('en_US');

  // Reset restores initial preset seed and clears persisted reuse without affecting sessionB.
  const resetSnap = reusedA.reset();
  expect(resetSnap.reused).toBe(false);
  expect(resetSnap.registry).toEqual({ profile: { name: 'RoomA' } });
  expect(resetSnap.device.locale).toBe('en_US');
  expect(resetSnap.device.audioGuideEnabled).toBe(false);
  expect(JSON.parse((await reusedA.dispatchServiceRequest({ url: 'https://service.invalid/step' })).body)).toEqual({ step: 1 });

  // Re-opening session-a with reuseSession after reset starts clean.
  const afterResetA = new PreviewSession({
    preset: `${presetsPath}#living-room`,
    sessionId: 'session-a',
    reuseSession: true,
    stateDir,
  });
  expect(afterResetA.reused).toBe(false);
  expect(afterResetA.registry.read('profile', 'theme')).toBeNull();

  // Original input files untouched.
  expect(sha256(fixturesPath)).toBe(fixturesHash);
  expect(sha256(presetsPath)).toBe(presetsHash);
});

it('rejects invalid session IDs and missing explicit flags for reuse/reset', () => {
  expect(() => validateSessionId('../escape')).toThrow(/Invalid preview session ID/i);
  expect(() => validateSessionId('a/b')).toThrow(/Invalid preview session ID/i);
  expect(() => new PreviewSession({ reuseSession: true })).toThrow(/--session/i);
  expect(() => new PreviewSession({ sessionId: 'demo', reuseSession: true })).toThrow(/--state-dir/i);
  expect(() => new PreviewSession({ resetSession: true })).toThrow(/--session/i);
});

it('exposes authenticated loopback session and service routes for both JS and BRS previews', async () => {
  const fixturesPath = join(dir, 'fixtures.json');
  writeFileSync(
    fixturesPath,
    JSON.stringify([{ url: 'https://service.invalid/ping', response: { status: 200, json: { pong: true } } }])
  );
  const jsEntry = join(dir, 'app.js');
  writeFileSync(jsEntry, 'export function main() {}');
  const brsEntry = join(dir, 'main.brs');
  writeFileSync(brsEntry, 'sub Main()\nend sub\n');

  for (const [label, entry, preset] of [
    ['js', jsEntry, 'ultra'],
    ['brs', brsEntry, 'express-hd'],
  ] as const) {
    const preview = await previewFiles(entry, undefined, false, {}, 'fast', false, {
      fixtures: fixturesPath,
      preset,
      sessionId: `http-${label}`,
    });
    const server = await listenPreview(preview, 0);
    try {
      const port = (server.address() as { port: number }).port;
      const origin = `http://127.0.0.1:${port}`;
      const auth = {
        'X-HST-Session': `http-${label}`,
        'X-Preview': preview.previewId!,
        'Content-Type': 'application/json',
      };

      // Missing/wrong session token is denied.
      expect((await fetch(`${origin}/__hst/session`)).status).toBe(403);
      expect((await fetch(`${origin}/__hst/session`, { headers: { 'X-HST-Session': 'wrong' } })).status).toBe(403);

      // Authenticated session info, registry write, service dispatch, and reset work.
      const info = await (await fetch(`${origin}/__hst/session`, { headers: auth })).json();
      expect(info.sessionId).toBe(`http-${label}`);
      expect(info.preset).toBe(preset);

      await fetch(`${origin}/__hst/session/registry`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ op: 'write', section: 'app', key: 'mode', value: label }),
      });
      const readRes = await (
        await fetch(`${origin}/__hst/session/registry`, {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ op: 'read', section: 'app', key: 'mode' }),
        })
      ).json();
      expect(readRes.result).toBe(label);

      const svcRes = await (
        await fetch(`${origin}/__hst/service/request`, {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ method: 'GET', url: 'https://service.invalid/ping' }),
        })
      ).json();
      expect(svcRes).toMatchObject({ ok: true, status: 200, body: '{"pong":true}' });

      const resetRes = await (
        await fetch(`${origin}/__hst/session/reset`, { method: 'POST', headers: auth, body: '{}' })
      ).json();
      expect(resetRes.registry).toEqual({});
    } finally {
      server.close();
      server.closeAllConnections();
    }
  }
});
