import { describe, expect, it } from 'vitest';
import type { AppInfo } from './appDiscovery';
import { isHosannaGameApp } from './gameAppDetection';

describe('isHosannaGameApp', () => {
  it('detects the dedicated game app id', () => {
    const app: AppInfo = {
      appId: 'hosanna-game',
      port: 59151,
      appType: 'web',
      connected: true,
    };

    expect(isHosannaGameApp(app)).toBe(true);
  });

  it('detects the current default web game by metadata name', () => {
    const app: AppInfo = {
      appId: 'default-web',
      port: 59151,
      appType: 'web',
      connected: true,
      metadata: { name: 'Hosanna Game' },
    };

    expect(isHosannaGameApp(app)).toBe(true);
  });

  it('does not treat normal web apps as games', () => {
    const app: AppInfo = {
      appId: 'bibleteaching',
      port: 59156,
      appType: 'web',
      connected: true,
      metadata: { name: 'bibleteaching', platform: 'web' },
    };

    expect(isHosannaGameApp(app)).toBe(false);
    expect(isHosannaGameApp(undefined)).toBe(false);
  });
});
