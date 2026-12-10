/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { ISGNMaskGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { MaskView } from './Mask';

function setPlatform(platform: 'Web' | 'Roku') {
  (globalThis as any).GetPlatform = () => platform;
}

function installContainer(configEntries: Record<string, unknown> = {}, scale = 1.5) {
  const appUtils = AppUtils.instance;
  (appUtils as any).__hs_global = {
    __hs_container: {
      nodePool: {},
      viewManager: {},
      viewBuilder: {},
      focusManager: {},
      instancePool: {},
      hosannaDevice: {
        resolutionInfo: { scale, suffix: 'fhd' },
      },
      appConfig: {
        get: vi.fn((key: string) => configEntries[key]),
      },
    },
  };
}

/** A Roku compiled record as the launch-time CompileShapes pass stores it. */
const COMPILED_CARD = {
  uri: 'cachefs:/hosanna-shapes/abc.9.png',
  translationOffset: [0, 0],
  sizeOffset: [0, 0],
  maskUri: 'cachefs:/hosanna-shapes/abc-mask.png',
};

/** A compiled record for a style that did NOT declare `mask: true`. */
const COMPILED_CARD_NO_MASK = {
  uri: 'cachefs:/hosanna-shapes/abc.9.png',
  translationOffset: [0, 0],
  sizeOffset: [0, 0],
};

function makeRenderer(): ISGNMaskGroup & { update: ReturnType<typeof vi.fn> } {
  return {
    visible: false,
    div: {},
    mount: vi.fn(),
    update: vi.fn(),
  } as unknown as ISGNMaskGroup & { update: ReturnType<typeof vi.fn> };
}

function makeMask(renderer: ISGNMaskGroup): MaskView {
  const view = new MaskView();
  view.visible = true;
  (view as any).renderer = renderer;
  return view;
}

describe('MaskView', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  afterEach(() => {
    setPlatform('Web');
  });

  describe('bitmap masks (regression)', () => {
    it('passes maskUri/maskSize/maskOffset through to the renderer off-Roku', () => {
      setPlatform('Web');
      installContainer();
      const renderer = makeRenderer();
      const view = makeMask(renderer);

      view.render({ maskUri: 'pkg:/mask.png', maskSize: [300, 150], maskOffset: [5, 7] } as any);

      expect(renderer.visible).toBe(true);
      const fields = renderer.update.mock.calls[0][0];
      expect(fields.maskUri).toBe('pkg:/mask.png');
      expect(fields.maskSize).toEqual([300, 150]);
      expect(fields.maskOffset).toEqual([5, 7]);
    });

    it('scales maskSize by the device resolution scale on Roku', () => {
      setPlatform('Roku');
      installContainer({}, 1.5);
      const renderer = makeRenderer();
      const view = makeMask(renderer);

      view.render({ maskUri: 'pkg:/mask.png', maskSize: [100, 50] } as any);

      const fields = renderer.update.mock.calls[0][0];
      expect(fields.maskSize).toEqual([150, 75]);
      expect(fields.maskUri).toBe('pkg:/mask.png');
    });

    it('hides the renderer without touching mask fields when invisible', () => {
      setPlatform('Web');
      installContainer();
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.visible = false;

      view.render({ maskUri: 'pkg:/mask.png' } as any);

      expect(renderer.visible).toBe(false);
      expect(renderer.update).not.toHaveBeenCalled();
    });
  });

  describe('shapeStyle masks', () => {
    it('passes shapeStyle through to the bridge renderer off-Roku', () => {
      setPlatform('Web');
      installContainer();
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'card';

      view.render({ shapeStyle: 'card' } as any);

      const fields = renderer.update.mock.calls[0][0];
      expect(fields.shapeStyle).toBe('card');
    });

    it('swizzles shapeStyle to the compiled mask image on Roku', () => {
      setPlatform('Roku');
      installContainer({ 'theme.compiledShapes.card': COMPILED_CARD });
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'card';

      view.render({ shapeStyle: 'card' } as any);

      const fields = renderer.update.mock.calls[0][0];
      expect('shapeStyle' in fields).toBe(false);
      expect(fields.maskUri).toBe('cachefs:/hosanna-shapes/abc-mask.png');
    });

    it('wins over a declared maskUri in the same render (Roku)', () => {
      setPlatform('Roku');
      installContainer({ 'theme.compiledShapes.card': COMPILED_CARD });
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'card';
      view.maskUri = 'pkg:/fallback.png';

      view.render({ shapeStyle: 'card', maskUri: 'pkg:/fallback.png' } as any);

      const fields = renderer.update.mock.calls[0][0];
      expect(fields.maskUri).toBe('cachefs:/hosanna-shapes/abc-mask.png');
    });

    it('keeps the declared maskUri and warns when the key has no compiled shape (Roku)', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      setPlatform('Roku');
      installContainer({});
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'missing';

      view.render({ shapeStyle: 'missing', maskUri: 'pkg:/fallback.png' } as any);

      const fields = renderer.update.mock.calls[0][0];
      expect(fields.maskUri).toBe('pkg:/fallback.png');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('missing'));
      warn.mockRestore();
    });

    it('keeps the shape mask when maskUri is cleared to undefined (Roku)', () => {
      // BaseView.render forwards keys even with undefined values, so a
      // `maskUri: undefined` change must still re-trigger the swizzle rather
      // than pass through and drop the shape mask (precedence regression).
      setPlatform('Roku');
      installContainer({ 'theme.compiledShapes.card': COMPILED_CARD });
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'card';

      view.render({ maskUri: undefined } as any);

      const fields = renderer.update.mock.calls[0][0];
      expect(fields.maskUri).toBe('cachefs:/hosanna-shapes/abc-mask.png');
    });

    it('restores the declared maskUri when shapeStyle is cleared (Roku)', () => {
      setPlatform('Roku');
      installContainer({ 'theme.compiledShapes.card': COMPILED_CARD });
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.maskUri = 'pkg:/fallback.png';
      view.shapeStyle = 'card';

      view.render({ shapeStyle: 'card' } as any);
      expect(renderer.update.mock.calls[0][0].maskUri).toBe('cachefs:/hosanna-shapes/abc-mask.png');

      view.shapeStyle = '';
      view.render({ shapeStyle: '' } as any);

      expect(renderer.update.mock.calls[1][0].maskUri).toBe('pkg:/fallback.png');
    });

    it('keeps the declared maskUri and warns when the style is not a mask source (Roku)', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      setPlatform('Roku');
      installContainer({ 'theme.compiledShapes.card': COMPILED_CARD_NO_MASK });
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'card';

      view.render({ shapeStyle: 'card', maskUri: 'pkg:/fallback.png' } as any);

      const fields = renderer.update.mock.calls[0][0];
      expect(fields.maskUri).toBe('pkg:/fallback.png');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('mask: true'));
      warn.mockRestore();
    });
  });

  describe('Roku maskSize default', () => {
    it('sizes the mask to the laid-out view rect when no maskSize is declared', () => {
      setPlatform('Roku');
      installContainer({ 'theme.compiledShapes.card': COMPILED_CARD }, 1.5);
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'card';
      view.calculatedWidth = 200;
      view.calculatedHeight = 100;

      view.render({ shapeStyle: 'card' } as any);

      expect((renderer as any).maskSize).toEqual([300, 150]);
    });

    it('applies the view-rect default when layout runs after render', () => {
      setPlatform('Roku');
      installContainer({ 'theme.compiledShapes.card': COMPILED_CARD }, 1.5);
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'card';

      view.render({ shapeStyle: 'card' } as any);
      expect((renderer as any).maskSize).toBeUndefined();

      view.calculatedWidth = 200;
      view.calculatedHeight = 100;
      view.layoutAt(0, 0, 1920, 1080);

      expect((renderer as any).maskSize).toEqual([300, 150]);
    });

    it('never overrides a declared maskSize', () => {
      setPlatform('Roku');
      installContainer({ 'theme.compiledShapes.card': COMPILED_CARD }, 1.5);
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'card';
      view.maskSize = [100, 50];
      view.calculatedWidth = 200;
      view.calculatedHeight = 100;

      view.render({ shapeStyle: 'card', maskSize: [100, 50] } as any);

      const fields = renderer.update.mock.calls[0][0];
      expect(fields.maskSize).toEqual([150, 75]);
      expect((renderer as any).maskSize).toBeUndefined();
    });

    it('does not apply off-Roku (native bridges already fall back to the view rect)', () => {
      setPlatform('Web');
      installContainer({}, 1.5);
      const renderer = makeRenderer();
      const view = makeMask(renderer);
      view.shapeStyle = 'card';
      view.calculatedWidth = 200;
      view.calculatedHeight = 100;

      view.render({ shapeStyle: 'card' } as any);
      view.layoutAt(0, 0, 1920, 1080);

      expect((renderer as any).maskSize).toBeUndefined();
    });
  });
});
