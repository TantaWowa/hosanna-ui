import { afterEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AsyncCommand } from '../../async/AsyncApi';
import { AppConfig, type IAppConfig } from '../../views/lib/AppConfig';
import { loadShapesForAppConfig, THEME_COMPILED_SHAPES_KEY, THEME_SHAPES_KEY } from './ShapeLoader';
import { getOuterShadowOutsets } from './ShapePatchResolver';
import type { CompiledShapeNative, CompiledShapeRoku, ShapeShadow, ShapeStyleEntry } from './ShapeTypes';

function setRoku(value: boolean | undefined) {
  (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = value;
}

function makeAppConfig(shapes: Record<string, ShapeStyleEntry> | undefined, suppliedCompiled?: Record<string, CompiledShapeRoku>) {
  const branches: Record<string, unknown> = {};
  return {
    branches,
    get: (key: string, defaultValue?: unknown) => {
      const value = key === THEME_SHAPES_KEY
        ? shapes
        : key === THEME_COMPILED_SHAPES_KEY ? suppliedCompiled : undefined;
      return value === undefined ? defaultValue : value;
    },
    updateBranch: (key: string, value: unknown) => {
      branches[key] = value;
    },
  } as unknown as IAppConfig & { branches: Record<string, unknown> };
}

describe('ShapeLoader', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    setRoku(undefined);
  });

  it('resolves without storing anything when theme.shapes is absent', async () => {
    const appConfig = makeAppConfig(undefined);
    await loadShapesForAppConfig(appConfig);
    expect(appConfig.branches[THEME_COMPILED_SHAPES_KEY]).toBeUndefined();
  });

  it('retains native shape fields alongside generated image metadata in the browser', async () => {
    vi.spyOn(AsyncCommand.prototype, 'dispatch').mockImplementation(function (this: AsyncCommand) {
      this.promise = HsPromise.resolve<unknown>(undefined);
    });
    const appConfig = makeAppConfig({
      primaryButton: {
        fillColor: '#0B55B6',
        cornerRadius: 26,
        strokeColor: '#76A8EB',
        strokeWidth: 3,
      },
      chip: {
        fillColor: '#FFFFFF',
        cornerRadius: 'pill',
      },
    });
    await loadShapesForAppConfig(appConfig);

    const compiled = appConfig.branches[THEME_COMPILED_SHAPES_KEY] as Record<string, CompiledShapeNative>;
    expect(compiled.primaryButton).toMatchObject({
      kind: 'roundRect',
      fillColor: '#0B55B6',
      cornerRadius: 26,
      strokeColor: '#76A8EB',
      strokeWidth: 3,
      shadows: [],
      uri: expect.stringMatching(/^cachefs:\/hosanna-shapes\/.+\.9\.png$/),
      translationOffset: [-0, -0],
      sizeOffset: [0, 0],
    });
    expect(compiled.chip.cornerRadius).toBe('pill');
  });

  it('preserves generated image metadata and resolves Button field references in the browser', async () => {
    const patch: CompiledShapeRoku = {
      uri: 'pkg:/assets/generated/shapes/button.9.png',
      translationOffset: [-8, 0], sizeOffset: [16, 16], rendererContractVersion: 1,
    };
    const appConfig = new AppConfig();
    appConfig.setConfig({ theme: {
      shapes: { button: { fillColor: '#0646A5FF', cornerRadius: 40, delivery: 'embedded' } },
      compiledShapes: { button: patch },
      buttonBackgrounds: { button: {
        uri: '~theme.compiledShapes.button',
        translationOffset: '~theme.compiledShapes.button',
        sizeOffset: '~theme.compiledShapes.button',
      } },
    } });
    const dispatch = vi.spyOn(AsyncCommand.prototype, 'dispatch');
    await loadShapesForAppConfig(appConfig);
    expect(appConfig.get('theme.compiledShapes.button')).toMatchObject({
      ...patch, kind: 'roundRect', fillColor: '#0646A5FF', cornerRadius: 40,
    });
    expect(appConfig.get('theme.buttonBackgrounds.button')).toEqual({
      uri: patch.uri, translationOffset: patch.translationOffset, sizeOffset: patch.sizeOffset,
    });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it.each([true, false])('compiles uri and shadow-outset offsets and awaits the task with Roku=%s', isRoku => {
    setRoku(isRoku);
    let dispatchedArgs: { requests?: Record<string, unknown> } | undefined;
    let commandPromise: HsPromise<unknown> | undefined;
    vi.spyOn(AsyncCommand.prototype, 'dispatch').mockImplementation(function (this: AsyncCommand, _command, args) {
      dispatchedArgs = args as typeof dispatchedArgs;
      this.promise = new HsPromise(undefined);
      commandPromise = this.promise;
    });

    const shadows: ShapeShadow[] = [{ x: 0, y: 8, blur: 16, spread: 0, color: '#2D68A62E' }];
    const appConfig = makeAppConfig({
      cardBackground: {
        fillColor: '#F8FBFFE8',
        cornerRadius: [36, 36, 64, 24],
        shadows,
        width: 400,
        height: 144,
      },
    });

    let resolved = false;
    loadShapesForAppConfig(appConfig).then(() => {
      resolved = true;
    });

    const compiled = appConfig.branches[THEME_COMPILED_SHAPES_KEY] as Record<string, CompiledShapeRoku>;
    const outsets = getOuterShadowOutsets(shadows.map(s => ({ ...s, spread: s.spread ?? 0, inset: false })));
    expect(compiled.cardBackground.uri).toMatch(/^cachefs:\/hosanna-shapes\/.+\.9\.png$/);
    expect(compiled.cardBackground.translationOffset).toEqual([-outsets.left, -outsets.top]);
    expect(compiled.cardBackground.sizeOffset).toEqual([outsets.left + outsets.right, outsets.top + outsets.bottom]);
    expect(Object.keys(dispatchedArgs?.requests ?? {})).toEqual(['cardBackground']);

    expect(resolved).toBe(false);
    commandPromise?.resolve(undefined);
    expect(resolved).toBe(true);
  });

  it('stores maskUri for a mask: true style on Roku', () => {
    setRoku(true);
    let dispatchedArgs: { requests?: Record<string, { mask?: { uri: string } }> } | undefined;
    vi.spyOn(AsyncCommand.prototype, 'dispatch').mockImplementation(function (this: AsyncCommand, _command, args) {
      dispatchedArgs = args as typeof dispatchedArgs;
      this.promise = new HsPromise(undefined);
    });

    const appConfig = makeAppConfig({
      maskRounded: {
        cornerRadius: 24,
        width: 300,
        height: 150,
        mask: true,
      },
      cardBackground: {
        fillColor: '#F8FBFFE8',
        cornerRadius: 12,
        width: 400,
        height: 144,
      },
    });
    loadShapesForAppConfig(appConfig);

    const compiled = appConfig.branches[THEME_COMPILED_SHAPES_KEY] as Record<string, CompiledShapeRoku>;
    expect(compiled.maskRounded.maskUri).toMatch(/^cachefs:\/hosanna-shapes\/mask-v2-[a-z0-9]+-[a-z0-9]+\.png$/);
    expect(compiled.maskRounded.maskUri).toBe(dispatchedArgs?.requests?.maskRounded.mask?.uri);
    // A sized style without the flag gets no mask artifact.
    expect(compiled.cardBackground.maskUri).toBeUndefined();
    expect(dispatchedArgs?.requests?.cardBackground.mask).toBeUndefined();
  });

  it('preserves embedded and bundled shapes and dispatches only runtime entries on Roku', () => {
    setRoku(true);
    let dispatchedArgs: { requests?: Record<string, unknown> } | undefined;
    vi.spyOn(AsyncCommand.prototype, 'dispatch').mockImplementation(function (this: AsyncCommand, _command, args) {
      dispatchedArgs = args as typeof dispatchedArgs;
      this.promise = HsPromise.resolve<unknown>(undefined);
    });
    const supplied: Record<string, CompiledShapeRoku> = {
      embedded: { uri: 'pkg:/assets/generated/shapes/card.9.png', translationOffset: [0, 0], sizeOffset: [0, 0], rendererContractVersion: 1 },
      bundled: { uri: 'cachefs:/hosanna-assets/theme/shapes/card.9.png', translationOffset: [0, 0], sizeOffset: [0, 0], rendererContractVersion: 1 },
    };
    const appConfig = makeAppConfig({
      runtime: { delivery: 'runtime', fillColor: '#ffffff', cornerRadius: 8 },
      embedded: { delivery: 'embedded', fillColor: '#ffffff', cornerRadius: 8 },
      bundled: { delivery: 'bundled', fillColor: '#ffffff', cornerRadius: 8 },
    }, supplied);

    loadShapesForAppConfig(appConfig);

    const compiled = appConfig.branches[THEME_COMPILED_SHAPES_KEY] as Record<string, CompiledShapeRoku>;
    expect(compiled.embedded).toBe(supplied.embedded);
    expect(compiled.bundled).toBe(supplied.bundled);
    expect(compiled.runtime.uri).toMatch(/^cachefs:\/hosanna-shapes\//);
    expect(Object.keys(dispatchedArgs?.requests ?? {})).toEqual(['runtime']);
  });

  it('dispatches an empty compile task before resolving when every Roku shape is precompiled', () => {
    setRoku(true);
    let dispatchedCommand: string | undefined;
    let dispatchedArgs: { requests?: Record<string, unknown> } | undefined;
    let commandPromise: HsPromise<unknown> | undefined;
    vi.spyOn(AsyncCommand.prototype, 'dispatch').mockImplementation(function (this: AsyncCommand, command, args) {
      dispatchedCommand = command;
      dispatchedArgs = args as typeof dispatchedArgs;
      this.promise = new HsPromise(undefined);
      commandPromise = this.promise;
    });
    const supplied: Record<string, CompiledShapeRoku> = {
      bundled: {
        uri: 'cachefs:/hosanna-assets/theme/shapes/card.9.png',
        translationOffset: [0, 0],
        sizeOffset: [0, 0],
        rendererContractVersion: 1,
      },
    };
    const appConfig = makeAppConfig({
      bundled: { delivery: 'bundled', fillColor: '#ffffff', cornerRadius: 8 },
    }, supplied);
    let resolved = false;

    loadShapesForAppConfig(appConfig).then(() => {
      resolved = true;
    });

    expect(dispatchedCommand).toBe('ImageGenerator.CompileShapes');
    expect(dispatchedArgs?.requests).toEqual({});
    expect(resolved).toBe(false);
    commandPromise?.resolve(undefined);
    expect(resolved).toBe(true);
  });

  it('rejects a precompiled delivery with no compiled metadata on Roku', async () => {
    setRoku(true);
    const appConfig = makeAppConfig({ embedded: { delivery: 'embedded', cornerRadius: 8 } });
    await expect(loadShapesForAppConfig(appConfig)).rejects.toThrow('theme.compiledShapes.embedded.uri is missing');
  });

  it('rejects precompiled metadata without the current renderer contract on Roku', async () => {
    setRoku(true);
    const appConfig = makeAppConfig(
      { embedded: { delivery: 'embedded', cornerRadius: 8 } },
      { embedded: { uri: 'pkg:/assets/generated/shapes/card.9.png', translationOffset: [0, 0], sizeOffset: [0, 0] } },
    );
    await expect(loadShapesForAppConfig(appConfig)).rejects.toThrow('renderer contract undefined; expected 1');
  });

  it('errors and skips the mask artifact when mask: true has no reference size', () => {
    setRoku(true);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(AsyncCommand.prototype, 'dispatch').mockImplementation(function (this: AsyncCommand) {
      this.promise = new HsPromise(undefined);
    });

    const appConfig = makeAppConfig({
      badMask: {
        cornerRadius: 24,
        mask: true,
      },
    });
    loadShapesForAppConfig(appConfig);

    const compiled = appConfig.branches[THEME_COMPILED_SHAPES_KEY] as Record<string, CompiledShapeRoku>;
    expect(compiled.badMask.maskUri).toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('badMask'));
  });

  it('errors for an unsized mask: true style on non-Roku platforms too', async () => {
    vi.spyOn(AsyncCommand.prototype, 'dispatch').mockImplementation(function (this: AsyncCommand) {
      this.promise = HsPromise.resolve<unknown>(undefined);
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const appConfig = makeAppConfig({
      badMask: {
        cornerRadius: 24,
        mask: true,
      },
    });
    await loadShapesForAppConfig(appConfig);

    expect(error).toHaveBeenCalledWith(expect.stringContaining('badMask'));
  });

  it('continues if the Roku compile task never reports a terminal state', async () => {
    vi.useFakeTimers();
    setRoku(true);
    vi.spyOn(AsyncCommand.prototype, 'dispatch').mockImplementation(function (this: AsyncCommand) {
      this.promise = new HsPromise(undefined);
    });

    const appConfig = makeAppConfig({ chip: { fillColor: '#FFFFFF', cornerRadius: 8 } });
    let resolved = false;
    loadShapesForAppConfig(appConfig).then(() => {
      resolved = true;
    });

    await vi.advanceTimersByTimeAsync(19999);
    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(resolved).toBe(true);
    expect(appConfig.branches[THEME_COMPILED_SHAPES_KEY]).toBeDefined();
  });
});
