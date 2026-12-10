import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  APP_CONFIG_SOURCE_PATH_KEY,
  ConfigurationLoader,
  getAppConfigCandidatePaths,
  getPlatformAppConfigVariantName,
  resolveAppConfigSelector,
} from './ConfigurationLoader';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Expression, PlatformType } from '@hs-src/hosanna-bridge-core/api';

const files = new Map<string, string>();
let shownErrors: Array<{ title: string; message: string }> = [];

class TestConfigurationLoader extends ConfigurationLoader {
  override showConfigurationError(title: string, message: string): void {
    shownErrors.push({ title, message });
  }
}

function setJson(path: string, value: unknown): void {
  files.set(path, JSON.stringify(value));
}

describe('ConfigurationLoader app config variants', () => {
  beforeEach(() => {
    files.clear();
    shownErrors = [];
    vi.restoreAllMocks();
    vi.stubGlobal('ReadAsciiFile', (path: string) => {
      if (!files.has(path)) {
        throw new Error(`missing ${path}`);
      }
      return files.get(path)!;
    });
  });

  it('selects an explicit appConfig short-name override and resolves inheritance', async () => {
    setJson('pkg:/assets/meta/app.config.json', {
      theme: { colors: { primary: '#fff', secondary: '#ccc' } },
      rows: ['base'],
    });
    setJson('pkg:/assets/meta/app.config.mobile.json', {
      $extendFile: './app.config.json',
      theme: { colors: { primary: '#000' } },
      rows: ['mobile'],
    });

    const config = await new TestConfigurationLoader().loadAppConfig({ appConfig: 'mobile' });

    expect(config).toMatchObject({
      theme: { colors: { primary: '#000', secondary: '#ccc' } },
      rows: ['mobile'],
    });
    expect(config[APP_CONFIG_SOURCE_PATH_KEY]).toBe('pkg:/assets/meta/app.config.mobile.json');
  });

  it('loads canonical build config and keeps loadDebugFlags as a deprecated alias', () => {
    setJson('pkg:/assets/meta/build-config.json', {
      remoteDebug: { isEnabled: true, host: 'localhost' },
    });

    const loader = new TestConfigurationLoader();

    expect(loader.loadBuildConfig()).toEqual({
      remoteDebug: { isEnabled: true, host: 'localhost' },
    });
    expect(loader.loadDebugFlags()).toEqual({
      remoteDebug: { isEnabled: true, host: 'localhost' },
    });
  });

  it('passes launch args through when loading build config', () => {
    setJson('pkg:/assets/meta/build-config.json?env=dev&profile=no-spinner', {
      remoteDebug: { isEnabled: false },
      profile: 'no-spinner',
    });

    const loader = new TestConfigurationLoader();

    expect(loader.loadBuildConfig({ env: 'dev', profile: 'no-spinner' })).toEqual({
      remoteDebug: { isEnabled: false },
      profile: 'no-spinner',
    });
  });

  it('exports app config candidate helpers for remote config loaders', () => {
    expect(resolveAppConfigSelector('mobile', 'https://cdn.example.com/config')).toBe('https://cdn.example.com/config/app.config.mobile.json');
    expect(getPlatformAppConfigVariantName(PlatformType.Roku)).toBe('roku');
    expect(getAppConfigCandidatePaths({
      expression: Expression.TV,
      platform: PlatformType.Web,
      basePath: 'https://cdn.example.com/config/',
    })).toEqual([
      'https://cdn.example.com/config/app.config.tv.json',
      'https://cdn.example.com/config/app.config.web.json',
      'https://cdn.example.com/config/app.config.json',
    ]);
  });

  it('uses the expression variant before platform variant when no explicit override is present', async () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    setJson('pkg:/assets/meta/app.config.json', { variant: 'base' });
    setJson('pkg:/assets/meta/app.config.web.json', { variant: 'platform' });
    setJson('pkg:/assets/meta/app.config.tv.json', { variant: 'expression' });

    const config = await new TestConfigurationLoader().loadAppConfig({ expression: Expression.TV });

    expect(config).toMatchObject({ variant: 'expression' });
  });

  it('falls back to the platform variant when the expression variant is absent', async () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    setJson('pkg:/assets/meta/app.config.json', { variant: 'base' });
    setJson('pkg:/assets/meta/app.config.web.json', { variant: 'platform' });

    const config = await new TestConfigurationLoader().loadAppConfig({ expression: Expression.TV });

    expect(config).toMatchObject({ variant: 'platform' });
  });

  it('falls back to base config on Roku when local TV and Roku variants are absent', async () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);
    setJson('pkg:/assets/meta/app.config.json', { variant: 'base' });

    const config = await new TestConfigurationLoader().loadAppConfig({ expression: Expression.TV });

    expect(config).toMatchObject({ variant: 'base' });
  });

  it('treats Vite SPA fallback HTML for a missing expression variant as absent', async () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    files.set('pkg:/assets/meta/app.config.tv.json', '<!DOCTYPE html><html><head></head><body></body></html>');
    setJson('pkg:/assets/meta/app.config.web.json', { variant: 'platform' });
    setJson('pkg:/assets/meta/app.config.json', { variant: 'base' });

    const config = await new TestConfigurationLoader().loadAppConfig({ expression: Expression.TV });

    expect(config).toMatchObject({ variant: 'platform' });
  });

  it('rejects a malformed selected expression variant instead of falling back to platform config', async () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    files.set('pkg:/assets/meta/app.config.tv.json', '{');
    setJson('pkg:/assets/meta/app.config.web.json', { variant: 'platform' });
    setJson('pkg:/assets/meta/app.config.json', { variant: 'base' });

    await expect(new TestConfigurationLoader().loadAppConfig({ expression: Expression.TV })).rejects.toThrow();
  });

  it('rejects when a selected variant has a missing inherited parent', async () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    setJson('pkg:/assets/meta/app.config.tv.json', {
      $extendFile: './app.config.missing-parent.json',
      variant: 'phone',
    });
    setJson('pkg:/assets/meta/app.config.web.json', { variant: 'platform' });
    setJson('pkg:/assets/meta/app.config.json', { variant: 'base' });

    await expect(new TestConfigurationLoader().loadAppConfig({ expression: Expression.TV })).rejects.toThrow('missing-parent');
  });

  it('rejects when an explicit appConfig is missing instead of falling back to base config', async () => {
    setJson('pkg:/assets/meta/app.config.json', { variant: 'base' });

    await expect(new TestConfigurationLoader().loadAppConfig({ appConfig: 'missing' })).rejects.toThrow('app.config.missing.json');
  });

  it('falls back to base config when no variant exists', async () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    setJson('pkg:/assets/meta/app.config.json', { variant: 'base' });

    const config = await new TestConfigurationLoader().loadAppConfig({ expression: Expression.TV });

    expect(config).toMatchObject({ variant: 'base' });
  });

  it('supports explicit file-name and path selectors', async () => {
    setJson('pkg:/assets/meta/app.config.mobile.json', { variant: 'file-name' });
    setJson('/tmp/custom-app.config.json', { variant: 'path' });

    await expect(new TestConfigurationLoader().loadAppConfig({ appConfig: 'app.config.mobile.json' })).resolves.toMatchObject({ variant: 'file-name' });
    await expect(new TestConfigurationLoader().loadAppConfig({ appConfig: '/tmp/custom-app.config.json' })).resolves.toMatchObject({ variant: 'path' });
  });

  it('preserves absolute path roots when resolving relative $extendFile parents', () => {
    setJson('/tmp/app.config.base.json', { theme: { base: true, child: false } });
    setJson('/tmp/app.config.child.json', {
      $extendFile: './app.config.base.json',
      theme: { child: true },
    });

    expect(new TestConfigurationLoader().loadResolvedAppConfig('/tmp/app.config.child.json')).toEqual({
      theme: { base: true, child: true },
    });
  });

  it('throws for invalid $extendFile usage when resolving a specific file', () => {
    setJson('pkg:/assets/meta/app.config.bad.json', { $extendFile: 1 });
    setJson('pkg:/assets/meta/app.config.nested.json', { theme: { $extendFile: './app.config.json' } });

    const loader = new TestConfigurationLoader();
    expect(() => loader.loadResolvedAppConfig('pkg:/assets/meta/app.config.bad.json')).toThrow('$extendFile in pkg:/assets/meta/app.config.bad.json must be a string');
    expect(() => loader.loadResolvedAppConfig('pkg:/assets/meta/app.config.nested.json')).toThrow('$extendFile is only allowed at the root');
  });

  it('detects circular inheritance', () => {
    setJson('pkg:/assets/meta/app.config.a.json', { $extendFile: './app.config.b.json' });
    setJson('pkg:/assets/meta/app.config.b.json', { $extendFile: './app.config.a.json' });

    expect(() => new TestConfigurationLoader().loadResolvedAppConfig('pkg:/assets/meta/app.config.a.json')).toThrow('Circular app config inheritance detected');
  });

  it('validates inheritance keys encoded with JSON unicode escapes', () => {
    files.set('pkg:/assets/meta/app.config.json', '{"theme":{"\\u0024extendFile":"bad.json"}}');
    expect(() => new TestConfigurationLoader().loadResolvedAppConfig('pkg:/assets/meta/app.config.json'))
      .toThrow('$extendFile is only allowed at the root');
  });

  it('loads a compiled graph without recursively inspecting its descendants', () => {
    const config = { theme: { colors: { primary: '#fff' } }, cells: {} };
    setJson('pkg:/assets/meta/app.config.json', config);
    const parsed = { ...config };
    Object.defineProperty(parsed, 'cells', { enumerable: true, get: () => { throw new Error('Unexpected graph traversal'); } });
    vi.spyOn(JSON, 'parse').mockReturnValueOnce(parsed);
    expect(new TestConfigurationLoader().loadResolvedAppConfig('pkg:/assets/meta/app.config.json')).toBe(parsed);
  });

  it('does not depend on JSON records exposing hasOwnProperty while validating inheritance', async () => {
    setJson('pkg:/assets/meta/app.config.json', {
      theme: {
        hasOwnProperty: false,
        colors: { primary: '#fff' },
      },
      rows: [{ id: 'hero' }],
    });
    setJson('pkg:/assets/meta/app.config.tv.json', {
      $extendFile: './app.config.json',
      appSettings: { expression: 'tv' },
    });

    await expect(new TestConfigurationLoader().loadAppConfig({ expression: Expression.TV })).resolves.toMatchObject({
      theme: {
        hasOwnProperty: false,
        colors: { primary: '#fff' },
      },
      rows: [{ id: 'hero' }],
      appSettings: { expression: 'tv' },
    });
  });
});

describe('ConfigurationLoader configuration error dialog', () => {
  interface TestDialog {
    title?: string;
    message?: string[];
    buttons?: string[];
    buttonSelected?: number;
    close?: boolean;
    observeField(field: string, callback: () => void): void;
    observeFieldScoped(field: string, callback: () => void): void;
    unobserveFieldScoped: ReturnType<typeof vi.fn>;
    select(index: number): void;
  }
  let dialog: TestDialog;
  let scene: { dialog: unknown; setFocus: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    scene = { dialog: undefined, setFocus: vi.fn() };
    vi.stubGlobal('GetGlobalAA', () => ({ scene }));
    vi.stubGlobal('CreateObject', (type: string, subtype: string) => {
      expect([type, subtype]).toEqual(['roSGNode', 'StandardMessageDialog']);
      const observers: Record<string, () => void> = {};
      dialog = {
        observeField: (field, callback) => { observers[field] = callback; },
        observeFieldScoped: (field, callback) => { observers[field] = callback; },
        unobserveFieldScoped: vi.fn((field: string) => { delete observers[field]; }),
        select: index => { dialog.buttonSelected = index; observers.buttonSelected?.(); },
      };
      return dialog;
    });
  });

  it('keeps the single OK button and closes on selection by default', () => {
    new ConfigurationLoader().showConfigurationError('Title', 'Message');

    expect(dialog).toMatchObject({ title: 'Title', message: ['Message'], buttons: ['OK'] });
    expect(scene.dialog).toBe(dialog);
    dialog.select(0);
    expect(scene.dialog).toBeNull();
    expect(dialog.close).toBe(true);
    expect(scene.setFocus).toHaveBeenCalledWith(true);
    expect(dialog.unobserveFieldScoped).toHaveBeenCalledWith('buttonSelected');
    expect(dialog.unobserveFieldScoped).toHaveBeenCalledWith('wasClosed');
  });

  it.each([0, 1])('shows the given buttons, closes, restores focus and reports button %s', index => {
    const onButtonSelected = vi.fn(() => {
      expect(scene.dialog).toBeNull();
      expect(dialog.close).toBe(true);
      expect(scene.setFocus).toHaveBeenCalledWith(true);
    });
    new ConfigurationLoader().showConfigurationError('Title', 'Message', { buttons: ['Retry', 'Close'], onButtonSelected });

    expect(dialog.buttons).toEqual(['Retry', 'Close']);
    expect(onButtonSelected).not.toHaveBeenCalled();
    dialog.select(index);
    expect(onButtonSelected).toHaveBeenCalledExactlyOnceWith(index);
  });

  it('falls back to OK when the given button list is empty', () => {
    const onButtonSelected = vi.fn();
    new ConfigurationLoader().showConfigurationError('Title', 'Message', { buttons: [], onButtonSelected });

    expect(dialog.buttons).toEqual(['OK']);
    dialog.select(0);
    expect(onButtonSelected).toHaveBeenCalledExactlyOnceWith(0);
  });
});
