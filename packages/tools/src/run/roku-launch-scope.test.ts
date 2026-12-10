import { describe, expect, it, vi } from 'vitest';
import { createRunPlan } from './planner';
import { createWebRunUrl, runHosanna } from './run-controller';
import { collectRunTargets } from './targets';
import { resolveHosannaTestTarget } from '../testing/target';
import { resolveBuildConfig } from '../support-tools/build-config-resolver';
import { resolveAppConfig } from '../lib/app-config-resolver';
import { prepareAppArtwork } from '../artwork/app-artwork';
import { resolveVideoCapturePlan } from '../capture/video-capture';

describe('Roku launch scope', () => {
  it.each(['ios', 'apple-tv', 'android', 'android-tv', 'carplay', 'android-auto', 'apple-watch', 'wear-os', 'tizen', 'webos'])(
    'rejects %s before invoking launch services or discovery', async platform => {
      const startDev = vi.fn();
      const runDevice = vi.fn();
      const collectDevices = vi.fn();
      expect(() => createRunPlan({ cwd: '/project', argv: [platform], loadConfig: () => ({ schemaVersion: 1 }) })).toThrow('only Roku');
      expect(() => resolveHosannaTestTarget({}, { HS_TEST_PLATFORM: platform })).toThrow('Invalid Hosanna test platform');
      expect(() => resolveBuildConfig({ cwd: '/project', env: 'dev', platform })).toThrow('only roku or web');
      expect(() => resolveAppConfig({ cwd: '/project', platform })).toThrow('only roku or web');
      await expect(Reflect.apply(prepareAppArtwork, undefined, [{ cwd: process.cwd(), app: 'test', manifest: 'missing.json', platform }])).rejects.toThrow('Unsupported artwork platform');
      await expect(Reflect.apply(resolveVideoCapturePlan, undefined, [{ cwd: process.cwd(), platform }])).rejects.toThrow('only Roku');
      await expect(Reflect.apply(runHosanna, undefined, [{ cwd: '/project', platform, startDev, runDevice }])).rejects.toThrow('only Roku');
      await expect(Reflect.apply(collectRunTargets, undefined, [{ cwd: '/project', platform, collectDevices }])).rejects.toThrow('only Roku');
      expect(startDev).not.toHaveBeenCalled();
      expect(runDevice).not.toHaveBeenCalled();
      expect(collectDevices).not.toHaveBeenCalled();
    },
  );

  it.each(['roku', 'browser', 'web'] as const)('uses Roku emulation for %s web launches', platform => {
    expect(createWebRunUrl({ platform, vitePort: 5187, appConfig: 'client3-plus.tv' }))
      .toBe('http://localhost:5187/?device=rokufhd&appConfig=client3-plus.tv');
  });

  it('does not use a physical Roku default as the browser preset', () => {
    const plan = createRunPlan({
      cwd: '/project', argv: ['roku', 'dev', 'emulator'], env: {},
      loadConfig: () => ({ schemaVersion: 1, defaults: { platforms: { roku: { target: 'device', device: '192.0.2.10' } } } }),
    });
    expect(plan.resolved.deviceSelector).toBeNull();
  });

  it('rejects non-Roku emulation presets before planning a launch', () => {
    expect(() => createRunPlan({
      cwd: '/project', argv: ['browser', 'dev', 'emulator', 'iphone'], env: {},
      loadConfig: () => ({ schemaVersion: 1 }),
    })).toThrow('Roku browser emulation supports only');
  });

  it('lists only the Roku emulator and Roku devices', async () => {
    const collectDevices = vi.fn(async () => new Map([
      ['roku' as const, [{ type: 'roku' as const, id: 'living-room', ip: '192.0.2.10', name: 'Living room', source: 'env' as const }]],
    ]));
    const targets = await collectRunTargets({ cwd: '/project', collectDevices });
    expect(targets.map(({ platform, target }) => [platform, target])).toEqual([['roku', 'web'], ['roku', 'device']]);
    expect(collectDevices).toHaveBeenCalledWith({ cwd: '/project', type: 'roku', env: undefined });
  });
});
