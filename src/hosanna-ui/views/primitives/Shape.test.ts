import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISGNPoster, ISGNShape } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { BaseAppInitializer } from '../../targets/common/app/AppInitializer';
import { AppConfig, type IAppConfig } from '../lib/AppConfig';
import { ShapeView } from './Shape';

function setRoku(value: boolean) {
  vi.stubGlobal('__ROKU__', value);
}

function makeCompiledShapeAppConfig(uri = 'cachefs:/hosanna-shapes/primary.9.png') {
  return {
    get: vi.fn((key: string) => key === 'theme.compiledShapes.primaryButton'
      ? {
        uri,
        translationOffset: [-8, -4],
        sizeOffset: [24, 24],
      }
      : undefined),
  } as unknown as IAppConfig;
}

describe('ShapeView', () => {
  let previousGlobalAA: ReturnType<typeof GetGlobalAA>;

  beforeEach(() => {
    previousGlobalAA = GetGlobalAA();
    addWebGlobals();
    SetGlobalAA({});
    new BaseAppInitializer().createIOCContainer();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    SetGlobalAA(previousGlobalAA);
  });

  it('renders a Roku shape as a Poster with the compiled uri and offsets', () => {
    setRoku(true);
    const poster = { update: vi.fn() } as unknown as ISGNPoster;
    const view = new ShapeView();
    (view as unknown as { _renderer: ISGNPoster })._renderer = poster;
    Object.defineProperty(view, 'appConfig', { value: makeCompiledShapeAppConfig() });
    view.width = 42;
    view.height = 24;
    view.translation = [100, 50];
    view.shapeStyleKey = 'primaryButton';

    (view as unknown as { renderRokuCompiledShape: () => void }).renderRokuCompiledShape();

    expect(poster.uri).toBe('cachefs:/hosanna-shapes/primary.9.png');
    expect(poster.width).toBe(66);
    expect(poster.height).toBe(48);
    expect(poster.loadWidth).toBe(66);
    expect(poster.loadHeight).toBe(48);
    expect(poster.loadDisplayMode).toBe('scaleToFill');
    expect(poster.translation).toEqual([92, 46]);
  });

  it('loads a compiled local surface synchronously with its final geometry already applied', () => {
    setRoku(true);
    const atLoad: Array<Record<string, unknown>> = [];
    const poster = { width: 0, height: 0, loadWidth: 0, loadHeight: 0, loadSync: false,
      set uri(value: string) {
        atLoad.push({ uri: value, loadSync: this.loadSync, width: this.width, height: this.height,
          loadWidth: this.loadWidth, loadHeight: this.loadHeight });
      },
      update: vi.fn(),
    } as unknown as ISGNPoster;
    const view = new ShapeView();
    Object.defineProperty(view, '_renderer', { value: poster });
    Object.defineProperty(view, 'appConfig', { value: makeCompiledShapeAppConfig() });
    view.width = 580;
    view.height = 120;
    view.shapeStyleKey = 'primaryButton';

    view.render({ shapeStyleKey: 'primaryButton' });

    expect(atLoad).toEqual([{ uri: 'cachefs:/hosanna-shapes/primary.9.png', loadSync: true,
      width: 604, height: 144, loadWidth: 604, loadHeight: 144 }]);
  });

  it('does not replace an unchanged texture during repeated render and layout passes', () => {
    setRoku(true);
    let uri = '';
    const writes: string[] = [];
    const poster = {
      get uri() { return uri; },
      set uri(value: string) { uri = value; writes.push(value); },
      update(fields: Record<string, unknown>) { Object.assign(this, fields); },
    } as unknown as ISGNPoster;
    const view = new ShapeView();
    Object.defineProperty(view, '_renderer', { value: poster });
    Object.defineProperty(view, 'appConfig', { value: makeCompiledShapeAppConfig() });
    view.width = 580;
    view.height = 120;
    view.shapeStyleKey = 'primaryButton';

    for (let index = 0; index < 4; index++) {
      view.render({ opacity: 1 });
      view.applyLayoutStateToNativeRenderer({ width: 580, height: 120 });
      view.layoutAt(0, 0, 1920, 1080);
    }

    expect(writes).toEqual(['cachefs:/hosanna-shapes/primary.9.png']);
  });

  it.each([
    ['pkg:/assets/normal.9.png', true],
    ['cachefs:/shapes/normal.9.png', true],
    ['https://assets.example/normal.9.png', false],
    ['http://assets.example/normal.9.png', false],
  ])('selects local-only synchronous loading for %s, including a reused Poster', (uri, synchronous) => {
    setRoku(true);
    const poster = { loadSync: !synchronous, update: vi.fn() } as unknown as ISGNPoster;
    const view = new ShapeView();
    Object.defineProperty(view, '_renderer', { value: poster });
    Object.defineProperty(view, 'appConfig', { value: makeCompiledShapeAppConfig(uri) });
    view.width = 580;
    view.height = 120;
    view.shapeStyleKey = 'primaryButton';

    view.render({ shapeStyleKey: 'primaryButton' });

    expect(poster.uri).toBe(uri);
    expect(poster.loadSync).toBe(synchronous);
  });

  it('switches normal and focused textures without moving or resizing the surface', () => {
    setRoku(true);
    const poster = { width: 0, height: 0, translation: [0, 0],
      update(fields: Record<string, unknown>) { Object.assign(this, fields); } } as unknown as ISGNPoster;
    const view = new ShapeView();
    Object.defineProperty(view, '_renderer', { value: poster });
    const config = new AppConfig();
    config.setConfig({ theme: { compiledShapes: {
      normal: { uri: 'pkg:/normal.9.png', translationOffset: [-4, 0], sizeOffset: [8, 8] },
      focused: { uri: 'pkg:/focused.9.png', translationOffset: [-4, 0], sizeOffset: [8, 8] },
    } } });
    Object.defineProperty(view, 'appConfig', { value: config });
    view.width = 580;
    view.height = 120;
    for (const shapeStyleKey of ['normal', 'focused', 'normal', 'focused', 'normal']) {
      view.shapeStyleKey = shapeStyleKey;
      view.layoutAt(40, 60, 1920, 1080);
      view.render({ shapeStyleKey });
      expect(poster.uri).toBe(`pkg:/${shapeStyleKey}.9.png`);
      expect(poster.loadSync).toBe(true);
      expect([poster.width, poster.height]).toEqual([588, 128]);
      expect(poster.translation).toEqual([36, 60]);
    }
  });

  it('leaves the Poster untouched when the style is not compiled', () => {
    setRoku(true);
    const poster = { update: vi.fn() } as unknown as ISGNPoster;
    const view = new ShapeView();
    (view as unknown as { _renderer: ISGNPoster })._renderer = poster;
    Object.defineProperty(view, 'appConfig', { value: makeCompiledShapeAppConfig() });
    view.shapeStyleKey = 'missingStyle';

    (view as unknown as { renderRokuCompiledShape: () => void }).renderRokuCompiledShape();

    expect(poster.uri).toBeUndefined();
  });

  it('forwards shapeStyleKey to the hs_shape renderer on non-Roku platforms', () => {
    setRoku(false);
    const renderer = { update: vi.fn() } as unknown as ISGNShape;
    const view = new ShapeView();
    (view as unknown as { _renderer: ISGNShape })._renderer = renderer;
    view.shapeStyleKey = 'primaryButton';

    view.render({ shapeStyleKey: 'primaryButton' });

    expect(renderer.shapeStyleKey).toBe('primaryButton');
  });
});
