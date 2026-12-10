import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseApp } from './BaseApp';

vi.mock('@hs-platform/PlatformAppInitializer', () => ({
  PlatformAppInitializer: class {},
}));

const prepareScene = (BaseApp.prototype as unknown as { prepareScene(): void }).prepareScene;

describe('Roku initial scene backdrop', () => {
  let previousGlobalAA: ReturnType<typeof GetGlobalAA>;

  beforeEach(() => {
    previousGlobalAA = GetGlobalAA();
    SetGlobalAA({});
    vi.stubGlobal('hs_native_roku', () => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    SetGlobalAA(previousGlobalAA);
  });

  function makeScene(backdrop?: { visible: boolean }) {
    const changes: string[] = [];
    let backgroundColor = '#333344';
    const scene = {
      id: '',
      get backgroundColor() { return backgroundColor; },
      set backgroundColor(value: string) {
        backgroundColor = value;
        changes.push('background');
      },
      findNode: vi.fn(() => {
        expect(backgroundColor).toBe('#000000');
        changes.push('lookup');
        return backdrop;
      }),
      mount: vi.fn(),
    };
    const app = Object.create(BaseApp.prototype) as BaseApp;
    // Bound the native renderer setter; exercise the real scene preparation.
    Object.defineProperties(app, {
      scene: { value: scene },
      renderer: { value: undefined, writable: true },
    });
    return { app, scene, changes };
  }

  it('starts with an opaque black full-screen rectangle in the Roku template', () => {
    const xml = readFileSync(resolve(__dirname, '../app-roku/HosannaApp.xml'), 'utf8');
    const document = new DOMParser().parseFromString(xml, 'application/xml');
    expect(document.querySelector('parsererror')).toBeNull();
    const backdrop = document.querySelector('children > Rectangle[id="hs_startupBackdrop"]');
    expect(backdrop).not.toBeNull();
    expect(backdrop?.getAttribute('width')).toBe('1920');
    expect(backdrop?.getAttribute('height')).toBe('1080');
    expect(backdrop?.getAttribute('color')).toBe('0x000000FF');
    expect(backdrop?.getAttribute('visible')).not.toBe('false');
    expect(backdrop?.getAttribute('opacity') ?? '1').toBe('1');
  });

  it('establishes the black scene before hiding the backdrop, including repeated preparation', () => {
    vi.stubGlobal('__ROKU__', true);
    const backdrop = { visible: true };
    const { app, scene, changes } = makeScene(backdrop);

    prepareScene.call(app);
    prepareScene.call(app);

    expect(changes).toEqual(['background', 'lookup', 'background', 'lookup']);
    expect(scene.findNode).toHaveBeenCalledWith('hs_startupBackdrop');
    expect(backdrop.visible).toBe(false);
    expect(scene.id).toBe('mainScene');
  });

  it('supports Roku scenes without the template backdrop', () => {
    vi.stubGlobal('__ROKU__', true);
    const { app, scene } = makeScene();

    expect(() => prepareScene.call(app)).not.toThrow();
    expect(scene.backgroundColor).toBe('#000000');
  });

  it('does not touch a browser scene backdrop', () => {
    vi.stubGlobal('__ROKU__', false);
    const backdrop = { visible: true };
    const { app, scene } = makeScene(backdrop);

    prepareScene.call(app);

    expect(scene.findNode).not.toHaveBeenCalled();
    expect(backdrop.visible).toBe(true);
    expect(scene.mount).toHaveBeenCalledOnce();
  });
});
