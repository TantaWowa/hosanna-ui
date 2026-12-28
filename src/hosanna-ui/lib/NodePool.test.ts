/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, afterEach, beforeAll, vi } from 'vitest';
import { NodePool } from './NodePool';
import { addImageRetryObserver } from './image-retry-utils';
import { ISGNGroup, ISGNNode, ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IAppConfig, INodePoolPristineDefaults, IStyleDictionary } from '../views/lib/AppConfig';

/**
 * Canonical "no clipping" rect used by the `nodePoolPristineDefaults['*']`
 * section in the shipped app configs. Duplicated here as a test constant so
 * assertions exercise the same shape apps deploy; see
 * `hosanna-ui/assets/meta/app.config.json` for the production value and
 * `node-pool-pristine-schema.ts` for why `clippingRect` must be reset.
 */
const SG_NO_CLIP_RECT: [number, number, number, number] = [-1000000000, -1000000000, 2147483000, 2147483000];
const TEST_REQUIRED_PRISTINE_DEFAULTS: INodePoolPristineDefaults = {
  '*': { clippingRect: SG_NO_CLIP_RECT },
  Poster: { bitmapMargins: { left: 0, top: 0, right: 0, bottom: 0 } },
  Video: { audioSelectionPreferences: [], subtitleSelectionPreferences: [] },
};

/** Mimic SG bridge: `update` applies `_hid` so pooled nodes keep a stable id across get/release. */
function mockSgNodeUpdate(this: { _hid?: string }, state?: Record<string, unknown>) {
  if (state != null && typeof state._hid === 'string') {
    this._hid = state._hid;
  }
}

describe('NodePool', () => {
  let nodePool: NodePool;
  const subType = 'Group';

  beforeAll(() => {
    (AppUtils.instance as any).__hs_global = {
      __hs_container: {
      },
    };
    addWebGlobals();
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      return {
        tagName,
        style: {},
        appendChild: vi.fn(),
        createChild: vi.fn(),
        removeChild: vi.fn(),
        setAttribute: vi.fn(),
      };
    });

    vi.mock('../async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));

    global.CreateObject = vi.fn().mockImplementation((type: string, subtype: string) => {
      return {
        subtype: () => subtype,
        appendChild: vi.fn(),
        createChild: vi.fn(),
        removeChild: vi.fn(),
        setAttribute: vi.fn(),
        update: vi.fn(mockSgNodeUpdate),
        Keys: vi.fn().mockReturnValue([]),
      };
    });
  });

  beforeEach(() => {
    nodePool = new NodePool();
    const container = ((AppUtils.instance as any).__hs_global.__hs_container ??= {}) as Record<string, unknown>;
    container.appConfig = {
      get: vi.fn(<T,>(key: string): T => {
        if (key === 'nodePoolPristineDefaults') {
          return TEST_REQUIRED_PRISTINE_DEFAULTS as unknown as T;
        }
        return undefined as unknown as T;
      }) as IAppConfig['get'],
      isLoaded: vi.fn(() => true) as IAppConfig['isLoaded'],
    } as Partial<IAppConfig>;
    nodePool['holder'].createChild = vi.fn().mockImplementation((type: string) => {
      return {
        subtype: () => type,
        appendChild: vi.fn(),
        createChild: vi.fn(),
        removeChild: vi.fn(),
        setAttribute: vi.fn(),
        update: vi.fn(mockSgNodeUpdate),
        Keys: vi.fn().mockReturnValue([]),
      };
    });
  });

  describe('retained Poster bindings', () => {
    function slide(status = 'loading', initial = 'https://example.org/slide.jpg') {
      const poster = nodePool.get<ISGNPoster>('Poster');
      const writes: string[] = [];
      let uri = initial;
      poster.loadStatus = status;
      poster.getParent = vi.fn();
      Object.defineProperty(poster, 'uri', {
        configurable: true,
        get: () => uri,
        set: (value: string) => { writes.push(value); uri = value; },
      });
      return { poster, writes };
    }

    it('restores only the pending remote slide once per system cycle', () => {
      const ready = slide('ready');
      const next = slide();
      next.poster.opacity = 0;
      const local = slide('loading', 'pkg:/logo.jpg');
      const failed = slide('failed');
      nodePool.suspendLoadingPosters();
      nodePool.suspendLoadingPosters();
      expect(next.writes).toEqual(['']);
      nodePool.resumeLoadingPosters();
      nodePool.resumeLoadingPosters();
      expect(next.writes).toEqual(['', 'https://example.org/slide.jpg']);
      expect(next.poster.opacity).toBe(0);
      for (const item of [ready, local, failed]) expect(item.writes).toEqual([]);
    });

    it('refreshes the loading bitmap before restarting the request', () => {
      const { poster, writes } = slide();
      Object.defineProperty(poster, 'loadingBitmapUri', {
        get: () => 'pkg:/loading.png',
        set: (value: string) => writes.push('loading:' + value),
      });
      nodePool.suspendLoadingPosters();
      nodePool.resumeLoadingPosters();
      expect(writes).toEqual(['', 'loading:', 'loading:pkg:/loading.png', 'https://example.org/slide.jpg']);
    });

    it('refreshes both bitmaps for a pending request that can still fail', () => {
      const { poster, writes } = slide();
      for (const key of ['loadingBitmapUri', 'failedBitmapUri']) {
        Object.defineProperty(poster, key, {
          get: () => 'pkg:/' + key,
          set: (value: string) => writes.push(value),
        });
      }
      nodePool.suspendLoadingPosters();
      nodePool.resumeLoadingPosters();
      expect(writes).toEqual(['', '', 'pkg:/loadingBitmapUri', '', 'pkg:/failedBitmapUri', 'https://example.org/slide.jpg']);
    });

    it('restores failed placeholders only on retained pool bindings', () => {
      const retained = slide('failed');
      const rebound = slide('failed');
      const recycled = slide('failed');
      for (const { poster, writes } of [retained, rebound, recycled]) {
        Object.defineProperty(poster, 'failedBitmapUri', {
          get: () => 'pkg:/missing.png',
          set: (value: string) => writes.push('failed:' + value),
        });
      }
      nodePool.suspendLoadingPosters();
      nodePool.bindPosterUri(rebound.poster, rebound.poster.uri!);
      nodePool.release(recycled.poster);
      expect(nodePool.get<ISGNPoster>('Poster')).toBe(recycled.poster);
      recycled.writes.length = 0;
      nodePool.resumeLoadingPosters();
      expect(retained.writes).toEqual(['failed:', 'failed:pkg:/missing.png']);
      expect(rebound.writes).toEqual(['https://example.org/slide.jpg']);
      expect(recycled.writes).toEqual([]);
    });

    it('honors a synchronous empty rebind from the suspend URI observer', () => {
      const { poster, writes } = slide();
      const original = Object.getOwnPropertyDescriptor(poster, 'uri')!;
      Object.defineProperty(poster, 'uri', {
        ...original,
        set(value: string) {
          original.set!.call(poster, value);
          if (writes.length === 1 && value === '') nodePool.bindPosterUri(poster, '');
        },
      });
      nodePool.suspendLoadingPosters();
      nodePool.resumeLoadingPosters();
      expect(poster.uri).toBe('');
      expect(writes).toEqual(['', '']);
    });

    it('forgets an interrupted binding even when a new item also has an empty URI', () => {
      const next = slide();
      const other = slide();
      nodePool.suspendLoadingPosters();
      nodePool.bindPosterUri(next.poster, '');
      other.poster.uri = 'https://example.org/new.jpg';
      nodePool.resumeLoadingPosters();
      expect(next.poster.uri).toBe('');
      expect(other.poster.uri).toBe('https://example.org/new.jpg');
    });

    it('discards a pending URI when a pooled node changes owners', () => {
      const next = slide();
      nodePool.suspendLoadingPosters();
      nodePool.release(next.poster);
      const reused = nodePool.get<ISGNPoster>('Poster');
      expect(reused).toBe(next.poster);
      nodePool.resumeLoadingPosters();
      expect(reused.uri).toBe('');
    });
  });

  describe('get', () => {
    it('should get a new node when pool is empty', () => {
      const node = nodePool.get('Group');
      expect(node).toBeDefined();
      expect(node.subtype()).toBe(subType);
    });

    it('should get a node from the pool if available', () => {
      const node = nodePool['holder'].createChild(subType);
      node.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(node);
      const acquiredNode = nodePool.get('Group');
      expect(acquiredNode).toBe(node);
    });
  });

  describe('release', () => {
    it('should release a node back to the pool', () => {
      const node = CreateObject<ISGNNode>('roSGNode', subType);
      node.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(node);
      const acquiredNode = nodePool.get('Group');
      expect(acquiredNode).toBe(node);
    });

    it('should create a new pool entry if Group does not exist', () => {
      const node = CreateObject<ISGNNode>('roSGNode', subType);
      node.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(node);
      expect(nodePool['pool'][node.subtype()]).toContain(node);
    });

    it('can release a node without removing it from its parent', () => {
      const parent = {
        id: 'game-layer',
        removeChild: vi.fn(),
      };
      const node = nodePool.get('Group') as ISGNNode;
      node.getParent = vi.fn().mockReturnValue(parent);

      nodePool.release(node, false);

      expect(parent.removeChild).not.toHaveBeenCalled();
      expect(nodePool['holder'].appendChild).not.toHaveBeenCalledWith(node);
      expect(nodePool['pool'][node.subtype()]).toContain(node);
      expect(nodePool.get('Group')).toBe(node);
    });

    it('cleans up only retained nodes for the requested parent', () => {
      const parent = {
        id: 'game-layer',
        removeChild: vi.fn(),
      };
      const otherParent = {
        id: 'other-layer',
        removeChild: vi.fn(),
      };
      const node = nodePool.get('Group') as ISGNNode;
      node.getParent = vi.fn().mockReturnValue(parent);
      const otherNode = nodePool.get('Group') as ISGNNode;
      otherNode.getParent = vi.fn().mockReturnValue(otherParent);

      nodePool.release(node, false);
      nodePool.release(otherNode, false);
      nodePool.cleanupRetainedNodesForParent(parent as unknown as ISGNNode);

      expect(parent.removeChild).toHaveBeenCalledWith(node);
      expect(otherParent.removeChild).not.toHaveBeenCalled();
      expect(nodePool['holder'].appendChild).toHaveBeenCalledWith(node);
      expect(nodePool['holder'].appendChild).not.toHaveBeenCalledWith(otherNode);
    });
  });

  describe('in-use tracking and debug snapshots', () => {
    it('registers inUseByType on get and removes on release', () => {
      const node = nodePool.get('Group') as ISGNNode;
      const map = nodePool['inUseByType'] as Record<string, Record<string, ISGNNode>>;
      expect(Object.keys(map['Group'] ?? {}).length).toBe(1);
      node.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(node);
      expect(map['Group'] == null || Object.keys(map['Group']).length).toBe(0);
    });

    it('uses distinct pool keys when two checked-out nodes share the same SG id', () => {
      const a = nodePool.get('Group') as ISGNNode & { id?: string };
      const b = nodePool.get('Group') as ISGNNode & { id?: string };
      a.id = 'duplicate-id';
      b.id = 'duplicate-id';
      const map = nodePool['inUseByType']['Group'] as Record<string, ISGNNode>;
      expect(Object.keys(map).length).toBe(2);
      a.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      b.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(a);
      nodePool.release(b);
    });

    it('getInUseSnapshotForDebug lists checked-out nodes keyed by subtype', () => {
      const n = nodePool.get<ISGNGroup & { _hid?: string }>('Group');
      n.id = 'node-a';
      n.visible = false;
      n.translation = [5, 9];
      n._hid = 'sg-debug-hid-1';
      n.getParent = vi.fn().mockReturnValue({ id: '__hosannaNodePool' });
      const snap = nodePool.getInUseSnapshotForDebug();
      expect(snap['Group']?.length).toBe(1);
      expect(snap['Group']?.[0].id).toBe('node-a');
      expect(snap['Group']?.[0]._hid).toBe('sg-debug-hid-1');
      expect(snap['Group']?.[0].parentIsHolder).toBe(true);
      expect(snap['Group']?.[0].visible).toBe(false);
      expect(snap['Group']?.[0].translation).toBe(n.translation);
      n.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(n);
    });

    it('getDanglingRowsForDebug includes orphan nodes with no parent', () => {
      const n = nodePool.get('Group') as ISGNNode;
      n.getParent = vi.fn().mockReturnValue(undefined);
      const dangling = nodePool.getDanglingRowsForDebug();
      expect(dangling.some((d) => d.isDangling && d.danglingReason?.includes('No SG parent'))).toBe(true);
      n.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(n);
    });
  });

  /**
   * Covers the consolidated reset path: `NodePool.capturePristineDefaults`
   * merges `nodePoolPristineDefaults['*']` and `nodePoolPristineDefaults[<subtype>]`
   * from app config and writes any configured values into the pristine
   * snapshot when a field is exposed by the subtype AND comes back as an
   * object-valued (non-array) AA handle on Roku (the shape that can't
   * round-trip natively). The snapshot is replayed via `node.update(...)`
   * on every `get()` so the next owner of a pooled node starts clean.
   *
   * `node.Keys()` scoping guarantees cross-subtype pollution is impossible:
   * a stray field in a subtype bucket in config can't leak into other
   * subtypes because the loop only writes fields the subtype actually
   * exposes.
   *
   * Roku emulation parity: object-valued fields follow the same configured
   * pristine-default path on every target so pooled behavior is deterministic.
   */
  describe('get -> applies nodePoolPristineDefaults sentinels via pristine snapshot', () => {
    const originalRoku = (globalThis as any).__ROKU__;
    const BITMAP_MARGINS_ZERO = { left: 0, top: 0, right: 0, bottom: 0 };
    const POSTER_SUBTYPE = 'Poster';
    const VIDEO_SUBTYPE = 'Video';
    const REQUIRED_PRISTINE_DEFAULTS: INodePoolPristineDefaults = {
      '*': { clippingRect: SG_NO_CLIP_RECT },
      Poster: { bitmapMargins: BITMAP_MARGINS_ZERO },
      Video: {
        audioSelectionPreferences: [],
        subtitleSelectionPreferences: [],
      },
    };

    function ensureContainer(): Record<string, unknown> {
      const instance = AppUtils.instance as any;
      if (!instance.__hs_global) {
        instance.__hs_global = { __hs_container: {} };
      }
      if (!instance.__hs_global.__hs_container) {
        instance.__hs_global.__hs_container = {};
      }
      return instance.__hs_global.__hs_container as Record<string, unknown>;
    }

    function mergeNodePoolDefaults(
      section: Record<string, IStyleDictionary> | undefined
    ): INodePoolPristineDefaults | undefined {
      if (section === undefined) {
        return undefined;
      }
      const merged: INodePoolPristineDefaults = {
        '*': { ...(REQUIRED_PRISTINE_DEFAULTS['*'] ?? {}) },
        Poster: { ...(REQUIRED_PRISTINE_DEFAULTS['Poster'] ?? {}) },
        Video: { ...(REQUIRED_PRISTINE_DEFAULTS['Video'] ?? {}) },
      };
      for (const bucket in section) {
        const src = section[bucket];
        if (src === undefined || src === null) {
          continue;
        }
        if (merged[bucket] === undefined) {
          merged[bucket] = {};
        }
        for (const key in src) {
          (merged[bucket] as IStyleDictionary)[key] = src[key];
        }
      }
      return merged;
    }

    function installMockAppConfig(
      section: Record<string, IStyleDictionary> | undefined,
      options?: { raw?: boolean; loaded?: boolean }
    ): void {
      const effectiveSection = options?.raw ? section : mergeNodePoolDefaults(section);
      const appConfig: Partial<IAppConfig> = {
        get: vi.fn(<T,>(key: string): T => {
          if (key === 'nodePoolPristineDefaults') {
            return effectiveSection as unknown as T;
          }
          return undefined as unknown as T;
        }) as IAppConfig['get'],
        isLoaded: vi.fn(() => options?.loaded ?? true) as IAppConfig['isLoaded'],
      };
      const container = ensureContainer();
      container.appConfig = appConfig;
    }

    function clearMockAppConfig(): void {
      const instance = AppUtils.instance as any;
      const container = instance.__hs_global?.__hs_container as Record<string, unknown> | undefined;
      if (container) {
        delete container.appConfig;
      }
    }

    beforeEach(() => {
      (globalThis as any).__ROKU__ = true;
      (global as any).__ROKU__ = true;
    });

    afterEach(() => {
      (globalThis as any).__ROKU__ = originalRoku;
      (global as any).__ROKU__ = originalRoku;
      clearMockAppConfig();
    });

    /**
     * Returns a fresh mock SG node where each `exposedKey` reads as an
     * object-valued (non-array) AA handle. That matches the shape
     * `capturePristineDefaults` treats as "can't round-trip" and therefore
     * substitutes from the configured pristine defaults.
     */
    function makeFreshNodeMock(exposedKeys: string[], subtype: string = subType): ISGNNode {
      const node: Record<string, unknown> & { update: ReturnType<typeof vi.fn> } = {
        subtype: () => subtype,
        appendChild: vi.fn(),
        createChild: vi.fn(),
        removeChild: vi.fn(),
        setAttribute: vi.fn(),
        update: vi.fn(mockSgNodeUpdate),
        Keys: vi.fn().mockReturnValue(exposedKeys),
      };
      for (const key of exposedKeys) {
        node[key] = { _pristineRokuAA: true };
      }
      return node as unknown as ISGNNode;
    }

    function installHolderCreateChild(factory: (subtype: string) => ISGNNode) {
      nodePool['holder'].createChild = vi.fn().mockImplementation(factory);
    }

    function getSnapshot(subtype: string): Record<string, unknown> {
      return (nodePool as unknown as { pristineDefaults: Record<string, Record<string, unknown>> })
        .pristineDefaults[subtype];
    }

    it('Roku Video checkout resets preferences with associative arrays and leaves native track outputs untouched', () => {
      const fields = ['audioSelectionPreferences', 'subtitleSelectionPreferences', 'availableSubtitleTracks', 'tracks', 'availableAudioTracks'];
      const node = makeFreshNodeMock(fields, VIDEO_SUBTYPE);
      const output = [{ TrackName: 'eng' }];
      for (const key of fields.slice(2)) (node as any)[key] = output;
      installHolderCreateChild(() => node);
      nodePool.get(VIDEO_SUBTYPE);
      node.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(node);
      expect(nodePool.get(VIDEO_SUBTYPE)).toBe(node);
      const snapshot = getSnapshot(VIDEO_SUBTYPE);
      for (const key of fields.slice(0, 2)) {
        expect(snapshot[key]).toEqual({ values: [], overrideSystem: false });
      }
      for (const key of fields.slice(2)) expect(snapshot).not.toHaveProperty(key);
    });

    it.each(['Off', 'On', 'OnReplay', 'OnMute'])('preserves device caption mode %s on first creation and subsequent Video reuse', (initialMode) => {
      let deviceMode = initialMode;
      const captionWrites = vi.fn();
      const node = makeFreshNodeMock(['globalCaptionMode', 'control'], VIDEO_SUBTYPE);
      (node as any).control = 'stop';
      Object.defineProperty(node, 'globalCaptionMode', {
        get: () => deviceMode,
        set: (mode: string) => { captionWrites(mode); deviceMode = mode; },
      });
      node.update = vi.fn(function (state?: Record<string, unknown>) {
        Object.assign(node, state);
      });
      node.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      installHolderCreateChild(() => node);

      expect(nodePool.get(VIDEO_SUBTYPE)).toBe(node);
      expect(deviceMode).toBe(initialMode);
      expect(getSnapshot(VIDEO_SUBTYPE)).not.toHaveProperty('globalCaptionMode');
      installMockAppConfig({ Video: { globalCaptionMode: 'On' } });
      nodePool.hydratePristineDefaultsFromLoadedConfig();

      for (const selectedMode of ['Off', 'On', 'OnReplay', 'OnMute']) {
        nodePool.release(node);
        deviceMode = selectedMode;
        (node as any).control = 'play';
        expect(nodePool.get(VIDEO_SUBTYPE)).toBe(node);
        expect(deviceMode).toBe(selectedMode);
        expect((node as any).control).toBe('stop');
      }
      expect(captionWrites).not.toHaveBeenCalled();
    });

    it('Roku Video bootstrap and config hydration both retain correctly typed preference resets', () => {
      clearMockAppConfig();
      installHolderCreateChild(() => makeFreshNodeMock(['audioSelectionPreferences', 'subtitleSelectionPreferences'], VIDEO_SUBTYPE));
      nodePool.get(VIDEO_SUBTYPE);
      expect(getSnapshot(VIDEO_SUBTYPE).subtitleSelectionPreferences).toEqual({ values: [], overrideSystem: false });
      installMockAppConfig({ Video: { audioSelectionPreferences: [], subtitleSelectionPreferences: [] } });
      nodePool.hydratePristineDefaultsFromLoadedConfig();
      expect(getSnapshot(VIDEO_SUBTYPE).audioSelectionPreferences).toEqual({ values: [], overrideSystem: false });
    });

    it('Roku Video reset preserves explicit associative-array preference configuration', () => {
      const preference = { values: [{ language: ['en'] }], overrideSystem: true };
      installMockAppConfig({ Video: { subtitleSelectionPreferences: preference } });
      installHolderCreateChild(() => makeFreshNodeMock(['subtitleSelectionPreferences'], VIDEO_SUBTYPE));
      nodePool.get(VIDEO_SUBTYPE);
      expect(getSnapshot(VIDEO_SUBTYPE).subtitleSelectionPreferences).toBe(preference);
    });

    it('applies wildcard defaults to every subtype that exposes the field', () => {
      installMockAppConfig({ '*': { clippingRect: SG_NO_CLIP_RECT } });
      installHolderCreateChild((subtype) => makeFreshNodeMock(['clippingRect'], subtype));

      nodePool.get(POSTER_SUBTYPE);
      nodePool.get(VIDEO_SUBTYPE);

      expect(getSnapshot(POSTER_SUBTYPE).clippingRect).toBe(SG_NO_CLIP_RECT);
      expect(getSnapshot(VIDEO_SUBTYPE).clippingRect).toBe(SG_NO_CLIP_RECT);
    });

    it('subtype bucket overrides the wildcard for the same field', () => {
      const customRect: [number, number, number, number] = [-1, -1, 2, 2];
      installMockAppConfig({ [POSTER_SUBTYPE]: { clippingRect: customRect } });
      installHolderCreateChild((subtype) => makeFreshNodeMock(['clippingRect'], subtype));

      nodePool.get(POSTER_SUBTYPE);
      nodePool.get(VIDEO_SUBTYPE);

      expect(getSnapshot(POSTER_SUBTYPE).clippingRect).toBe(customRect);
      expect(getSnapshot(VIDEO_SUBTYPE).clippingRect).toBe(SG_NO_CLIP_RECT);
    });

    it('subtype bucket augments the wildcard with subtype-only fields', () => {
      installMockAppConfig({ [POSTER_SUBTYPE]: { bitmapMargins: BITMAP_MARGINS_ZERO } });
      installHolderCreateChild((subtype) => {
        if (subtype === POSTER_SUBTYPE) {
          return makeFreshNodeMock(['clippingRect', 'bitmapMargins'], subtype);
        }
        return makeFreshNodeMock(['clippingRect'], subtype);
      });

      nodePool.get(POSTER_SUBTYPE);
      nodePool.get(VIDEO_SUBTYPE);

      const poster = getSnapshot(POSTER_SUBTYPE);
      const video = getSnapshot(VIDEO_SUBTYPE);
      expect(poster.clippingRect).toBe(SG_NO_CLIP_RECT);
      expect(poster.bitmapMargins).toBe(BITMAP_MARGINS_ZERO);
      expect(video.clippingRect).toBe(SG_NO_CLIP_RECT);
      expect('bitmapMargins' in video).toBe(false);
    });

    it('scoping safety: subtype-only fields never leak onto unrelated subtypes', () => {
      installMockAppConfig({ [POSTER_SUBTYPE]: { bitmapMargins: BITMAP_MARGINS_ZERO } });
      installHolderCreateChild((subtype) => makeFreshNodeMock(['clippingRect'], subtype));

      nodePool.get(VIDEO_SUBTYPE);

      expect('bitmapMargins' in getSnapshot(VIDEO_SUBTYPE)).toBe(false);
    });

    it('does not add a configured entry to the snapshot when the subtype does not expose the field', () => {
      installMockAppConfig({
        [VIDEO_SUBTYPE]: {
          audioSelectionPreferences: [],
          subtitleSelectionPreferences: [],
        },
      });
      installHolderCreateChild((subtype) => makeFreshNodeMock(['clippingRect'], subtype));

      nodePool.get(VIDEO_SUBTYPE);

      const snapshot = getSnapshot(VIDEO_SUBTYPE);
      expect(snapshot.clippingRect).toBe(SG_NO_CLIP_RECT);
      expect('audioSelectionPreferences' in snapshot).toBe(false);
      expect('subtitleSelectionPreferences' in snapshot).toBe(false);
    });

    it('passes the merged pristine snapshot to node.update on every get()', () => {
      installMockAppConfig({ '*': { clippingRect: SG_NO_CLIP_RECT } });
      const first = makeFreshNodeMock(['clippingRect']);
      const second = makeFreshNodeMock(['clippingRect']);
      const factory = vi.fn()
        .mockImplementationOnce(() => first)
        .mockImplementationOnce(() => second);
      nodePool['holder'].createChild = factory as unknown as typeof nodePool['holder']['createChild'];

      nodePool.get(subType);
      nodePool.get(subType);

      // get() calls `node.update(pristineDefaults)` once per checkout;
      // `registerInUse` -> `ensureSGNodeHid` may trigger a follow-up
      // `_hid`-assignment update. Only the first call carries the
      // full merged snapshot that includes the configured sentinel.
      const updateMock = second.update as unknown as ReturnType<typeof vi.fn>;
      expect(updateMock.mock.calls.length).toBeGreaterThanOrEqual(1);
      const snapshotArg = updateMock.mock.calls[0][0] as Record<string, unknown>;
      expect(snapshotArg.clippingRect).toBe(SG_NO_CLIP_RECT);
    });

    it('release() no longer writes configured fields directly', () => {
      installMockAppConfig({ '*': { clippingRect: SG_NO_CLIP_RECT } });
      installHolderCreateChild(() => makeFreshNodeMock(['clippingRect']));
      const node = nodePool.get(subType) as ISGNNode;
      const target = node as unknown as Record<string, unknown>;

      const ownerValue = { x: 0, y: 0, width: 100, height: 100 };
      target.clippingRect = ownerValue;
      node.getParent = vi.fn().mockReturnValue(nodePool['holder']);

      nodePool.release(node);

      // release path is intentionally dumb: the pristine value is re-applied
      // when this node is next handed out via get() -> node.update(snapshot).
      expect(target.clippingRect).toBe(ownerValue);
    });

    it('missing AppConfig section before load: uses fallback defaults', () => {
      // No appConfig wired yet (bootstrap path): NodePool should use
      // built-in required fallbacks and not throw.
      clearMockAppConfig();
      installHolderCreateChild(() => makeFreshNodeMock(['clippingRect']));

      expect(() => nodePool.get(subType)).not.toThrow();
      const snapshot = getSnapshot(subType);
      expect(snapshot.clippingRect).toEqual(SG_NO_CLIP_RECT);
    });

    it('ignores config defaults before load, then applies them once loaded', () => {
      const loadedRect: [number, number, number, number] = [-5, -5, 10, 10];
      installMockAppConfig({ '*': { clippingRect: loadedRect } }, { loaded: false });
      installHolderCreateChild((subtype) => makeFreshNodeMock(['clippingRect'], subtype));

      const bootstrapNode = nodePool.get(POSTER_SUBTYPE) as ISGNNode;
      // Before app config is loaded, fallback-only behavior should apply.
      expect(getSnapshot(POSTER_SUBTYPE).clippingRect).toEqual(SG_NO_CLIP_RECT);
      bootstrapNode.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(bootstrapNode);

      installMockAppConfig({ '*': { clippingRect: loadedRect } }, { loaded: true });
      nodePool.hydratePristineDefaultsFromLoadedConfig();
      nodePool.get(POSTER_SUBTYPE);
      expect(getSnapshot(POSTER_SUBTYPE).clippingRect).toBe(loadedRect);
    });

    it('bootstrap snapshot gets loaded overrides once config becomes available', () => {
      const loadedRect: [number, number, number, number] = [-3, -3, 6, 6];
      const laterRect: [number, number, number, number] = [-7, -7, 14, 14];

      installMockAppConfig(undefined, { raw: true, loaded: false });
      installHolderCreateChild((subtype) => makeFreshNodeMock(['clippingRect'], subtype));

      const bootstrapNode = nodePool.get(POSTER_SUBTYPE) as ISGNNode;
      expect(getSnapshot(POSTER_SUBTYPE).clippingRect).toEqual(SG_NO_CLIP_RECT);
      bootstrapNode.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(bootstrapNode);

      installMockAppConfig({ '*': { clippingRect: loadedRect } }, { loaded: true });
      nodePool.hydratePristineDefaultsFromLoadedConfig();
      const hydratedNode = nodePool.get(POSTER_SUBTYPE) as ISGNNode;
      expect(getSnapshot(POSTER_SUBTYPE).clippingRect).toBe(loadedRect);
      hydratedNode.getParent = vi.fn().mockReturnValue(nodePool['holder']);
      nodePool.release(hydratedNode);

      // BaseApp calls hydrate once at config-load boundary, then the snapshot remains cached.
      installMockAppConfig({ '*': { clippingRect: laterRect } }, { loaded: true });
      nodePool.get(POSTER_SUBTYPE);
      expect(getSnapshot(POSTER_SUBTYPE).clippingRect).toBe(loadedRect);
    });

    it('missing known required field: throws immediately', () => {
      installMockAppConfig({
        '*': { clippingRect: SG_NO_CLIP_RECT },
        Poster: { bitmapMargins: BITMAP_MARGINS_ZERO },
        Video: { audioSelectionPreferences: [] },
      }, { raw: true });
      installHolderCreateChild((subtype) => makeFreshNodeMock(['clippingRect'], subtype));

      expect(() => nodePool.get(subType)).toThrow(
        /nodePoolPristineDefaults\.Video\.subtitleSelectionPreferences/
      );
    });

    it('web: configured nodePoolPristineDefaults are NOT injected (web SG round-trips fresh values verbatim)', () => {
      // The configured `nodePoolPristineDefaults` section exists solely to
      // work around Roku's native SG field round-trip quirks. On web/mobile
      // the virtual SG round-trips fresh values cleanly, so injecting a
      // Roku-shaped sentinel like `[-1e9, -1e9, 2147483000, 2147483000]`
      // into e.g. CSS `clip` would corrupt rendering. Capture must keep
      // the pre-PR behavior on web: skip object-valued (non-array) fields
      // and never consult the configured defaults.
      (globalThis as any).__ROKU__ = false;
      (global as any).__ROKU__ = false;

      installMockAppConfig({ '*': { clippingRect: SG_NO_CLIP_RECT } });
      installHolderCreateChild(() => makeFreshNodeMock(['clippingRect']));
      nodePool.get(subType);

      const snapshot = getSnapshot(subType);
      expect('clippingRect' in snapshot).toBe(false);
    });

    it('web: hydratePristineDefaultsFromLoadedConfig is a no-op', () => {
      (globalThis as any).__ROKU__ = false;
      (global as any).__ROKU__ = false;

      installMockAppConfig({ '*': { clippingRect: SG_NO_CLIP_RECT } });
      // Pre-seed a snapshot that contains an array-valued `clippingRect`
      // captured from the (web) fresh node, then verify hydrate leaves it alone.
      const freshRect: [number, number, number, number] = [0, 0, 0, 0];
      (nodePool as unknown as { pristineDefaults: Record<string, Record<string, unknown>> })
        .pristineDefaults[subType] = { clippingRect: freshRect };

      nodePool.hydratePristineDefaultsFromLoadedConfig();

      expect(getSnapshot(subType).clippingRect).toBe(freshRect);
    });
  });

  describe('Poster retry cleanup on release', () => {
    it('clears image retry tracking state when releasing a Poster back to NodePool', async () => {
      vi.useFakeTimers();
      try {
        const poster = nodePool.get<any>('Poster');
        poster.uri = 'https://cdn.example/tile.jpg';
        poster.loadStatus = 'none';
        poster.getParent = vi.fn(() => undefined);
        let handler: ((e: { getData: () => string }) => void) | undefined;
        poster.observeFieldScoped = vi.fn((_field: string, cb: (e: { getData: () => string }) => void) => {
          handler = cb;
          return true;
        });
        poster.unobserveFieldScoped = vi.fn();

        addImageRetryObserver(poster, 1, 100);
        expect(poster.observeFieldScoped).toHaveBeenCalledTimes(1);

        nodePool.release(poster);
        expect(poster.unobserveFieldScoped).toHaveBeenCalledWith('loadStatus');

        // If the retry map entry was cleared on release, re-adding retry re-attaches the observer.
        addImageRetryObserver(poster, 1, 100);
        expect(poster.observeFieldScoped).toHaveBeenCalledTimes(2);
        expect(handler).toBeDefined();
        nodePool.release(poster);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
