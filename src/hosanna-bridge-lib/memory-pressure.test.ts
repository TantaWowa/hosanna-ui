import { describe, expect, it, vi } from 'vitest';
import { HosannaMemoryPressureManager } from './memory-pressure';

describe('HosannaMemoryPressureManager', () => {
  it('delivers repeated pressure reports and assigns a new revision to each one', () => {
    const manager = new HosannaMemoryPressureManager();
    const listener = vi.fn();
    manager.addListener(listener);

    const report = {
      level: 'low' as const,
      source: 'roku-app-memory' as const,
      scope: 'application' as const,
      usagePercent: 85,
    };
    const first = manager.report(report);
    const second = manager.report(report);

    expect(first).toMatchObject({ ...report, revision: 1, simulated: false });
    expect(second).toMatchObject({ ...report, revision: 2, simulated: false });
    expect(manager).toMatchObject({
      revision: 2,
      currentLevel: 'low',
      lastEvent: second,
    });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenNthCalledWith(1, first);
    expect(listener).toHaveBeenNthCalledWith(2, second);
  });

  it('removes listeners without suppressing other listeners', () => {
    const manager = new HosannaMemoryPressureManager();
    const removed = vi.fn();
    const retained = vi.fn();
    manager.addListener(removed);
    manager.addListener(retained);
    manager.removeListener(removed);

    manager.report({
      level: 'critical',
      source: 'web-emulator',
      scope: 'application',
      nativeLevel: 15,
      simulated: true,
    });

    expect(removed).not.toHaveBeenCalled();
    expect(retained).toHaveBeenCalledWith(expect.objectContaining({
      level: 'critical',
      revision: 1,
      simulated: true,
    }));
  });

  it('synchronizes the current level without fabricating a callback', () => {
    const manager = new HosannaMemoryPressureManager();
    const listener = vi.fn();
    manager.addListener(listener);
    manager.report({
      level: 'low',
      source: 'web-emulator',
      scope: 'application',
      simulated: true,
    });

    manager.setCurrentLevel('normal');

    expect(manager.currentLevel).toBe('normal');
    expect(manager.revision).toBe(1);
    expect(manager.lastEvent?.level).toBe('low');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('continues delivering when one listener throws', () => {
    const manager = new HosannaMemoryPressureManager();
    const retained = vi.fn();
    manager.addListener(() => {
      throw new Error('test listener failure');
    });
    manager.addListener(retained);

    expect(() => manager.report({
      level: 'normal',
      source: 'web-emulator',
      scope: 'application',
    })).not.toThrow();
    expect(retained).toHaveBeenCalledTimes(1);
  });
});
