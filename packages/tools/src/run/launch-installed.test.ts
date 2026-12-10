import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInstalledLaunchPlan, executeInstalledLaunch, parseInstalledLaunchValues, type InstalledLaunchOptions } from './launch-installed';
import type { RunTarget } from './types';

let cwd: string;
beforeEach(() => { cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-installed-launch-')); });
afterEach(() => { fs.rmSync(cwd, { recursive: true, force: true }); });

const device: RunTarget = {
  platform: 'roku', target: 'device', id: '192.0.2.10', name: 'Demo Roku',
  formFactor: 'tv', source: 'discovered', state: 'Booted', online: true,
};
function options(overrides: Partial<InstalledLaunchOptions> = {}): InstalledLaunchOptions {
  return {
    cwd, platform: 'roku', target: 'device', appId: 'dev', env: {},
    loadConfig: () => ({ schemaVersion: 1 }), collectTargets: async () => [device], ...overrides,
  };
}

describe('installed launch values', () => {
  it('preserves opaque values, empty strings, and additional equals signs', () => {
    expect(parseInstalledLaunchValues(['mode=first', 'mode=final', 'query= a=b ☀ ', 'empty=', '__proto__=value']))
      .toEqual(JSON.parse('{"mode":"final","query":" a=b ☀ ","empty":"","__proto__":"value"}'));
  });
  it.each(['missing', '=value', 'a=bad\0value'])('rejects malformed argument %j', value => {
    expect(() => parseInstalledLaunchValues([value])).toThrow('--launch-arg requires KEY=value');
  });
  it('validates environment names without restricting their values', () => {
    expect(parseInstalledLaunchValues(['APP_CONFIG= a=b '], '--launch-env')).toEqual({ APP_CONFIG: ' a=b ' });
    expect(() => parseInstalledLaunchValues(['bad-name=x'], '--launch-env')).toThrow('Invalid environment variable name');
  });
});

describe('installed app selection', () => {
  it('reads named app defaults without building or generating project files', async () => {
    const plan = await createInstalledLaunchPlan(options({
      appId: undefined, target: undefined, app: 'demo',
      loadConfig: () => ({
        schemaVersion: 1,
        defaults: { platforms: { roku: { appId: 'com.example.default' } } },
        apps: { demo: { platforms: { roku: { appId: 'dev', target: 'device', device: 'Demo Roku' } } } },
      }),
    }));
    expect(plan).toMatchObject({ app: 'demo', appId: 'dev', target: 'device', deviceId: '192.0.2.10' });
    expect(fs.readdirSync(cwd)).toEqual([]);
  });
  it('does not guess an app ID or accept an unknown named app', async () => {
    await expect(createInstalledLaunchPlan(options({ appId: undefined }))).rejects.toThrow('Specify the installed channel ID');
    await expect(createInstalledLaunchPlan(options({ app: 'missing' }))).rejects.toThrow('Unknown app "missing"');
  });
  it('lets explicit app and device options override defaults', async () => {
    const plan = await createInstalledLaunchPlan(options({
      app: 'demo', device: '192.0.2.10', env: { HOSANNA_RUN_APP: 'other' },
      loadConfig: () => ({ schemaVersion: 1, apps: { demo: { platforms: { roku: { device: 'other', appId: 'com.example.other' } } } } }),
      collectTargets: async () => [device, { ...device, id: '192.0.2.11', name: 'Other Phone' }],
    }));
    expect(plan).toMatchObject({ app: 'demo', appId: 'dev', deviceId: '192.0.2.10' });
  });
  it('rejects ambiguous or offline devices instead of picking one', async () => {
    await expect(createInstalledLaunchPlan(options({
      collectTargets: async () => [device, { ...device, id: '192.0.2.11', name: 'Other Phone' }],
    }))).rejects.toThrow('Multiple devices match');
    await expect(createInstalledLaunchPlan(options({
      device: 'Demo Roku', collectTargets: async () => [{ ...device, online: false }],
    }))).rejects.toThrow('not running or reachable');
  });
  it('resolves a literal Roku IP without discovery or network calls', async () => {
    const collectTargets = vi.fn();
    const plan = await createInstalledLaunchPlan(options({
      platform: 'roku', target: 'device', appId: 'dev', device: '192.0.2.1',
      launchArgs: { contentId: 'a=b & c', mode: '' }, collectTargets,
    }));
    expect(collectTargets).not.toHaveBeenCalled();
    expect(plan.platform === 'roku' && plan.urls.launchUrl).toBe('http://192.0.2.1:8060/launch/dev?contentId=a%3Db+%26+c&mode=');
  });
});

describe('installed launch execution', () => {
  it('uses the Roku transport without invoking native commands', async () => {
    const plan = await createInstalledLaunchPlan(options({ platform: 'roku', target: 'device', appId: 'dev', device: '192.0.2.1' }));
    const launchRoku = vi.fn(async () => undefined);
    await executeInstalledLaunch(plan, { launchRoku });
    expect(launchRoku).toHaveBeenCalledWith(plan.platform === 'roku' && plan.urls);
  });
});
