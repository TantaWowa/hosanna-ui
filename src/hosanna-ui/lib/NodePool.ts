import type { IHsIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { interruptedPosterUri, restorePosterUri } from './PosterRecovery';
import { ISGNGroup, ISGNNode, ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { removeImageRetryObserver } from './image-retry-utils';
import { INodePoolBounds } from '../hosanna-api';
import {
  IAppConfig,
  INodePoolPristineDefaults,
  IStyleDictionary,
  NODE_POOL_PRISTINE_DEFAULTS_WILDCARD,
} from '../views/lib/AppConfig';
import {
  NODE_POOL_PRISTINE_REQUIRED,
  NODE_POOL_REQUIRED_FIELD_FALLBACKS,
} from './node-pool-pristine-schema';
import { INodePoolDebugInfo, NODE_POOL_HOLDER_ID } from './instance-pool-debug-types';
import { ensureSGNodeHid } from './sg-node-hid';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

type DebugNode = ISGNNode & IHsIdentifiable & Partial<Pick<ISGNGroup, 'visible' | 'translation'>>;

export const DEFAULT_NODE_POOL_MAX_IDLE_PER_TYPE = 128;
export const DEFAULT_NODE_POOL_MAX_TOTAL_IDLE = 512;

function normalizeNonNegativeNodeBound(value: number | undefined, fallback: number): number {
  if (value === undefined || typeof value !== 'number' || value !== value) {
    return fallback;
  }
  const floored = Math.floor(value);
  return floored < 0 ? 0 : floored;
}

// Native Video track lists are player-owned outputs and reject update writes.
const VIDEO_OUTPUT_FIELDS: Record<string, boolean> = {
  availableSubtitleTracks: true,
  tracks: true,
  availableAudioTracks: true,
};

const EXCLUDED_RESET_FIELDS: Record<string, boolean> = {
  id: true,
  change: true,
  focusedChild: true,
};

/**
 * Interface for a node pool that manages reusable SceneGraph nodes.
 */
export interface INodePool {
  readonly holder?: ISGNGroup;
  /**
   * Returns counts of total, available, and created nodes by component type.
   */
  getPoolCounts(): INodePoolCounts;
  /** Bind every item change, including a deliberate empty image. */
  bindPosterUri(poster: ISGNPoster, uri: string): void;
  suspendLoadingPosters?(): void;
  resumeLoadingPosters?(): void;
  /**
   * Retrieves a node of the specified component type from the pool, optionally applying an initial state.
   * @param componentType - The type of node to retrieve.
   * @param initialState - Optional initial state to apply to the node.
   */
  get<T extends ISGNNode>(componentType: string, initialState?: IStyleDictionary): T;
  /**
   * Releases a node back into the pool for reuse.
   * @param node - The node to release.
   */
  release(node: ISGNNode, removeFromParent?: boolean): void;
  /**
   * Removes retained-parent nodes that were released for a specific parent.
   * @param parent - Parent whose retained released nodes should be detached.
   */
  cleanupRetainedNodesForParent(parent: ISGNNode): void;
  /**
   * Prepopulates the pool with a specified number of nodes of the given component type.
   * @param componentType - The type of node to prepopulate.
   * @param count - The number of nodes to create.
   */
  prepopulate(componentType: string, count: number): void;
  /**
   * Applies loaded app-config pristine overrides to already-captured subtype
   * snapshots and keeps the updated snapshots cached.
   */
  hydratePristineDefaultsFromLoadedConfig(): void;
  setBounds?(bounds: INodePoolBounds): void;
  getBounds?(): { maxIdlePerType: number; maxTotalIdle: number; maxIdleByType: Record<string, number> };
  trim?(maxIdlePerType?: number): number;
  clear?(): number;
}

/**
 * Interface representing counts of nodes in the pool.
 */
export interface INodePoolCounts {
  /** Total number of nodes created across all types. */
  total: number;
  /** Number of available nodes by component type. */
  availableNodesById: Record<string, number>;
  /** Number of created nodes by component type. */
  createdNodesById: Record<string, number>;
}

/**
 * NodePool manages reusable SceneGraph nodes for performance and memory efficiency.
 * Implements the INodePool interface.
 */
export class NodePool implements INodePool {
  /**
   * The pool of reusable nodes, keyed by component type.
   */
  private pool: { [componentType: string]: ISGNNode[] } = {};
  /**
   * Tracks the number of created nodes for each component type.
   */
  private createdCounts: { [componentType: string]: number } = {};
  /**
   * Pristine default field values captured from the first freshly-created node of each type.
   * Used to reset pooled nodes to a known-good state before reuse.
   */
  private pristineDefaults: { [componentType: string]: IStyleDictionary } = {};
  /**
   * The hidden holder group for storing pooled nodes off-screen.
   */
  readonly holder = CreateObject<ISGNGroup>('roSGNode', 'Group');
  /**
   * Nodes currently checked out (not in free list), keyed by subtype then stable key.
   */
  private inUseByType: Record<string, Record<string, ISGNNode>> = {};
  /**
   * Nodes released to the pool while intentionally remaining attached to their parent.
   */
  private retainedNodesByParentId: Record<string, Record<string, ISGNNode>> = {};

  /**
   * Cached `nodePoolPristineDefaults` section from app config. Populated
   * lazily the first time `resolvePristineConfig()` succeeds, then sticky.
   * `undefined` before AppConfig is wired (unit tests, early boot).
   * Shape: `{ '*': { field: value, ... }, <subtype>: { ... } }`.
   */
  private pristineConfig: INodePoolPristineDefaults | undefined;
  private pristineConfigResolved: boolean = false;
  private maxIdlePerType = DEFAULT_NODE_POOL_MAX_IDLE_PER_TYPE;
  private maxTotalIdle = DEFAULT_NODE_POOL_MAX_TOTAL_IDLE;
  private maxIdleByType: Record<string, number> = {};
  private totalIdleCount = 0;

  /**
   * Constructs a new NodePool.
   * Initializes the holder group and sets it to be invisible.
   */
  constructor() {
    console.info('Created NodePool');
    this.holder.id = NODE_POOL_HOLDER_ID;
    this.holder.visible = false;
  }

  private validatePristineConfigOrThrow(
    section: INodePoolPristineDefaults | undefined
  ): INodePoolPristineDefaults {
    if (section === undefined || section === null) {
      throw new Error(
        "[NodePool] Missing required 'nodePoolPristineDefaults' section in app config."
      );
    }
    if (typeof section !== 'object' || Array.isArray(section)) {
      throw new Error(
        "[NodePool] 'nodePoolPristineDefaults' must be an object keyed by SG subtype (or '*')."
      );
    }

    for (const bucketKey in NODE_POOL_PRISTINE_REQUIRED) {
      const requiredFields = NODE_POOL_PRISTINE_REQUIRED[bucketKey];
      const bucket = section[bucketKey];
      if (bucket === undefined || bucket === null) {
        throw new Error(
          `[NodePool] Missing required bucket 'nodePoolPristineDefaults.${bucketKey}'. ` +
          `Required fields: [${requiredFields.join(', ')}].`
        );
      }
      if (typeof bucket !== 'object' || Array.isArray(bucket)) {
        throw new Error(
          `[NodePool] 'nodePoolPristineDefaults.${bucketKey}' must be an object mapping field names to pristine values.`
        );
      }
      for (let i = 0; i < requiredFields.length; i++) {
        const field = requiredFields[i];
        if ((bucket as IStyleDictionary)[field] === undefined) {
          throw new Error(
            `[NodePool] Missing required field 'nodePoolPristineDefaults.${bucketKey}.${field}'.`
          );
        }
      }
    }

    return section;
  }

  /**
   * Resolves `nodePoolPristineDefaults`.
   *
   * Two-phase behavior:
   * - Bootstrap (config not yet loaded): fallback-only operation.
   * - Loaded config: strict validation and fail-fast on missing required defaults.
   */
  private resolvePristineConfig(): INodePoolPristineDefaults | undefined {
    if (this.pristineConfigResolved) {
      return this.pristineConfig;
    }

    const appConfig = AppUtils.resolve<IAppConfig>('appConfig', false);
    if (appConfig === undefined || appConfig === null) {
      return undefined;
    }
    const configIsLoaded = appConfig.isLoaded();
    const section = appConfig.get<INodePoolPristineDefaults>('nodePoolPristineDefaults');

    if (!configIsLoaded) {
      return undefined;
    }

    this.pristineConfig = this.validatePristineConfigOrThrow(section);
    this.pristineConfigResolved = true;
    return this.pristineConfig;
  }

  /**
   * Builds the merged `wildcard + subtype` defaults map for a subtype.
   * Subtype bucket wins so a subtype can override or extend the wildcard.
   * Called only from pristine snapshot capture.
   */
  private getNodePoolPristineDefaultOverrides(
    section: INodePoolPristineDefaults | undefined,
    componentType: string
  ): IStyleDictionary {
    const merged: IStyleDictionary = {};
    const fallbackWildcard = NODE_POOL_REQUIRED_FIELD_FALLBACKS[NODE_POOL_PRISTINE_DEFAULTS_WILDCARD];
    if (fallbackWildcard) {
      for (const key in fallbackWildcard) {
        merged[key] = fallbackWildcard[key];
      }
    }
    const fallbackSubtype = NODE_POOL_REQUIRED_FIELD_FALLBACKS[componentType];
    if (fallbackSubtype) {
      for (const key in fallbackSubtype) {
        merged[key] = fallbackSubtype[key];
      }
    }

    if (section === undefined) {
      return merged;
    }

    const wildcard = section[NODE_POOL_PRISTINE_DEFAULTS_WILDCARD];
    if (wildcard) {
      for (const key in wildcard) {
        merged[key] = wildcard[key];
      }
    }
    const subtype = section[componentType];
    if (subtype) {
      for (const key in subtype) {
        merged[key] = subtype[key];
      }
    }
    if (componentType === 'Video') {
      // Older app configs used [] for these associative-array fields. Preserve
      // their intent to clear app preferences using the native field contract.
      const preferenceFields = ['audioSelectionPreferences', 'subtitleSelectionPreferences'];
      for (let i = 0; i < preferenceFields.length; i++) {
        const key = preferenceFields[i];
        const value = merged[key];
        if (Array.isArray(value) && value.length === 0 && fallbackSubtype) {
          merged[key] = fallbackSubtype[key];
        }
      }
    }
    return merged;
  }

  hydratePristineDefaultsFromLoadedConfig(): void {
    // The configured `nodePoolPristineDefaults` section exists solely to work
    // around Roku's native SG field round-trip quirks (e.g. `clippingRect`'s
    // "uninitialized" sentinel activating as a real 0x0 clip on replay). On
    // web/mobile targets the SG is a virtual implementation whose fresh-node
    // defaults already round-trip cleanly, so replaying a Roku-shaped sentinel
    // (e.g. `[-1e9, -1e9, 2147483000, 2147483000]`) into CSS `clip` breaks
    // rendering. Keep hydration Roku-only.
    if (!__ROKU__) {
      return;
    }
    const section = this.resolvePristineConfig();
    if (!this.pristineConfigResolved || section === undefined) {
      return;
    }

    for (const componentType in this.pristineDefaults) {
      const snapshot = this.pristineDefaults[componentType];
      if (snapshot === undefined) {
        continue;
      }
      const configuredDefaults = this.getNodePoolPristineDefaultOverrides(section, componentType);
      for (const key in configuredDefaults) {
        if (Object.keys(snapshot).includes(key)) {
          snapshot[key] = configuredDefaults[key];
        }
      }
    }
  }

  /**
   * Captures the default field values from a freshly-created node (once
   * per component type). Uses `node.Keys()` for the key list and
   * `node[key]` for direct property access.
   *
   * This is the single point at which pooled-node reset state is defined.
   * The resulting snapshot is replayed via `node.update(...)` on every
   * `get()`, so any field that needs a specific "fresh" value on reuse
   * must end up in this snapshot.
   *
   * Object-valued (non-array) fields cannot round-trip safely on Roku
   * (roAssociativeArray handles often can't be written back verbatim —
   * e.g. `clippingRect`'s "uninitialized" marker activates the field as a
   * real 0x0 clip rect on replay). To keep pooled reset semantics
   * deterministic across all targets (web, Roku, mobile), NodePool treats
   * object-valued fields uniformly. For those fields:
   *   - If the merged `nodePoolPristineDefaults` map (wildcard + subtype
   *     bucket) has an entry for the field, the configured value is
   *     stored in the snapshot so the next checkout starts clean.
   *   - If the field is required by schema and the merged map has no value,
   *     NodePool throws to prevent stale state leakage once config is loaded.
   *   - Otherwise the field is skipped.
   *
   * Scoping safety: the snapshot is built from `node.Keys()`, so only
   * fields the subtype actually exposes land in the snapshot. Stray keys
   * in a subtype bucket in app config can't pollute unrelated subtypes.
   */
  private capturePristineDefaults(componentType: string, node: ISGNNode): void {
    const keys = node.Keys();
    const snapshot: IStyleDictionary = {};

    // Config-driven pristine defaults exist only to paper over Roku's native
    // SG field round-trip quirks. On web/mobile the virtual SG round-trips
    // fresh values verbatim, so we capture whatever the fresh node exposes
    // and never consult the configured `nodePoolPristineDefaults` section.
    if (!__ROKU__) {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (EXCLUDED_RESET_FIELDS[key] !== undefined) {
          continue;
        }
        const value = (node as unknown as Record<string, unknown>)[key];
        if (value !== undefined && value !== null && typeof value === 'object' && !Array.isArray(value)) {
          continue;
        }
        snapshot[key] = Array.isArray(value) ? [...value] : value;
      }
      this.pristineDefaults[componentType] = snapshot;
      return;
    }

    const section = this.resolvePristineConfig();
    const configuredDefaults = this.getNodePoolPristineDefaultOverrides(section, componentType);

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (EXCLUDED_RESET_FIELDS[key] !== undefined) {
        continue;
      }
      // Global captions are a live device preference, not reusable node state.
      if (componentType === 'Video' && (VIDEO_OUTPUT_FIELDS[key] !== undefined || key === 'globalCaptionMode')) {
        continue;
      }
      const value = (node as unknown as Record<string, unknown>)[key];
      if (value !== undefined && value !== null && typeof value === 'object' && !Array.isArray(value)) {
        if (configuredDefaults[key] !== undefined) {
          snapshot[key] = configuredDefaults[key];
        } else if (NodePool.isRequiredPristineField(componentType, key)) {
          throw new Error(
            `[NodePool] Missing required pristine default for '${componentType}.${key}'.`
          );
        }
        continue;
      }
      snapshot[key] = value;
    }

    this.pristineDefaults[componentType] = snapshot;
  }

  private static isRequiredPristineField(componentType: string, field: string): boolean {
    const wildcardRequired = NODE_POOL_PRISTINE_REQUIRED[NODE_POOL_PRISTINE_DEFAULTS_WILDCARD] ?? [];
    for (let i = 0; i < wildcardRequired.length; i++) {
      if (wildcardRequired[i] === field) {
        return true;
      }
    }
    const subtypeRequired = NODE_POOL_PRISTINE_REQUIRED[componentType] ?? [];
    for (let i = 0; i < subtypeRequired.length; i++) {
      if (subtypeRequired[i] === field) {
        return true;
      }
    }
    return false;
  }

  /**
   * Retrieves a node of the specified component type from the pool, or creates a new one if none are available.
   * Optionally applies an initial state to the node.
   * @param componentType - The type of node to retrieve.
   * @param initialState - Optional initial state to apply to the node.
   * @returns The node instance.
   */
  get<T extends ISGNNode>(componentType: string, initialState?: IStyleDictionary): T {
    if (!this.pool[componentType]) {
      this.pool[componentType] = [];
    }

    let node = this.pool[componentType].pop();
    if (!node) {
      node = this.holder.createChild(componentType) as T;
      if (!this.createdCounts[componentType]) {
        this.createdCounts[componentType] = 0;
        this.capturePristineDefaults(componentType, node);
      }
      this.createdCounts[componentType]++;
    } else {
      this.totalIdleCount = Math.max(0, this.totalIdleCount - 1);
    }

    if (node) {
      node.update(this.pristineDefaults[componentType]);
      if (initialState) {
        node.update(initialState);
      }
    }

    this.clearRetainedNode(node as ISGNNode);
    this.registerInUse(node as ISGNNode);

    return node as T;
  }

  // Keys live only between system suspend and resume. A released node can
  // be checked out again with the same native ID but a different binding.
  private suspendedPosterUris?: Record<string, string>;

  bindPosterUri(poster: ISGNPoster, uri: string): void {
    if (this.suspendedPosterUris) delete this.suspendedPosterUris[ensureSGNodeHid(poster)];
    poster.uri = uri;
  }

  suspendLoadingPosters(): void {
    const posters = this.inUseByType.Poster;
    if (!posters) return;
    for (const key in posters) {
      const poster = posters[key] as ISGNPoster;
      const uri = interruptedPosterUri(poster);
      if (!uri) continue;
      if (!this.suspendedPosterUris) this.suspendedPosterUris = {};
      this.suspendedPosterUris[key] = uri;
      poster.uri = '';
    }
  }

  resumeLoadingPosters(): void {
    const pending = this.suspendedPosterUris;
    if (!pending) return;
    const posters = this.inUseByType.Poster;
    for (const key in pending) {
      const poster = posters[key] as ISGNPoster;
      if (poster) restorePosterUri(poster, pending[key]);
    }
    this.suspendedPosterUris = undefined;
  }

  private registerInUse(node: ISGNNode): void {
    const subtype = node.subtype();
    const key = ensureSGNodeHid(node);
    if (!this.inUseByType[subtype]) {
      this.inUseByType[subtype] = {};
    }
    this.inUseByType[subtype][key] = node;
  }

  private unregisterInUse(node: ISGNNode): void {
    const subtype = node.subtype();
    const key = ensureSGNodeHid(node);
    if (this.suspendedPosterUris && subtype === 'Poster') delete this.suspendedPosterUris[key];
    if (this.inUseByType[subtype]) {
      delete this.inUseByType[subtype][key];
    }
  }

  /**
   * Releases a node back into the pool for reuse.
   * Removes the node from its parent and appends it to the holder group.
   * @param node - The node to release.
   */
  release(node: ISGNNode, removeFromParent = true): void {
    const componentType = node.subtype();

    if (!this.pool[componentType]) {
      this.pool[componentType] = [];
    }

    this.unregisterInUse(node);
    if (componentType === 'Poster') {
      removeImageRetryObserver(node as ISGNPoster, true);
    }

    const parent = node.getParent();
    if (!removeFromParent) {
      this.trackRetainedNode(parent, node);
      this.pool[componentType].push(node);
      this.totalIdleCount++;
      return;
    }

    this.clearRetainedNode(node);
    if (parent) {
      parent.removeChild(node);
    }

    const typeCap = this.getEffectiveMaxForType(componentType);
    if (typeCap <= 0 || this.maxTotalIdle <= 0 || this.pool[componentType].length >= typeCap) {
      this.evictPooledNode(node);
      return;
    }
    if (this.totalIdleCount >= this.maxTotalIdle) {
      this.evictOneForTotalBound();
    }

    this.holder.appendChild(node);
    this.pool[componentType].push(node);
    this.totalIdleCount++;
  }

  private getEffectiveMaxForType(componentType: string): number {
    const override = this.maxIdleByType[componentType];
    return override !== undefined ? override : this.maxIdlePerType;
  }

  private evictPooledNode(node: ISGNNode): void {
    this.clearRetainedNode(node);
    if (node.subtype() === 'Poster') {
      const poster = node as ISGNPoster;
      removeImageRetryObserver(poster, true);
      if (poster.uri !== '') {
        poster.uri = '';
      }
      if (poster.loadingBitmapUri) {
        poster.loadingBitmapUri = '';
      }
      if (poster.failedBitmapUri) {
        poster.failedBitmapUri = '';
      }
    }
    const parent = node.getParent();
    if (parent) {
      parent.removeChild(node);
    }
  }

  private recomputeTotalIdleCount(): void {
    let total = 0;
    const componentTypes = Object.keys(this.pool);
    for (let i = 0; i < componentTypes.length; i++) {
      total += this.pool[componentTypes[i]]?.length ?? 0;
    }
    this.totalIdleCount = total;
  }

  private evictOneForTotalBound(): boolean {
    let largestType: string | undefined = undefined;
    let largestCount = 0;
    const componentTypes = Object.keys(this.pool);
    for (let i = 0; i < componentTypes.length; i++) {
      const componentType = componentTypes[i];
      const count = this.pool[componentType]?.length ?? 0;
      if (count > largestCount) {
        largestCount = count;
        largestType = componentType;
      }
    }
    if (largestType !== undefined && largestCount > 0) {
      const evictedNode = this.pool[largestType].shift();
      this.totalIdleCount = Math.max(0, this.totalIdleCount - 1);
      if (evictedNode) {
        this.evictPooledNode(evictedNode);
      }
      return true;
    }
    return false;
  }

  setBounds(bounds: INodePoolBounds): void {
    if (bounds.maxIdlePerType !== undefined) {
      this.maxIdlePerType = normalizeNonNegativeNodeBound(
        bounds.maxIdlePerType,
        DEFAULT_NODE_POOL_MAX_IDLE_PER_TYPE,
      );
    }
    if (bounds.maxTotalIdle !== undefined) {
      this.maxTotalIdle = normalizeNonNegativeNodeBound(
        bounds.maxTotalIdle,
        DEFAULT_NODE_POOL_MAX_TOTAL_IDLE,
      );
    }
    if (bounds.maxIdleByType !== undefined) {
      const nextBounds: Record<string, number> = {};
      const overrideKeys = Object.keys(bounds.maxIdleByType);
      for (let i = 0; i < overrideKeys.length; i++) {
        const componentType = overrideKeys[i];
        nextBounds[componentType] = normalizeNonNegativeNodeBound(
          bounds.maxIdleByType[componentType],
          this.maxIdlePerType,
        );
      }
      this.maxIdleByType = nextBounds;
    }
    this.enforceBounds();
  }

  getBounds(): { maxIdlePerType: number; maxTotalIdle: number; maxIdleByType: Record<string, number> } {
    return {
      maxIdlePerType: this.maxIdlePerType,
      maxTotalIdle: this.maxTotalIdle,
      maxIdleByType: { ...this.maxIdleByType },
    };
  }

  private enforceBounds(): number {
    let evicted = 0;
    const componentTypes = Object.keys(this.pool);
    for (let c = 0; c < componentTypes.length; c++) {
      const componentType = componentTypes[c];
      const bucket = this.pool[componentType];
      if (!bucket || bucket.length === 0) {
        continue;
      }
      const cap = this.getEffectiveMaxForType(componentType);
      if (bucket.length > cap) {
        const removeCount = bucket.length - cap;
        const removed = bucket.splice(0, removeCount);
        for (let i = 0; i < removed.length; i++) {
          this.evictPooledNode(removed[i]);
        }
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

  /**
   * Trims idle pooled SG nodes per component type down to `maxIdlePerType`
   * (default: half current idle count per type) and detaches evicted nodes.
   */
  trim(maxIdlePerType?: number): number {
    let evicted = 0;
    const explicitTarget =
      maxIdlePerType !== undefined ? normalizeNonNegativeNodeBound(maxIdlePerType, 0) : undefined;
    const componentTypes = Object.keys(this.pool);
    for (let c = 0; c < componentTypes.length; c++) {
      const componentType = componentTypes[c];
      const bucket = this.pool[componentType];
      if (!bucket || bucket.length === 0) {
        continue;
      }
      const target = explicitTarget !== undefined ? explicitTarget : Math.floor(bucket.length / 2);
      if (bucket.length > target) {
        const removeCount = bucket.length - target;
        const removed = bucket.splice(0, removeCount);
        for (let i = 0; i < removed.length; i++) {
          this.evictPooledNode(removed[i]);
        }
        evicted += removeCount;
      }
    }
    this.recomputeTotalIdleCount();
    return evicted;
  }

  /** Drains all idle pooled SG nodes, detaching them from `holder` (and clearing Poster URIs). */
  clear(): number {
    let evicted = 0;
    const componentTypes = Object.keys(this.pool);
    for (let c = 0; c < componentTypes.length; c++) {
      const componentType = componentTypes[c];
      const bucket = this.pool[componentType];
      if (!bucket || bucket.length === 0) {
        continue;
      }
      for (let i = 0; i < bucket.length; i++) {
        this.evictPooledNode(bucket[i]);
      }
      evicted += bucket.length;
      this.pool[componentType] = [];
    }
    this.totalIdleCount = 0;
    return evicted;
  }

  cleanupRetainedNodesForParent(parent: ISGNNode): void {
    const parentId = NodePool.getRetainedNodeKey(parent);
    const retainedNodes = this.retainedNodesByParentId[parentId];
    if (!retainedNodes) {
      return;
    }
    const retainedNodeIds = Object.keys(retainedNodes);
    for (let i = 0; i < retainedNodeIds.length; i++) {
      const nodeId = retainedNodeIds[i];
      const node = retainedNodes[nodeId];
      parent.removeChild(node);
      this.holder.appendChild(node);
    }
    delete this.retainedNodesByParentId[parentId];
  }

  private trackRetainedNode(parent: ISGNNode | undefined, node: ISGNNode): void {
    if (!parent) {
      return;
    }
    const parentId = NodePool.getRetainedNodeKey(parent);
    const nodeId = NodePool.getRetainedNodeKey(node);
    if (!this.retainedNodesByParentId[parentId]) {
      this.retainedNodesByParentId[parentId] = {};
    }
    this.retainedNodesByParentId[parentId][nodeId] = node;
  }

  private clearRetainedNode(node: ISGNNode): void {
    const nodeId = NodePool.getRetainedNodeKey(node);
    const parentIds = Object.keys(this.retainedNodesByParentId);
    for (let i = 0; i < parentIds.length; i++) {
      const parentId = parentIds[i];
      const retainedNodes = this.retainedNodesByParentId[parentId];
      if (retainedNodes[nodeId]) {
        delete retainedNodes[nodeId];
      }
      if (Object.keys(retainedNodes).length === 0) {
        delete this.retainedNodesByParentId[parentId];
      }
    }
  }

  private static getRetainedNodeKey(node: ISGNNode): string {
    if (node.id != null && String(node.id) !== '') {
      return String(node.id);
    }
    return ensureSGNodeHid(node);
  }

  /**
   * Prepopulates the pool with a specified number of nodes of the given component type.
   * Nodes are created off-screen and added to the pool.
   * @param componentType - The type of node to prepopulate.
   * @param count - The number of nodes to create.
   */
  prepopulate(componentType: string, count: number): void {
    if (!this.pool[componentType]) {
      this.pool[componentType] = [];
    }
    if (!this.createdCounts[componentType]) {
      this.createdCounts[componentType] = 0;
    }

    const needsPristineDefaults = this.pristineDefaults[componentType] === undefined;
    const typeCap = this.getEffectiveMaxForType(componentType);

    for (let i = 0; i < count; i++) {
      if (this.pool[componentType].length >= typeCap || this.totalIdleCount >= this.maxTotalIdle) {
        break;
      }
      const node = this.holder.createChild<ISGNGroup>(componentType);
      if (needsPristineDefaults && i === 0) {
        this.capturePristineDefaults(componentType, node);
      }
      // node.translation = [-5000, -5000];
      this.pool[componentType].push(node);
      this.createdCounts[componentType]++;
      this.totalIdleCount++;
    }
  }

  /**
   * Returns counts of total, available, and created nodes by component type.
   * @returns An object containing node counts.
   */
  getPoolCounts(): INodePoolCounts {
    const availableNodesById: Record<string, number> = {};
    const componentTypes = Object.keys(this.pool);
    for (let i = 0; i < componentTypes.length; i++) {
      const componentType = componentTypes[i];
      availableNodesById[componentType] = this.pool[componentType].length;
    }
    return {
      total: Object.values(this.createdCounts).reduce(
        (sum, count) => sum + count,
        0
      ),
      availableNodesById,
      createdNodesById: this.createdCounts,
    };
  }

  /**
   * Debug-only: in-use nodes per subtype (plain objects).
   */
  getInUseSnapshotForDebug(): Record<string, INodePoolDebugInfo[]> {
    const out: Record<string, INodePoolDebugInfo[]> = {};
    const subtypes = Object.keys(this.inUseByType);
    for (let i = 0; i < subtypes.length; i++) {
      const subtype = subtypes[i];
      const bucket = this.inUseByType[subtype];
      const rows: INodePoolDebugInfo[] = [];
      const keys = Object.keys(bucket);
      for (let j = 0; j < keys.length; j++) {
        const key = keys[j];
        rows.push(this.buildNodeDebugInfo(bucket[key], key));
      }
      if (rows.length > 0) {
        out[subtype] = rows;
      }
    }
    return out;
  }

  /**
   * Debug-only: nodes that look incorrectly parented while checked out.
   */
  getDanglingRowsForDebug(): INodePoolDebugInfo[] {
    const all: INodePoolDebugInfo[] = [];
    const subtypes = Object.keys(this.inUseByType);
    for (let i = 0; i < subtypes.length; i++) {
      const subtype = subtypes[i];
      const bucket = this.inUseByType[subtype];
      const keys = Object.keys(bucket);
      for (let j = 0; j < keys.length; j++) {
        const key = keys[j];
        const info = this.buildNodeDebugInfo(bucket[key], key);
        if (info.isDangling) {
          all.push(info);
        }
      }
    }
    return all;
  }

  /** Parent may be a partial mock (e.g. tests) without `subtype()`. */
  private static subtypeStringForDebug(node: ISGNNode | undefined | null): string | undefined {
    if (node == null) {
      return undefined;
    }
    const raw = (node as { subtype?: string | (() => string) }).subtype;
    if (typeof raw === 'function') {
      return raw.call(node);
    }
    if (typeof raw === 'string') {
      return raw;
    }
    return undefined;
  }

  private buildNodeDebugInfo(node: DebugNode, poolKey: string): INodePoolDebugInfo {
    const subtype = node.subtype();
    const hid = typeof node._hid === 'string' && node._hid !== '' ? node._hid : undefined;
    const id = node.id != null && String(node.id) !== '' ? String(node.id) : poolKey;
    const parent = node.getParent?.();
    const parentId = parent != null && parent.id != null ? String(parent.id) : undefined;
    const parentSubtype = NodePool.subtypeStringForDebug(parent);
    const visible = typeof node.visible === 'boolean' ? node.visible : undefined;
    const translation = Array.isArray(node.translation) ? node.translation : undefined;

    const parentIsHolder = parentId === NODE_POOL_HOLDER_ID;
    let isDangling = false;
    let danglingReason = '';
    if (parent == null) {
      isDangling = true;
      danglingReason = 'No SG parent while checked out from pool';
    }

    return {
      key: poolKey,
      id,
      _hid: hid,
      subtype,
      parentId,
      parentSubtype,
      parentIsHolder,
      visible,
      translation,
      isDangling,
      danglingReason: danglingReason || undefined,
    };
  }
}
