/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { resolveShapePatch } from '../lib/shapes/ShapePatchResolver';
import { AsyncCommandState, IAsyncCommand, IAsyncEvent } from './AsyncApi';
import { IAsyncManager } from './AbstractAsyncHandler';
import { ImageGeneratorCommands } from './ImageGeneratorCommands';
import { ImageGeneratorCompileShapesArgs, ImageGeneratorEnsureShapePatchesArgs, ImageGeneratorGenerateShapePatchArgs } from './image-generator-commands-api';

function createCommandHarness() {
  new IoCContainer([
    { key: 'hsFetch', value: {} },
    { key: 'developerUtils', value: { getFlag: () => undefined } },
  ]);
  const events: IAsyncEvent<unknown>[] = [];
  const asyncManager = {
    taskId: 'imageGenerator-0',
    taskNode: { id: 'imageGenerator-0' },
    completeCommandWithEvent(event: IAsyncEvent<unknown>) {
      events.push(event);
    },
    cancelCommand() {
      return undefined;
    },
  } as unknown as IAsyncManager;
  const commands = new ImageGeneratorCommands(asyncManager, {});
  return { commands, events };
}

function makeRequest() {
  return resolveShapePatch({
    width: 48,
    height: 32,
    kind: 'roundRect',
    fillColor: '#FFFFFF',
    cornerRadius: 8,
    strokeColor: '#0B55B6',
    strokeWidth: 2,
  }, { cacheDir: 'cachefs:/shape-test' });
}

function installRokuFileAndBitmapMocks(existingPaths: Set<string>) {
  const directories: string[] = [];
  const drawRect = vi.fn();
  const writeFile = vi.fn((path: string) => {
    existingPaths.add(path);
    return true;
  });
  const createObject = vi.fn((type: string) => {
    if (type === 'roFileSystem') {
      return {
        Exists: vi.fn((path: string) => existingPaths.has(path)),
        CreateDirectory: vi.fn((path: string) => {
          directories.push(path);
          return true;
        }),
      };
    }
    if (type === 'roBitmap') {
      return {
        SetAlphaEnable: vi.fn(),
        Clear: vi.fn(),
        DrawRect: drawRect,
        GetPng: vi.fn(() => ({ WriteFile: writeFile })),
      };
    }
    if (type === 'roTimespan') {
      return { TotalMilliseconds: vi.fn(() => Date.now()) };
    }
    return {};
  });
  (globalThis as any).CreateObject = createObject;
  (global as any).CreateObject = createObject;
  return { createObject, directories, drawRect, writeFile };
}

describe('ImageGeneratorCommands', () => {
  afterEach(() => {
    (globalThis as any).__ROKU__ = undefined;
    (global as any).__ROKU__ = undefined;
    (globalThis as any).CreateObject = undefined;
    (global as any).CreateObject = undefined;
  });

  it('generates and writes a missing nine-patch in the browser simulator', () => {
    (globalThis as any).__ROKU__ = false;
    (global as any).__ROKU__ = false;
    const { commands, events } = createCommandHarness();
    const request = makeRequest();
    const mocks = installRokuFileAndBitmapMocks(new Set());

    commands.ensureShapePatches({
      id: 'cmd-1',
      scope: 'ImageGenerator',
      handler: 'EnsureShapePatches',
      args: { requests: [request] },
    } as IAsyncCommand<ImageGeneratorEnsureShapePatchesArgs>);

    expect(events).toEqual([{
      id: 'cmd-1',
      data: {
        requests: [{
          uri: request.uri,
          cacheKey: request.cacheKey,
          cacheHit: false,
          generated: true,
          success: true,
        }],
      },
      state: AsyncCommandState.Completed,
    }]);
    expect(mocks.writeFile).toHaveBeenCalledWith(request.uri);
    expect(mocks.drawRect).toHaveBeenCalled();
  });

  it('reports a Roku cache hit when the patch already exists', () => {
    (globalThis as any).__ROKU__ = true;
    (global as any).__ROKU__ = true;
    const request = makeRequest();
    const existingPaths = new Set([request.uri]);
    const mocks = installRokuFileAndBitmapMocks(existingPaths);
    const { commands, events } = createCommandHarness();

    commands.ensureShapePatches({
      id: 'cmd-1',
      scope: 'ImageGenerator',
      handler: 'EnsureShapePatches',
      args: { requests: [request] },
    } as IAsyncCommand<ImageGeneratorEnsureShapePatchesArgs>);

    expect(events[0]).toEqual({
      id: 'cmd-1',
      data: {
        requests: [{
          uri: request.uri,
          cacheKey: request.cacheKey,
          cacheHit: true,
          generated: false,
          success: true,
        }],
      },
      state: AsyncCommandState.Completed,
    });
    expect(mocks.createObject).not.toHaveBeenCalledWith('roBitmap', expect.anything());
  });

  it('reports a failed browser write instead of a successful cache hit', () => {
    (globalThis as any).__ROKU__ = false;
    const request = makeRequest();
    const mocks = installRokuFileAndBitmapMocks(new Set());
    mocks.writeFile.mockImplementation(() => false);
    const { commands, events } = createCommandHarness();

    commands.generateShapePatch({
      id: 'cmd-1', scope: 'ImageGenerator', handler: 'GenerateShapePatch', args: { request },
    } as IAsyncCommand<ImageGeneratorGenerateShapePatchArgs>);

    expect(events[0].state).toBe(AsyncCommandState.Failed);
    expect(events[0].data).toMatchObject({ success: false, cacheHit: false });
  });

  it('generates and writes a Roku nine-patch when the patch is missing', () => {
    (globalThis as any).__ROKU__ = true;
    (global as any).__ROKU__ = true;
    const request = makeRequest();
    const existingPaths = new Set<string>();
    const mocks = installRokuFileAndBitmapMocks(existingPaths);
    const { commands, events } = createCommandHarness();

    commands.generateShapePatch({
      id: 'cmd-1',
      scope: 'ImageGenerator',
      handler: 'GenerateShapePatch',
      args: { request },
    } as IAsyncCommand<ImageGeneratorGenerateShapePatchArgs>);

    expect(events[0]).toEqual({
      id: 'cmd-1',
      data: {
        uri: request.uri,
        cacheKey: request.cacheKey,
        cacheHit: false,
        generated: true,
        success: true,
      },
      state: AsyncCommandState.Completed,
    });
    expect(mocks.directories).toContain('cachefs:/shape-test');
    expect(mocks.drawRect).toHaveBeenCalled();
    expect(mocks.writeFile).toHaveBeenCalledWith(request.uri);
  });

  it('compiles a keyed map of shape patches on Roku', () => {
    (globalThis as any).__ROKU__ = true;
    (global as any).__ROKU__ = true;
    const request = makeRequest();
    const existingPaths = new Set<string>();
    const mocks = installRokuFileAndBitmapMocks(existingPaths);
    const { commands, events } = createCommandHarness();

    commands.compileShapes({
      id: 'cmd-1',
      scope: 'ImageGenerator',
      handler: 'CompileShapes',
      args: { requests: { primaryButton: request } },
    } as IAsyncCommand<ImageGeneratorCompileShapesArgs>);

    expect(events[0]).toEqual({
      id: 'cmd-1',
      data: {
        results: {
          primaryButton: {
            uri: request.uri,
            cacheKey: request.cacheKey,
            cacheHit: false,
            generated: true,
            success: true,
          },
        },
      },
      state: AsyncCommandState.Completed,
    });
    expect(mocks.writeFile).toHaveBeenCalledWith(request.uri);
  });

  it('packs generated Roku patch colors as RGBA', () => {
    (globalThis as any).__ROKU__ = true;
    (global as any).__ROKU__ = true;
    const request = resolveShapePatch({
      width: 8,
      height: 6,
      kind: 'roundRect',
      fillColor: '#11223344',
      cornerRadius: 0,
      strokeWidth: 0,
      shadows: [{
        x: 0,
        y: 0,
        blur: 0,
        spread: 0,
        color: '#55667788',
      }],
    }, { cacheDir: 'cachefs:/shape-test' });
    const existingPaths = new Set<string>();
    const mocks = installRokuFileAndBitmapMocks(existingPaths);
    const { commands } = createCommandHarness();

    commands.generateShapePatch({
      id: 'cmd-1',
      scope: 'ImageGenerator',
      handler: 'GenerateShapePatch',
      args: { request },
    } as IAsyncCommand<ImageGeneratorGenerateShapePatchArgs>);

    const colors = new Set(mocks.drawRect.mock.calls.map(call => call[4]));
    expect(colors).toContain(0x000000ff); // nine-patch marker: opaque black
    expect(colors).toContain(0x11223344);
    expect(colors).toContain(0x55667788);
  });

  it('rasterizes a large rounded patch as horizontal spans instead of per-pixel draw calls', () => {
    (globalThis as any).__ROKU__ = true;
    (global as any).__ROKU__ = true;
    const request = resolveShapePatch({
      width: 580,
      height: 230,
      kind: 'roundRect',
      fillColor: '#EAF3FAE8',
      cornerRadius: [54, 54, 96, 96],
      strokeColor: '#FFFFFFCC',
      strokeWidth: 4,
    }, { cacheDir: 'cachefs:/shape-test' });
    const mocks = installRokuFileAndBitmapMocks(new Set<string>());
    const { commands } = createCommandHarness();

    commands.generateShapePatch({
      id: 'cmd-spans',
      scope: 'ImageGenerator',
      handler: 'GenerateShapePatch',
      args: { request },
    } as IAsyncCommand<ImageGeneratorGenerateShapePatchArgs>);

    expect(mocks.drawRect.mock.calls.length).toBeLessThan(request.patchWidth * request.patchHeight / 10);
  });

  describe('CompileShapes mask artifacts', () => {
    /**
     * Builds a keyed CompileShapes request whose style opts in with
     * `mask: true` and a JSON reference size (so request.mask exists),
     * pre-seeding the nine-patch file as a cache hit so DrawRect activity
     * isolates the mask rasterizer.
     */
    function makeCompileRequest(cornerRadius: number | 'pill', width: number, height: number) {
      const request = resolveShapePatch({
        width,
        height,
        mask: true,
        kind: 'roundRect',
        fillColor: '#FFFFFFFF',
        cornerRadius,
        strokeWidth: 0,
      }, { cacheDir: 'cachefs:/mask-test' });
      return request;
    }

    function compile(commands: ImageGeneratorCommands, request: ReturnType<typeof resolveShapePatch>) {
      commands.compileShapes({
        id: 'cmd-1',
        scope: 'ImageGenerator',
        handler: 'CompileShapes',
        args: { requests: { style: request } },
      } as IAsyncCommand<ImageGeneratorCompileShapesArgs>);
    }

    it('writes both the nine-patch and mask in the browser simulator', () => {
      (globalThis as any).__ROKU__ = false;
      (global as any).__ROKU__ = false;
      const request = makeCompileRequest(8, 48, 32);
      const mocks = installRokuFileAndBitmapMocks(new Set());
      const { commands, events } = createCommandHarness();

      compile(commands, request);

      expect(events[0].state).toBe(AsyncCommandState.Completed);
      expect(mocks.writeFile).toHaveBeenCalledWith(request.uri);
      expect(mocks.writeFile).toHaveBeenCalledWith(request.mask!.uri);
    });

    it('writes the launch-time mask image alongside the nine-patch', () => {
      (globalThis as any).__ROKU__ = true;
      (global as any).__ROKU__ = true;
      const request = makeCompileRequest(8, 48, 32);
      const existingPaths = new Set<string>();
      const mocks = installRokuFileAndBitmapMocks(existingPaths);
      const { commands, events } = createCommandHarness();

      compile(commands, request);

      expect(events[0].state).toBe(AsyncCommandState.Completed);
      expect((events[0].data as any).results.style.success).toBe(true);
      expect(mocks.writeFile).toHaveBeenCalledWith(request.uri);
      expect(mocks.writeFile).toHaveBeenCalledWith(request.mask!.uri);
      expect(mocks.createObject).toHaveBeenCalledWith('roBitmap', {
        width: request.mask!.width,
        height: request.mask!.height,
        AlphaEnable: true,
      });
    });

    it('skips mask drawing on a cache hit (both artifacts already on disk)', () => {
      (globalThis as any).__ROKU__ = true;
      (global as any).__ROKU__ = true;
      const request = makeCompileRequest(8, 48, 32);
      const existingPaths = new Set<string>([request.uri, request.mask!.uri]);
      const mocks = installRokuFileAndBitmapMocks(existingPaths);
      const { commands, events } = createCommandHarness();

      compile(commands, request);

      expect(events[0].state).toBe(AsyncCommandState.Completed);
      expect((events[0].data as any).results.style.cacheHit).toBe(true);
      expect(mocks.drawRect).not.toHaveBeenCalled();
      expect(mocks.writeFile).not.toHaveBeenCalled();
    });

    it('rasterizes only white with varying alpha (paint never leaks into masks)', () => {
      (globalThis as any).__ROKU__ = true;
      (global as any).__ROKU__ = true;
      const request = makeCompileRequest(8, 48, 32);
      // Nine-patch pre-seeded: DrawRect calls below are the mask alone.
      const existingPaths = new Set<string>([request.uri]);
      const mocks = installRokuFileAndBitmapMocks(existingPaths);
      const { commands } = createCommandHarness();

      compile(commands, request);

      const solidRows = mocks.drawRect.mock.calls.filter(call => call[4] === 0xFFFFFFFF);
      expect(solidRows.length).toBeGreaterThan(0);
      expect(solidRows.length).toBeLessThanOrEqual(request.mask!.height);
      const edgePixels = mocks.drawRect.mock.calls.filter(call =>
        call[4] !== 0xFFFFFFFF && ((call[4] & 0xFFFFFF00) >>> 0) === 0xFFFFFF00);
      expect(edgePixels.length).toBeGreaterThan(0);
      for (const call of mocks.drawRect.mock.calls) {
        expect((call[4] & 0xFFFFFF00) >>> 0).toBe(0xFFFFFF00);
      }
    });

    it('matches analytic round-rect coverage within a 1px edge band (circle)', () => {
      (globalThis as any).__ROKU__ = true;
      (global as any).__ROKU__ = true;
      const size = 50;
      const request = makeCompileRequest('pill', size, size);
      const existingPaths = new Set<string>([request.uri]);
      const mocks = installRokuFileAndBitmapMocks(existingPaths);
      const { commands } = createCommandHarness();

      compile(commands, request);

      // Replay DrawRect calls into an alpha buffer.
      const alpha = new Uint8Array(size * size);
      for (const [x, y, w, h, color] of mocks.drawRect.mock.calls) {
        for (let yy = y; yy < y + h; yy++) {
          for (let xx = x; xx < x + w; xx++) {
            alpha[yy * size + xx] = color & 0xFF;
          }
        }
      }

      // Independent reference: distance from pixel center to circle center.
      const r = size / 2;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dist = Math.sqrt((x + 0.5 - r) ** 2 + (y + 0.5 - r) ** 2);
          const a = alpha[y * size + x];
          if (dist <= r - 1) {
            expect(a, `interior pixel (${x},${y})`).toBe(255);
          } else if (dist >= r + 1) {
            expect(a, `exterior pixel (${x},${y})`).toBe(0);
          }
          // pixels within the ±1px edge band may be antialiased (0..255)
        }
      }
    });

    it('covers the full rect for a square-cornered mask', () => {
      (globalThis as any).__ROKU__ = true;
      (global as any).__ROKU__ = true;
      const request = makeCompileRequest(0, 10, 4);
      const existingPaths = new Set<string>([request.uri]);
      const mocks = installRokuFileAndBitmapMocks(existingPaths);
      const { commands } = createCommandHarness();

      compile(commands, request);

      // Every row is one full-width solid span, no edge pixels.
      const calls = mocks.drawRect.mock.calls;
      expect(calls).toHaveLength(4);
      for (const call of calls) {
        expect(call[0]).toBe(0);
        expect(call[2]).toBe(10);
        expect(call[3]).toBe(1);
        expect(call[4]).toBe(0xFFFFFFFF);
      }
    });
  });
});
