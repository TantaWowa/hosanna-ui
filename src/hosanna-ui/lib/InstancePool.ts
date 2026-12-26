import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '../async/AsyncApi';
import { IInstancePool, IInstancePoolBounds, IInstancePoolCounts, IReusable } from '../hosanna-api';
import {
  IPoolInstanceDebugInfo,
  VIEW_PHASE_MOUNTED,
  VIEW_PHASE_UNMOUNTED,
} from './instance-pool-debug-types';

const POOL_KEY_FIELD = '__poolKey' as const;
export const DEFAULT_INSTANCE_POOL_MAX_IDLE_PER_CLASS = 128;
export const DEFAULT_INSTANCE_POOL_MAX_TOTAL_IDLE = 512;

function normalizeNonNegativeBound(value: number | undefined, fallback: number): number {
  if (value === undefined || typeof value !== 'number' || value !== value) {
    return fallback;
  }
  const floored = Math.floor(value);
  return floored < 0 ? 0 : floored;
}

type ReusableWithPoolKey = IReusable & { [POOL_KEY_FIELD]?: string };

type PoolInstance = IReusable & {
  pendingState?: unknown;
  parent?: { _hid?: unknown; id?: unknown; __viewClassName?: unknown };
  viewOwner?: unknown;
  renderer?: unknown;
  viewPhase?: unknown;
  id?: unknown;
  __isViewStruct?: unknown;
};

function isNativeSceneNode(value: unknown): value is ISGNNode {
  const kind: string = typeof value;
  return kind === 'node';
}

function hasParentGetter(renderer: unknown): renderer is { getParent(): unknown } {
  if (isNativeSceneNode(renderer)) return true;
  if (Array.isArray(renderer)) return false;
  return renderer != null && typeof renderer === 'object' &&
    'getParent' in renderer && typeof renderer.getParent === 'function';
}

function getRendererParent(renderer: unknown): { id?: unknown } | undefined {
  if (!hasParentGetter(renderer)) return undefined;
  const parent = renderer.getParent();
  if (isNativeSceneNode(parent)) return parent;
  if (Array.isArray(parent)) return undefined;
  if (parent && typeof parent === 'object' && 'id' in parent) return parent;
  return undefined;
}

/**
 * InstancePool manages reusable object instances for performance and memory efficiency.
 * Implements the IInstancePool interface.
 */
export class InstancePool implements IInstancePool {
  /**
   * The pool of reusable instances, keyed by class name.
   */
  private pool: Record<string, IReusable[]> = {};
  /**
   * Tracks the number of used instances for each class.
   */
  private usedInstances: Record<string, number> = {};
  /**
   * In-use instances keyed by className then stable pool key (Record, not Set/Map).
   */
  private inUseByClassName: Record<string, Record<string, IReusable>> = {};
  /**
   * Monotonic id for pool keys when _hid is absent.
   */
  private inUseKeySeq = 0;
  /**
   * Maps class names to their constructors for instantiation.
   */
  private clazzMap: Record<string, new () => IReusable> = {}; // Add this line
  /**
   * Class-default `pendingState` snapshot per pool key (same string as `get` / `_cacheKey`).
   * Not stored on constructors — Roku function refs cannot hold expando properties.
   */
  private classDefaultsByClassName: Record<string, JsonData> = {};
  private maxIdlePerClass = DEFAULT_INSTANCE_POOL_MAX_IDLE_PER_CLASS;
  private maxTotalIdle = DEFAULT_INSTANCE_POOL_MAX_TOTAL_IDLE;
  private maxIdleByClass: Record<string, number> = {};
  private totalIdleCount = 0;

  /**
   * Constructs a new InstancePool.
   */
  constructor() {
    console.debug('Created InstancePool');
  }

  private getEffectiveMaxForClass(className: string): number {
    const override = this.maxIdleByClass[className];
    return override !== undefined ? override : this.maxIdlePerClass;
  }

  setBounds(bounds: IInstancePoolBounds): void {
    if (bounds.maxIdlePerClass !== undefined) {
      this.maxIdlePerClass = normalizeNonNegativeBound(
        bounds.maxIdlePerClass,
        DEFAULT_INSTANCE_POOL_MAX_IDLE_PER_CLASS,
      );
    }
    if (bounds.maxTotalIdle !== undefined) {
      this.maxTotalIdle = normalizeNonNegativeBound(
        bounds.maxTotalIdle,
        DEFAULT_INSTANCE_POOL_MAX_TOTAL_IDLE,
      );
    }
    if (bounds.maxIdleByClass !== undefined) {
      const nextBounds: Record<string, number> = {};
      for (const className in bounds.maxIdleByClass) {
        nextBounds[className] = normalizeNonNegativeBound(bounds.maxIdleByClass[className], this.maxIdlePerClass);
      }
      this.maxIdleByClass = nextBounds;
    }
    this.enforceBounds();
  }

  getBounds(): { maxIdlePerClass: number; maxTotalIdle: number; maxIdleByClass: Record<string, number> } {
    return {
      maxIdlePerClass: this.maxIdlePerClass,
      maxTotalIdle: this.maxTotalIdle,
      maxIdleByClass: { ...this.maxIdleByClass },
    };
  }

  /**
   * Trims idle pooled instances per class down to `maxIdlePerClass` (default: half current idle count per class).
   * Evicts oldest idle instances first (FIFO/LRU relative to LIFO `get()`/`release()`).
   */
  trim(maxIdlePerClass?: number): number {
    let evicted = 0;
    const explicitTarget = maxIdlePerClass !== undefined ? normalizeNonNegativeBound(maxIdlePerClass, 0) : undefined;
    for (const className in this.pool) {
      const bucket = this.pool[className];
      if (!bucket || bucket.length === 0) {
        continue;
      }
      const target = explicitTarget !== undefined ? explicitTarget : Math.floor(bucket.length / 2);
      if (bucket.length > target) {
        const removeCount = bucket.length - target;
        bucket.splice(0, removeCount);
        evicted += removeCount;
      }
    }
    this.recomputeTotalIdleCount();
    return evicted;
  }

  /** Drains all idle pooled instances while preserving in-use tracking and class metadata. */
  clear(): number {
    let evicted = 0;
    for (const className in this.pool) {
      const bucket = this.pool[className];
      if (bucket && bucket.length > 0) {
        evicted += bucket.length;
        this.pool[className] = [];
      }
    }
    this.totalIdleCount = 0;
    return evicted;
  }

  private recomputeTotalIdleCount(): void {
    let total = 0;
    for (const className in this.pool) {
      total += this.pool[className]?.length ?? 0;
    }
    this.totalIdleCount = total;
  }

  private evictOneForTotalBound(): boolean {
    let largestClassName: string | undefined = undefined;
    let largestCount = 0;
    for (const className in this.pool) {
      const count = this.pool[className]?.length ?? 0;
      if (count > largestCount) {
        largestCount = count;
        largestClassName = className;
      }
    }
    if (largestClassName !== undefined && largestCount > 0) {
      this.pool[largestClassName].shift();
      this.totalIdleCount = Math.max(0, this.totalIdleCount - 1);
      return true;
    }
    return false;
  }

  private enforceBounds(): number {
    let evicted = 0;
    for (const className in this.pool) {
      const bucket = this.pool[className];
      if (!bucket || bucket.length === 0) {
        continue;
      }
      const cap = this.getEffectiveMaxForClass(className);
      if (bucket.length > cap) {
        const removeCount = bucket.length - cap;
        bucket.splice(0, removeCount);
        evicted += removeCount;
      }
    }
    this.recomputeTotalIdleCount();
    while (this.totalIdleCount > this.maxTotalIdle) {
      if (!this.evictOneForTotalBound()) {
        break;
      }
      evicted++;
    }
    return evicted;
  }

  private registerInUse(className: string, item: IReusable): string {
    const r = item as ReusableWithPoolKey;
    let key = '';
    if (item._hid != null && String(item._hid) !== '') {
      key = String(item._hid);
    } else {
      key = '__p_' + this.inUseKeySeq++;
    }
    r[POOL_KEY_FIELD] = key;
    if (!this.inUseByClassName[className]) {
      this.inUseByClassName[className] = {};
    }
    this.inUseByClassName[className][key] = item;
    return key;
  }

  private unregisterInUse(className: string, item: IReusable): void {
    const r = item as ReusableWithPoolKey;
    const key = r[POOL_KEY_FIELD];
    if (key != null && this.inUseByClassName[className]) {
      delete this.inUseByClassName[className][key];
    }
    delete r[POOL_KEY_FIELD];
  }

  /**
   * Retrieves an instance of the specified class from the pool or creates a new one if none are available.
   *
   * @template T - The type of the reusable instance.
   * @param {string} className - The name of the class to retrieve an instance for.
   * @param {new () => T} clazz - The constructor of the class to instantiate if no instances are available in the pool.
   * @returns {T} An instance of the specified class.
   */
  get<T extends IReusable>(className: string, clazz?: new () => T): T {
    if (!this.pool[className]) {
      this.pool[className] = [];
    }

    if (!clazz && this.clazzMap[className]) {
      clazz = this.clazzMap[className] as new () => T;
    }

    //otherwise look it up from reflection
    if (!clazz) {
      clazz = hs_getClassByName(className);
    }

    if (!clazz) {
      console.error(`Class '${className}' not registered in instancepool, and no consturctor is provided. In this case you must register at least one instance in intstance pool first`);
      throw new Error(`Class '${className}' not registered in instancepool, and no constructor is provided. In this case you must register at least one instance in intstance pool first`);
    }

    let item = this.pool[className].pop();
    if (!item) {
      console.debug('pool ran out of items, creating', className);
      item = new clazz!();
      this.captureClassDefaults(className, item);
    } else {
      this.totalIdleCount = Math.max(0, this.totalIdleCount - 1);
      console.debug('reusing item', className);
    }
    item._cacheKey = className;
    if (item.onWillReuse) {
      item.onWillReuse();
    }
    this.registerInUse(className, item);
    if (!this.usedInstances[className]) {
      this.usedInstances[className] = 0;
    }
    this.usedInstances[className]++;
    return item as T;
  }

  /**
   * Releases an item back into the pool for reuse.
   *
   * @template T - The type of the item that extends IReusable.
   * @param {T} item - The item to be released back into the pool.
   *
   * @remarks
   * If the pool for the item's class does not exist, it will be created.
   * If the item has an `onWillRelease` method, it will be called before the item is added back to the pool.
   */
  release<T extends IReusable>(item: T): void {
    const className = item._cacheKey!;
    if (!item._cacheKey) {
      console.error('item does not have a cache key', item);
      return;
    }
    if (!this.pool[className]) {
      this.pool[className] = [];
    }

    this.unregisterInUse(className, item);

    if (item.onWillRelease) {
      item.onWillRelease();
    }

    //FIXME_TRANSPILER - transpiler should safely compare this
    if (this.usedInstances[className] && this.usedInstances[className] > 0) {
      this.usedInstances[className]--;
    }

    const classCap = this.getEffectiveMaxForClass(className);
    if (classCap <= 0 || this.maxTotalIdle <= 0) {
      return;
    }
    if (this.pool[className].length >= classCap) {
      return;
    }
    if (this.totalIdleCount >= this.maxTotalIdle) {
      this.evictOneForTotalBound();
    }
    this.pool[className].push(item);
    this.totalIdleCount++;
  }

  /**
   * Prepopulates the pool with a specified number of items.
   * @param className - The class name to use as the key in the pool.
   * @param clazz - The class constructor to create new instances.
   * @param count - The number of items to create and add to the pool.
   */
  prepopulate<T extends IReusable>(className: string, clazz: new () => T, count: number): void {
    if (!this.pool[className]) {
      this.pool[className] = [];
    }

    this.clazzMap[className] = clazz; // Add this line

    const classCap = this.getEffectiveMaxForClass(className);
    for (let i = 0; i < count; i++) {
      if (this.pool[className].length >= classCap || this.totalIdleCount >= this.maxTotalIdle) {
        break;
      }
      const item = new clazz();
      item._cacheKey = className;
      this.captureClassDefaults(className, item);
      this.pool[className].push(item);
      this.totalIdleCount++;
    }
  }

  /**
   * Returns the counts of items in the pool for each class.
   *
   * @returns {Record<string, number>} An object where the keys are class names and the values are the counts of items in the pool.
   */
  getPoolCounts(): IInstancePoolCounts {
    const counts: IInstancePoolCounts = {};
    for (const className in this.pool) {
      counts[className] = {
        free: this.pool[className].length,
        total: this.pool[className].length + (this.usedInstances[className] ?? 0)
      };
    }
    return counts;
  }

  /**
   * Debug-only: snapshot of in-use instances per class (plain objects, JSON-safe).
   */
  getInUseSnapshotForDebug(): Record<string, IPoolInstanceDebugInfo[]> {
    const out: Record<string, IPoolInstanceDebugInfo[]> = {};
    for (const className in this.inUseByClassName) {
      const bucket = this.inUseByClassName[className];
      const rows: IPoolInstanceDebugInfo[] = [];
      for (const key in bucket) {
        rows.push(this.buildDebugInfoForItem(bucket[key], className, key));
      }
      if (rows.length > 0) {
        out[className] = rows;
      }
    }
    return out;
  }

  /**
   * Debug-only: instances classified as dangling (likely leak or inconsistent lifecycle).
   */
  getDanglingRowsForDebug(): IPoolInstanceDebugInfo[] {
    const all: IPoolInstanceDebugInfo[] = [];
    for (const className in this.inUseByClassName) {
      const bucket = this.inUseByClassName[className];
      for (const key in bucket) {
        const info = this.buildDebugInfoForItem(bucket[key], className, key);
        if (info.isDangling) {
          all.push(info);
        }
      }
    }
    return all;
  }

  getClassDefaults(className: string): JsonData | undefined {
    const stored = this.classDefaultsByClassName[className];
    return stored !== undefined ? { ...stored } : undefined;
  }

  /**
   * On the very first construction for a pool key, snapshot the `pendingState` produced by
   * `@state` / `@layoutState` field initialisers so that `onWillReuse` can restore
   * a recycled instance to its class-default state. Captured once per class name.
   */
  private captureClassDefaults(className: string, item: PoolInstance): void {
    if (this.classDefaultsByClassName[className] !== undefined) {
      return;
    }
    const ps = item.pendingState;
    if (ps && typeof ps === 'object') {
      this.classDefaultsByClassName[className] = { ...ps };
    }
  }

  private buildDebugInfoForItem(item: PoolInstance, className: string, poolKey: string): IPoolInstanceDebugInfo {
    const parent = item.parent;
    const renderer = item.renderer;
    const hasParent = parent != null;
    const hasViewOwner = item.viewOwner != null;
    const hasRenderer = renderer != null;
    let rendererParentId: string | undefined;
    let parentHid: string | undefined;
    let parentClassName: string | undefined;
    let parentViewId: string | undefined;
    if (parent != null) {
      const ph = parent._hid;
      if (ph != null && String(ph) !== '') {
        parentHid = String(ph);
      }
      const pid = parent.id;
      if (pid != null && String(pid) !== '') {
        parentViewId = String(pid);
      }
      const vcn = parent.__viewClassName;
      if (typeof vcn === 'string' && vcn !== '') {
        parentClassName = vcn;
      } else if (parent.constructor?.name && parent.constructor.name !== 'Object') {
        parentClassName = parent.constructor.name;
      }
    }
    const rendererParent = getRendererParent(renderer);
    if (rendererParent != null && rendererParent.id != null) {
      rendererParentId = String(rendererParent.id);
    }
    const vp = item.viewPhase;
    const viewPhase = vp !== undefined ? String(vp) : undefined;

    let isDangling = false;
    let danglingReason = '';
    if (vp === VIEW_PHASE_UNMOUNTED) {
      isDangling = true;
      danglingReason = 'In use but view phase is Unmounted';
    } else if (vp === VIEW_PHASE_MOUNTED) {
      if (!hasParent && !hasViewOwner) {
        isDangling = true;
        danglingReason = 'Mounted without parent or viewOwner';
      } else if (hasRenderer && !rendererParentId) {
        isDangling = true;
        danglingReason = 'Mounted with renderer not attached to SG parent';
      }
    }

    return {
      key: poolKey,
      id: item.id != null ? String(item.id) : undefined,
      _hid: item._hid != null && String(item._hid) !== '' ? String(item._hid) : undefined,
      className,
      viewPhase,
      hasParent,
      hasViewOwner,
      hasRenderer,
      isViewStruct: item.__isViewStruct === true,
      rendererParentId,
      parentHid,
      parentClassName,
      parentViewId,
      isDangling,
      danglingReason: danglingReason || undefined,
    };
  }
}
