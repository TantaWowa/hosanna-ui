import { capturePosterForSuspend, resumePoster } from '../../lib/PosterRecovery';
import { applyFragmentFocusStyle, applyFragmentItemFocusStyle, applyFragmentRowFocusStyle, compileFragmentFocusStyle, statusOverridesFragmentFocusStyle } from '../../lib/FragmentFocusStyle';
import { applyEffectStyle, FragmentEffectState } from '../../lib/EffectStyle';
import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';

import { ISGNGroup, ISGNScene, ISGNNode, ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IBaseCollectionViewRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { JsonData } from '../../async/AsyncApi';
import { IViewFragmentPoolBounds, ViewStatus } from '../../hosanna-api';
import { IFragmentStyle, isFragmentStyleStale, IViewFragment, IViewFragmentDataMap, AppConfig, ViewFragmentCallbackHandler, ViewFragmentCallbackType, ISpecificViewFragmentCallbackHandler, IParsedFunctionMapping, FragmentCallbackEntry, SpecificFragmentCallbackEntry, ViewFragmentFocusPercentCallbackHandler, FocusPercentFragmentCallbackEntry } from './AppConfig';
import { findNode, mapChildrenById } from './utils';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
import { isComputedReference, substituteComputedReferences } from '@hs-src/hosanna-ui/lib/FragmentComputed';
import { getCompiledShapeKey } from '@hs-src/hosanna-ui/lib/shapes/ShapeLoader';
import type { CompiledShapeRoku } from '@hs-src/hosanna-ui/lib/shapes/ShapeTypes';
import type { ICompiledConstraintPlan, IConstraintRule } from './AppConfig';
import { compileConstraintPlan } from '@hs-src/hosanna-ui/lib/FragmentConstraintPlan';
import { compileStaticAndDynamicPlans, splitConstraintsByComputedUsage } from '@hs-src/hosanna-ui/lib/FragmentConstraintRuleSplit';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
import { scrollJankChildCount, scrollJankDuration, scrollJankLog, scrollJankNodeId, scrollJankNow } from '@hs-src/hosanna-ui/lib/ScrollJankLogger';
import { getDataMapBindingViewIds } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { removeImageRetryObserver } from '@hs-src/hosanna-ui/lib/image-retry-utils';
import { needsRokuRtlTransform, shapeRokuMultiStyleText, shapeRokuRtlText } from '@hs-src/hosanna-ui/lib/text/RokuRtlTextShaper';

export const DEFAULT_FRAGMENT_POOL_MAX_IDLE_PER_STYLE_KEY = 32;
export const DEFAULT_FRAGMENT_POOL_MAX_TOTAL_IDLE = 128;

function normalizeFragmentPoolBound(value: number | undefined, fallback: number): number {
  if (value === undefined || typeof value !== 'number' || value !== value) {
    return fallback;
  }
  const floored = Math.floor(value);
  return floored < 0 ? 0 : floored;
}

function isPosterNode(node: ISGNNode | undefined): boolean {
  if (!node) return false;
  if (__ROKU__) {
    try {
      const st = node.subtype();
      if (typeof st === 'string') {
        return st.toLowerCase() === 'poster';
      }
    } catch {
      // Fallback for plain mock nodes in Roku-flag unit tests.
    }
    const subType = (node as unknown as { subType?: string }).subType;
    return typeof subType === 'string' && subType.toLowerCase() === 'poster';
  }
  if (!__ROKU__) {
    const raw = node as unknown as { subtype?: string | (() => string); subType?: string };
    const st = typeof raw.subtype === 'function'
      ? raw.subtype.call(node)
      : (typeof raw.subtype === 'string' ? raw.subtype : raw.subType);
    return typeof st === 'string' && st.toLowerCase() === 'poster';
  }
  return false;
}

function isDataMapBoundField(dataMap: IViewFragmentDataMap | undefined, viewId: string, field: string): boolean {
  if (!dataMap || !viewId) return false;
  if (dataMap.data?.[viewId]?.[field] !== undefined) return true;
  if (dataMap.fn?.[viewId]?.[field] !== undefined) return true;
  if (dataMap.view?.[viewId]?.[field] !== undefined) return true;
  return false;
}

function getNodeChildrenSafe(node: ISGNNode): ISGNNode[] | undefined {
  if (__ROKU__) {
    try {
      return (node as ISGNGroup).getChildren(-1, 0);
    } catch {
      return undefined;
    }
  }
  if (!__ROKU__) {
    if (typeof (node as ISGNGroup).getChildren === 'function') {
      return (node as ISGNGroup).getChildren(-1, 0);
    }
  }
  return undefined;
}

/** Parent SG subtype for debug payloads (mirrors NodePool.subtypeStringForDebug). */
function sgSubtypeStringForDebug(node: ISGNNode | undefined | null): string | undefined {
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

function shapeFragmentNodeText(subType: string, text: string, appConfig?: AppConfig): string {
  if (!__ROKU__) {
    return text;
  }
  if (!needsRokuRtlTransform(text)) {
    return text;
  }
  const readingDirection = appConfig?.getReadingDirection?.();
  if (subType === 'multistylelabel') {
    return shapeRokuMultiStyleText(text, readingDirection);
  }
  if (subType === 'label' || subType === 'simplelabel') {
    return shapeRokuRtlText(text, readingDirection);
  }
  return text;
}

function applyFragmentStatusNodeUpdate(node: ISGNNode, nodeId: string, fields: JsonData, fragment: IViewFragment, appConfig: AppConfig): void {
  let effectiveFields = fields;
  if (__ROKU__) {
    if (typeof fields.text === 'string' && needsRokuRtlTransform(fields.text)) {
      const subType = (sgSubtypeStringForDebug(node) ?? '').toLowerCase();
      const shaped = shapeFragmentNodeText(subType, fields.text, appConfig);
      if (shaped !== fields.text) {
        effectiveFields = { ...fields, text: shaped };
      }
    }
  }
  if (typeof effectiveFields.effectStyleKey === 'string') {
    if (fragment.applyEffectStyle) fragment.applyEffectStyle(nodeId, effectiveFields.effectStyleKey);
    else applyEffectStyle(node, appConfig, effectiveFields.effectStyleKey);
    const nativeFields = { ...effectiveFields };
    delete nativeFields.effectStyleKey;
    node.update(nativeFields, true);
    return;
  }
  node.update(effectiveFields, true);
}

/**
 * The `IViewFragmentProvider` interface provides methods for managing view fragments.
 * View fragments are reusable components that can be used to create cells and other views.
 * This interface allows for retrieving, creating, and releasing view fragments based on style keys.
 * It also supports applying view statuses to fragments.
 */
export interface IViewFragmentProvider {
  getFragmentCounts(): IViewFragmentCounts;
  /**
   * Retrieves a view fragment for a given row.
   * @param row - The row for which to retrieve the view fragment.
   * @returns The view fragment or undefined if not found.
   */
  getViewFragmentForRow(row: IBaseCollectionViewRow): IViewFragment | undefined;

  /**
   * Retrieves a view fragment by its style key.
   * @param styleKey - The style key of the view fragment.
   * @returns The view fragment or undefined if not found.
   */
  getViewFragmentByStyleKey(styleKey: string): IViewFragment | undefined;

  /**
   * Retrieves a view fragment that contains a child view with the specified HID.
   * @param childHid - The HID of the child view to find.
   * @returns The view fragment or undefined if not found.
   */
  getViewFragmentByChildHid(childHid: string): IViewFragment | undefined;

  /**
   * Creates multiple view fragments with a given style key.
   * @param styleKey - The style key for the view fragments.
   * @param count - The number of view fragments to create.
   */
  createViewFragmentsWithStyleKey(styleKey: string, count: number): void;

  /**
   * Releases a view fragment, making it available for reuse.
   * @param view - The view fragment to release.
   */
  releaseFragment(view: IViewFragment): void;

  /**
   * Applies a view status to a view fragment.
   * @param viewFragment - The view fragment to apply the status to.
   * @param styleKey - The style key of the view fragment.
   * @param status - The status to apply.
   */
  applyViewStatus(viewFragment: IViewFragment, status: ViewStatus): void;

  /**
   * Marks a fragment's view to be removed later during synchronization.
   */
  markFragmentForRemoval(fragment: IViewFragment): void;

  /**
   * Synchronizes and removes any views that were previously marked for removal.
   */
  synchronizeRemovedViews(): void;

  /**
   * Appends a child view to a parent if it is not already on stage. If the view
   * is already on stage and was previously marked for removal, it will be
   * unmarked without re-appending.
   */
  appendChild(parent: ISGNGroup, child: ISGNGroup): void;

  /**
   * Registers a callback handler for a specific view fragment event type and name.
   * @param type - The type of the view fragment callback event.
   * @param name - The name of the callback handler.
   * @param handler - The callback handler function.
   */
  registerViewFragmentCallback<T extends ViewFragmentCallbackHandler | ISpecificViewFragmentCallbackHandler | ViewFragmentFocusPercentCallbackHandler>(type: ViewFragmentCallbackType, name: string, handler: T): void;

  /**
   * Debug-only: fragments currently checked out (not in available pool) with dangling hints.
   */
  getDanglingFragmentsForDebug(): JsonData[];

  setBounds?(bounds: IViewFragmentPoolBounds): void;
  getBounds?(): { maxIdlePerStyleKey: number; maxTotalIdle: number; maxIdleByStyleKey: Record<string, number> };
  trim?(maxIdlePerStyleKey?: number): number;
  clear?(): number;
  evictUnusedTextures?(): number;
  /** Roku Instant Resume only. Call before suspending and after restoring the scene. */
  suspendLoadingPosters?(): void;
  resumeLoadingPosters?(): void;
}

/**
 * The `IViewFragmentCounts` interface provides a structure for counting view fragments.
 */
export interface IViewFragmentCounts {
  total: number;
  availableFragmentsById: Record<string, number>;
  createdFragmentsById: Record<string, number>;
}

/**
 * ViewFragmentProvider manages reusable view fragments for efficient UI rendering.
 *
 * @remarks
 * - Provides pooling and recycling of view fragments by style key.
 * - Supports fragment creation, release, and status application.
 * - Integrates with style registry and font manager for fragment instantiation.
 */
export class ViewFragmentProvider implements IViewFragmentProvider {
  /** All fragments indexed by their unique ID. */
  private allFragmentsById: { [id: string]: IViewFragment } = {};

  /** Live fragments indexed by a per-instance token so callbacks avoid self-capture even when styleJson.id repeats. */
  private fragmentsByInstanceToken: { [token: string]: IViewFragment } = {};

  /** Available fragments for reuse, indexed by style key. */
  private availableFragmentsavailableFragmentsById: { [key: string]: IViewFragment[] } = {};

  /**
   * Compiled binding IDs for the current resolved style instance at each key.
   *
   * This intentionally lives outside the style object: resolved styles can be
   * copied through `$extends`, where framework-owned metadata would otherwise
   * be inherited by a derived style with a different data map.
   */
  private dataMapBindingIdsByStyleKey: {
    [key: string]: {
      resolvedStyleGeneration: number;
      bindingViewIds: string[];
    };
  } = {};

  // Adjacent cells usually share a style. Keep only the latest plans so that
  // scrolling through many styles cannot retain every compiled rule set.
  private lastConstraintPlans?: {
    styleKey: string;
    generation: number;
    rules: IConstraintRule[];
    full: ICompiledConstraintPlan;
    staticPlan?: ICompiledConstraintPlan;
    dynamicPlan?: ICompiledConstraintPlan;
  };

  /** Style registry for resolving fragment styles. */
  @inject({ eager: true }) private appConfig!: AppConfig;

  /** Font manager for resolving fonts in fragments. */
  @inject({ eager: true }) private fontManager!: FontManager;

  @inject({ eager: true }) hosannaDevice!: IHosannaDevice;

  /** Internal fragment ID counter for unique IDs. */
  private fragmentId = 0;

  /** Holder group for all fragment views. */
  private fragmentHolder!: ISGNGroup;

  /** Views that should be removed during the next synchronization, indexed by view id. */
  private viewsThatNeedToBeRemovedById: Record<string, ISGNGroup> = {};

  /** Registry for callback types and names mapped to handler functions. */
  private callbackRegistry: { [type in ViewFragmentCallbackType]?: { [name: string]: ViewFragmentCallbackHandler | ISpecificViewFragmentCallbackHandler | ViewFragmentFocusPercentCallbackHandler } } = {};
  private uniqueSGId = 0;

  /** Fragments currently checked out from the available pool (not in free stacks). */
  private inUseFragmentById: Record<string, IViewFragment> = {};

  private maxIdlePerStyleKey = DEFAULT_FRAGMENT_POOL_MAX_IDLE_PER_STYLE_KEY;
  private maxTotalIdle = DEFAULT_FRAGMENT_POOL_MAX_TOTAL_IDLE;
  private maxIdleByStyleKey: Record<string, number> = {};
  private totalIdleCount = 0;

  /**
   * Constructs a new ViewFragmentProvider and initializes the fragment holder.
   */
  constructor() {
    console.info('Created ViewFragmentProvider');
    const scene = GetGlobalAA().scene as ISGNScene;
    this.fragmentHolder = CreateObject<ISGNGroup>('roSGNode', 'Group');
    this.fragmentHolder.id = 'fragmentHolder';
    this.fragmentHolder.visible = false;
    if (scene) {
      let childCountBefore = 0;
      if (__SCROLL_JANK_TELEMETRY__) {
        childCountBefore = scrollJankChildCount(scene);
      }
      scene.appendChild(this.fragmentHolder);
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('add-sg-node', `source=ViewFragmentProvider.constructor parentId=${scrollJankNodeId(scene)} childId=${scrollJankNodeId(this.fragmentHolder)} reason=fragment-holder childCountBefore=${childCountBefore} childCountAfter=${scrollJankChildCount(scene)}`);
      }
    }
  }

  suspendLoadingPosters(): void {
    for (const key in this.inUseFragmentById) {
      const fragment = this.inUseFragmentById[key];
      if (!fragment.view.visible || !fragment.posterResetEntries || fragment.suspendedPosters) continue;
      for (const entry of fragment.posterResetEntries) {
        const pending = capturePosterForSuspend(entry.poster as ISGNPoster);
        if (!pending) continue;
        if (!fragment.suspendedPosters) fragment.suspendedPosters = [];
        fragment.suspendedPosters.push(pending);
        if (pending.restart) pending.poster.uri = '';
      }
    }
  }

  resumeLoadingPosters(): void {
    for (const key in this.inUseFragmentById) {
      const fragment = this.inUseFragmentById[key];
      const pending = fragment.suspendedPosters;
      if (!pending) continue;
      fragment.suspendedPosters = undefined;
      if (!fragment.view.visible) continue;
      for (const request of pending) {
        resumePoster(request);
      }
    }
  }

  /**
   * Marks a fragment for removal during the next synchronization.
   */
  markFragmentForRemoval(fragment: IViewFragment): void {
    const fragmentViewId = fragment?.view?.id;
    if (fragmentViewId) {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('fragment-mark-remove', `source=ViewFragmentProvider fragmentId=${fragment.id} styleKey=${fragment.styleKey} viewId=${fragmentViewId} parentId=${scrollJankNodeId(fragment.view?.getParent?.())}`);
      }
      this.viewsThatNeedToBeRemovedById[fragmentViewId] = fragment.view;
    }
  }

  /**
   * Removes any views previously marked for removal from their parent nodes.
   */
  synchronizeRemovedViews(): void {
    let scrollJankStartMs = 0;
    let pendingRemovals = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
      pendingRemovals = Object.keys(this.viewsThatNeedToBeRemovedById).length;
    }
    for (const id in this.viewsThatNeedToBeRemovedById) {
      const view = this.viewsThatNeedToBeRemovedById[id];
      try {
        const parent = view?.getParent?.();
        if (parent) {
          let childCountBefore = 0;
          if (__SCROLL_JANK_TELEMETRY__) {
            childCountBefore = scrollJankChildCount(parent);
          }
          parent.removeChild(view);
          if (__SCROLL_JANK_TELEMETRY__) {
            scrollJankLog('remove-sg-node', `source=ViewFragmentProvider.synchronizeRemovedViews parentId=${scrollJankNodeId(parent)} childId=${scrollJankNodeId(view)} reason=marked-fragment-removal childCountBefore=${childCountBefore} childCountAfter=${scrollJankChildCount(parent)}`);
          }
        }
      } catch (e) {
        console.error(`Error synchronizing removed views: ${e}`);
      } finally {
        delete this.viewsThatNeedToBeRemovedById[id];
      }
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      if (pendingRemovals > 0) {
        scrollJankLog('fragment-sync-remove-end', `pending=${pendingRemovals} durationMs=${scrollJankDuration(scrollJankStartMs)}`);
      }
    }
  }

  /**
   * Efficiently appends a child view to a parent if the view is not already
   * attached to the scene. If the view is already attached and was previously
   * marked for removal, the mark is cleared.
   */
  appendChild(parent: ISGNGroup, child: ISGNGroup): void {
    if (this.viewsThatNeedToBeRemovedById[child.id]) {
      delete this.viewsThatNeedToBeRemovedById[child.id];
    }

    const existingParent = child?.getParent?.() as ISGNGroup;
    if (!existingParent || !existingParent.isSameNode(parent)) {
      let childCountBefore = 0;
      if (__SCROLL_JANK_TELEMETRY__) {
        childCountBefore = scrollJankChildCount(parent);
      }
      parent.appendChild(child);
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('add-sg-node', `source=ViewFragmentProvider.appendChild parentId=${scrollJankNodeId(parent)} childId=${scrollJankNodeId(child)} existingParentId=${scrollJankNodeId(existingParent)} reason=fragment-attach childCountBefore=${childCountBefore} childCountAfter=${scrollJankChildCount(parent)}`);
      }
    } else {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('add-sg-node-skip', `source=ViewFragmentProvider.appendChild parentId=${scrollJankNodeId(parent)} childId=${scrollJankNodeId(child)} reason=already-parented`);
      }
    }
  }

  /**
   * Gets a view fragment for a given row, using its style key.
   * @param row The collection view row.
   * @returns The view fragment or undefined.
   */
  getViewFragmentForRow(row: IBaseCollectionViewRow): IViewFragment | undefined {
    const styleKey = row.cellSettingsKey ?? 'cells.default';
    return this.getViewFragmentByStyleKey(styleKey);
  }

  /**
   * Gets the data map for a given row's style key.
   * @param row The collection view row.
   * @returns The data map or undefined.
   */
  getDataMapForRow(row: IBaseCollectionViewRow): IViewFragmentDataMap | undefined {
    const styleKey = row.cellSettingsKey ?? 'cells.default';
    const styleJson = this.appConfig.get<IFragmentStyle>(styleKey);

    //CHECKME
    //CHECKME
    //CHECKME
    //CHECKME
    //CHECKME
    //CHECKME
    //CHECKME WAS _dataMap
    // return styleJson?._dataMap;
    return styleJson?.dataMap;
  }

  /**
   * Gets a view fragment by its style key, creating one if necessary.
   * @param styleKey The style key.
   * @returns The view fragment.
   * @throws If the style key is not found.
   */
  getViewFragmentByStyleKey(styleKey: string): IViewFragment {
    if (!this.availableFragmentsavailableFragmentsById[styleKey]) {
      this.availableFragmentsavailableFragmentsById[styleKey] = [];
    }
    let availableBefore = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      availableBefore = this.availableFragmentsavailableFragmentsById[styleKey].length;
    }
    // Pooled fragments that were hydrated before their theme.compiledShapes
    // entries existed carry stale hs_shape SG nodes that can no longer be
    // rewritten in place (a realized node's subtype is fixed). Once the shapes
    // compile, discard those instances so a fresh, correctly-resolved fragment
    // is built instead of re-serving the broken one. See resolveShapeChild.
    let viewFragment = this.availableFragmentsavailableFragmentsById[styleKey].pop();
    if (viewFragment) {
      this.totalIdleCount = Math.max(0, this.totalIdleCount - 1);
    }
    while (viewFragment && this.shouldDiscardStalePooledFragment(styleKey, viewFragment)) {
      this.discardFragment(viewFragment);
      viewFragment = this.availableFragmentsavailableFragmentsById[styleKey].pop();
      if (viewFragment) {
        this.totalIdleCount = Math.max(0, this.totalIdleCount - 1);
      }
    }
    if (viewFragment) {
      if (viewFragment.staticPostersEvicted === true) {
        this.clearFragmentPosters(viewFragment, false);
        viewFragment.staticPostersEvicted = false;
      }
      this.registerFragmentInUse(viewFragment);
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('fragment-reuse', `styleKey=${styleKey} fragmentId=${viewFragment.id} viewId=${scrollJankNodeId(viewFragment.view)} parentId=${scrollJankNodeId(viewFragment.view?.getParent?.())} availableBefore=${availableBefore} availableAfter=${this.availableFragmentsavailableFragmentsById[styleKey].length}`);
      }
      return viewFragment;
    }
    const styleJson = this.appConfig.get<IFragmentStyle>(styleKey);
    if (!styleJson) {
      const missingCellStyle = this.appConfig.get<IFragmentStyle>('cells.missingCell');
      if (missingCellStyle) {
        HosannaAppUtils.sendSystemMessage(SystemMessageLevel.Warn, `Unknown fragment style: ${styleKey}`);
        const frag = this.createFragmentWithStyleJson('cells.missingCell', missingCellStyle, true);
        this.registerFragmentInUse(frag);
        if (__SCROLL_JANK_TELEMETRY__) {
          scrollJankLog('fragment-create-acquire', `styleKey=${styleKey} fallbackStyleKey=cells.missingCell fragmentId=${frag.id} viewId=${scrollJankNodeId(frag.view)} availableBefore=${availableBefore}`);
        }
        return frag;
      } else {
        console.error(`Fragment Style not found: ${styleKey} and missingCell fallback also missing`);
        throw new Error(`Fragment Style not found: ${styleKey}`);
      }
    }
    const created = this.createFragmentWithStyleJson(styleKey, styleJson, true);
    this.registerFragmentInUse(created);
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('fragment-create-acquire', `styleKey=${styleKey} fragmentId=${created.id} viewId=${scrollJankNodeId(created.view)} availableBefore=${availableBefore}`);
    }
    return created;
  }

  private registerFragmentInUse(fragment: IViewFragment): void {
    // Explicit style IDs can be shared by several live instances.
    const token = (fragment as IViewFragment & { _instanceToken?: string })._instanceToken;
    this.inUseFragmentById[token ?? fragment.id] = fragment;
  }

  private unregisterFragmentInUse(fragment: IViewFragment): void {
    const token = (fragment as IViewFragment & { _instanceToken?: string })._instanceToken;
    delete this.inUseFragmentById[token ?? fragment.id];
  }

  /**
   * True when a pooled fragment was built while its hs_shape styles were not
   * yet compiled AND those styles now resolve. In that case its realized SG
   * nodes are stale hs_shape nodes that cannot be rewritten, so the caller
   * must discard it and build a fresh fragment. Re-runs the shared-style retry
   * so the freshly built fragment picks up the compiled Posters. If the shapes
   * still have not compiled, the pooled fragment is reused as-is (nothing
   * better is available yet).
   */
  private shouldDiscardStalePooledShapeFragment(styleKey: string, fragment: IViewFragment): boolean {
    if (!__ROKU__) {
      return false;
    }
    if (fragment.hsShapesUnresolved !== true) {
      return false;
    }
    const styleJson = this.appConfig.get<IFragmentStyle>(styleKey);
    if (!styleJson) {
      return false;
    }
    const style = styleJson as unknown as JsonData;
    if (style.hsShapesUnresolved === true) {
      this.retryUnresolvedShapeChildren(styleJson, styleJson.views.base as JsonData[]);
    }
    return style.hsShapesUnresolved === false;
  }

  private shouldDiscardStalePooledFragment(styleKey: string, fragment: IViewFragment): boolean {
    if (isFragmentStyleStale(fragment, this.appConfig)) {
      return true;
    }
    return this.shouldDiscardStalePooledShapeFragment(styleKey, fragment);
  }

  /**
   * Permanently drops a stale pooled fragment: unregisters it, removes it from
   * the master index, clears poster textures/retry entries, and detaches its SG view so it can be rebuilt.
   */
  private discardFragment(fragment: IViewFragment): void {
    this.unregisterFragmentInUse(fragment);
    delete this.allFragmentsById[fragment.id];
    const instanceToken = (fragment as IViewFragment & { _instanceToken?: string })._instanceToken;
    if (instanceToken) {
      delete this.fragmentsByInstanceToken[instanceToken];
      (fragment as IViewFragment & { _instanceToken?: string })._instanceToken = undefined;
    }
    const view = fragment.view;
    if (view?.id && this.viewsThatNeedToBeRemovedById[view.id]) {
      delete this.viewsThatNeedToBeRemovedById[view.id];
    }
    this.clearFragmentPosters(fragment, true);
    try {
      const parent = view?.getParent?.();
      if (parent) {
        parent.removeChild(view);
      }
    } catch (e) {
      console.error(`Error discarding stale pooled fragment: ${e}`);
    }
    // Break fragment -> closure -> fragment self-cycles so discarded fragments
    // and their detached SG trees are reclaimed immediately by refcounting.
    fragment.applyEffectStyle = undefined;
    fragment.refreshEffectStyles = undefined;
    fragment.applyShapeStyle = undefined;
    fragment.callbacks = undefined;
    fragment.specificViewCallbacks = undefined;
    fragment.posterResetEntries = undefined;
    fragment.dataMapViewsById = undefined;
    fragment.compiledConstraintPlan = undefined;
    fragment.compiledStaticConstraintPlan = undefined;
    fragment.compiledDynamicConstraintPlan = undefined;
    fragment.viewsById = {};
  }

  private collectFragmentPosterEntries(
    view: ISGNGroup,
    dataMap: IViewFragmentDataMap | undefined,
    styleJson: IFragmentStyle
  ): NonNullable<IViewFragment['posterResetEntries']> {
    const entries: NonNullable<IViewFragment['posterResetEntries']> = [];
    const normalViews = styleJson.views?.normal as Record<string, JsonData> | undefined;
    const stack: ISGNNode[] = [view];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) continue;
      if (isPosterNode(node)) {
        const poster = node as ISGNPoster;
        const posterId = poster.id;
        const id = typeof posterId === 'string' ? posterId : '';
        const normalFields = id && normalViews ? normalViews[id] : undefined;

        let staticUri = '';
        if (!isDataMapBoundField(dataMap, id, 'uri')) {
          const normalUri = normalFields?.uri;
          if (typeof normalUri === 'string') {
            staticUri = normalUri;
          } else {
            const posterUri = poster.uri;
            if (typeof posterUri === 'string') {
              staticUri = posterUri;
            }
          }
        }

        let staticLoadingBitmapUri = '';
        if (!isDataMapBoundField(dataMap, id, 'loadingBitmapUri')) {
          const normalLoadingUri = normalFields?.loadingBitmapUri;
          if (typeof normalLoadingUri === 'string') {
            staticLoadingBitmapUri = normalLoadingUri;
          } else {
            const posterLoadingUri = poster.loadingBitmapUri;
            if (typeof posterLoadingUri === 'string') {
              staticLoadingBitmapUri = posterLoadingUri;
            }
          }
        }

        let staticFailedBitmapUri = '';
        if (!isDataMapBoundField(dataMap, id, 'failedBitmapUri')) {
          const normalFailedUri = normalFields?.failedBitmapUri;
          if (typeof normalFailedUri === 'string') {
            staticFailedBitmapUri = normalFailedUri;
          } else {
            const posterFailedUri = poster.failedBitmapUri;
            if (typeof posterFailedUri === 'string') {
              staticFailedBitmapUri = posterFailedUri;
            }
          }
        }

        entries.push({ poster, staticUri, staticLoadingBitmapUri, staticFailedBitmapUri });
      }
      const children = getNodeChildrenSafe(node);
      if (children) {
        for (let i = 0; i < children.length; i++) {
          stack.push(children[i]);
        }
      }
    }
    return entries;
  }

  private clearFragmentPosters(fragment: IViewFragment, clearStaticPosters: boolean): void {
    fragment.suspendedPosters = undefined;
    const entries = fragment.posterResetEntries;
    if (entries) {
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const poster = entry.poster as ISGNPoster;
        removeImageRetryObserver(poster, true);
        const targetUri = clearStaticPosters ? '' : entry.staticUri;
        if (poster.uri !== targetUri) {
          poster.uri = targetUri;
        }
        const targetLoadingUri = clearStaticPosters ? '' : entry.staticLoadingBitmapUri;
        if (poster.loadingBitmapUri !== targetLoadingUri && (poster.loadingBitmapUri !== undefined || clearStaticPosters)) {
          poster.loadingBitmapUri = targetLoadingUri;
        }
        const targetFailedUri = clearStaticPosters ? '' : entry.staticFailedBitmapUri;
        if (poster.failedBitmapUri !== targetFailedUri && (poster.failedBitmapUri !== undefined || clearStaticPosters)) {
          poster.failedBitmapUri = targetFailedUri;
        }
      }
      return;
    }

    const visited: ISGNNode[] = [];
    const stack: ISGNNode[] = [];
    if (fragment.viewsById) {
      for (const id in fragment.viewsById) {
        const node = fragment.viewsById[id];
        if (node) stack.push(node);
      }
    }
    if (fragment.view) {
      stack.push(fragment.view);
    }
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node || visited.indexOf(node) !== -1) continue;
      visited.push(node);
      if (isPosterNode(node)) {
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
      const children = getNodeChildrenSafe(node);
      if (children) {
        for (let i = 0; i < children.length; i++) {
          stack.push(children[i]);
        }
      }
    }
  }

  /**
   * Retrieves a view fragment that contains a child view with the specified HID.
   * @param childHid - The HID of the child view to find.
   * @returns The view fragment or undefined if not found.
   */
  getViewFragmentByChildHid(childHid: string): IViewFragment | undefined {
    // Search through all fragments to find one that contains the child
    for (const fragmentId in this.allFragmentsById) {
      const fragment = this.allFragmentsById[fragmentId];

      // Check if this fragment has dataMapViewsById and contains our child
      if (fragment.dataMapViewsById) {
        for (const viewKey in fragment.dataMapViewsById) {
          const viewData = fragment.dataMapViewsById[viewKey];
          if (viewData && (viewData as ISGNNode & { _hid?: string })._hid === childHid) {
            return fragment;
          }
        }
      }
    }

    return undefined;
  }

  /**
   * Creates multiple fragments for a given style key.
   * @param styleKey The style key.
   * @param count The number of fragments to create.
   */
  createViewFragmentsWithStyleKey(styleKey: string, count: number) {
    const styleJson = this.appConfig.get<IFragmentStyle>(styleKey);
    if (!styleJson) {
      console.warn(`[ViewFragmentProvider] Cannot pre-create fragments for missing style '${styleKey}'`);
      return;
    }
    if (!this.availableFragmentsavailableFragmentsById[styleKey]) {
      this.availableFragmentsavailableFragmentsById[styleKey] = [];
    }
    const styleCap = this.getEffectiveMaxForStyleKey(styleKey);
    for (let i = 0; i < count; i++) {
      if (
        this.availableFragmentsavailableFragmentsById[styleKey].length >= styleCap ||
        this.totalIdleCount >= this.maxTotalIdle
      ) {
        break;
      }
      const fragment = this.createFragmentWithStyleJson(styleKey, styleJson, true);
      this.availableFragmentsavailableFragmentsById[styleKey].push(fragment);
      this.totalIdleCount++;
    }
  }

  private getConstraintPlans(styleKey: string, generation: number, rules: IConstraintRule[]) {
    const cached = this.lastConstraintPlans;
    // AppConfig may evict a derived style and resolve new inherited rules
    // without changing its generation.
    if (generation > 0 && cached && cached.generation === generation && cached.styleKey === styleKey && cached.rules === rules) {
      return cached;
    }

    const full = compileConstraintPlan(rules);
    const split = splitConstraintsByComputedUsage(rules);
    const plans = compileStaticAndDynamicPlans(split.staticRules, split.dynamicRules);
    const compiled = { styleKey, generation, rules, full, staticPlan: plans.staticPlan, dynamicPlan: plans.dynamicPlan };
    if (generation > 0) {
      this.lastConstraintPlans = compiled;
    }
    return compiled;
  }

  /**
   * Creates a fragment from a style JSON definition.
   * @param styleKey The style key.
   * @param styleJson The style JSON.
   * @param fromAppConfig Only resolved styles can share plans. Direct JSON can reuse a key with different rules.
   * @returns The created view fragment.
   */
  createFragmentWithStyleJson(styleKey: string, styleJson: IFragmentStyle, fromAppConfig = false): IViewFragment {
    let scrollJankStartMs = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
    }
    const effectStyleKeysById: Record<string, string> = {};
    const view = this.createView(styleJson, effectStyleKeysById);
    // eslint-disable-next-line @hosanna-eslint/no-recursion-in-logical-expression
    view.id = styleJson.id ?? this.generateUniqueId();
    const viewsById = mapChildrenById(view);
    const resolvedStyle: IFragmentStyle & { _dataMap?: IViewFragmentDataMap } = styleJson;
    const dataMap = resolvedStyle._dataMap;
    const resolvedStyleGeneration =
      this.appConfig.getResolvedStyleGeneration(styleKey);
    const cachedBindingIds = this.dataMapBindingIdsByStyleKey[styleKey];
    let dataMapBindingViewIds =
      resolvedStyleGeneration > 0 &&
      cachedBindingIds?.resolvedStyleGeneration === resolvedStyleGeneration
        ? cachedBindingIds.bindingViewIds
        : undefined;
    if (dataMapBindingViewIds === undefined) {
      dataMapBindingViewIds = dataMap ? getDataMapBindingViewIds(dataMap) : [];
      if (resolvedStyleGeneration > 0) {
        this.dataMapBindingIdsByStyleKey[styleKey] = {
          resolvedStyleGeneration,
          bindingViewIds: dataMapBindingViewIds,
        };
      }
    }
    const effectStates: Record<string, FragmentEffectState> = {};
    const refreshEffectStyles = (reuseUnchanged = false) => {
      for (const nodeId in effectStyleKeysById) {
        const node = viewsById[nodeId] ?? findNode(view, nodeId);
        if (!node) continue;
        if (!reuseUnchanged || !effectStates[nodeId]) effectStates[nodeId] = {};
        applyEffectStyle(node, this.appConfig, effectStyleKeysById[nodeId], effectStates[nodeId]);
      }
    };
    const fragment = {
      id: view.id,
      styleKey: styleKey,
      view: view,
      dataMap,
      dataMapBindingViewIds,
      viewStatus: ViewStatus.Normal,
      dataMapViewsById: {} as Record<string, ISGNGroup>,
      $supportsDataMap: styleJson.$supportsDataMap || false,
      callbacks: {} as { [type in ViewFragmentCallbackType]?: (ViewFragmentCallbackHandler | ViewFragmentFocusPercentCallbackHandler)[] },
      specificViewCallbacks: {} as { [key: string]: ISpecificViewFragmentCallbackHandler },
      viewsById: viewsById,
      posterResetEntries: this.collectFragmentPosterEntries(view, dataMap, styleJson),
      refreshEffectStyles: Object.keys(effectStyleKeysById).length ? refreshEffectStyles : undefined,
      applyEffectStyle: undefined as IViewFragment['applyEffectStyle'],
      styleLayoutRevision: this.appConfig.getStyleLayoutRevision(),
      resolvedStyleGeneration: resolvedStyleGeneration > 0 ? resolvedStyleGeneration : undefined,
      // Records whether this instance's SG nodes were realized before its
      // hs_shape styles compiled, so a later acquire can discard + rebuild it.
      hsShapesUnresolved: (styleJson as unknown as JsonData).hsShapesUnresolved === true,
    };

    const instanceToken = this.generateUniqueId();
    (fragment as unknown as { _instanceToken?: string })._instanceToken = instanceToken;
    this.fragmentsByInstanceToken[instanceToken] = fragment as unknown as IViewFragment;
    fragment.applyEffectStyle = (nodeId: string, effectStyleKey: string | undefined) => {
      delete effectStates[nodeId];
      if (effectStyleKey) effectStyleKeysById[nodeId] = effectStyleKey;
      else delete effectStyleKeysById[nodeId];
      const currentFragment = this.fragmentsByInstanceToken[instanceToken];
      if (currentFragment) {
        currentFragment.refreshEffectStyles = Object.keys(effectStyleKeysById).length ? refreshEffectStyles : undefined;
      }
      const node = viewsById[nodeId] ?? findNode(view, nodeId);
      if (node) applyEffectStyle(node, this.appConfig, effectStyleKey);
    };

    // try {
    //   console.debug('===Created Fragment:', JSON.stringify(fragment));
    //   console.debug('===dataMap.data :', JSON.stringify(fragment.dataMap?.data));
    //   console.debug('===dataMapViewsById :', JSON.stringify(fragment.dataMapViewsById));
    //   // eslint-disable-next-line @typescript-eslint/no-unused-vars
    // } catch (e) {
    //   console.warn('Error logging fragment; but it has been created:');
    // }

    // Resolve callbacks from names to functions
    const callbacks = styleJson.callbacks;
    if (callbacks) {
      for (const typeKey in callbacks) {
        const key = typeKey as ViewFragmentCallbackType;
        const entries = callbacks[key];
        if (entries) {
          if (key === ViewFragmentCallbackType.OnFocusPercentChanged || key === ViewFragmentCallbackType.OnRowFocusPercentChanged) {
            fragment.callbacks[key] = this.resolveFocusPercentCallbacks(key, entries as FocusPercentFragmentCallbackEntry[]);
            continue;
          }
          const typedEntries = entries as (FragmentCallbackEntry | SpecificFragmentCallbackEntry)[];
          const resolvedHandlers: ViewFragmentCallbackHandler[] = [];
          for (let i = 0; i < typedEntries.length; i++) {
            const entry = typedEntries[i];
            if (typeof entry === 'string') {
              const handler = this.callbackRegistry[key]?.[entry];
              if (!handler) {
                console.error(`Callback ${entry} for type ${key} not registered`);
                resolvedHandlers.push(() => { }); // No-op fallback
              } else {
                resolvedHandlers.push(handler as ViewFragmentCallbackHandler);
              }
            } else {
              resolvedHandlers.push(hs_resolveAsyncFunctionPointer(entry) as ViewFragmentCallbackHandler);
            }
          }
          fragment.callbacks[key] = resolvedHandlers;
        }
      }
    }

    if (styleJson.animated) {
      const tracks = compileFragmentFocusStyle(styleJson, viewsById);
      if (tracks.all.length > 0) {
        const focusFragment = fragment as unknown as IViewFragment;
        focusFragment.focusStyleTracks = tracks;
        if (tracks.focusPercent.length > 0) {
          fragment.callbacks.onFocusPercentChanged = [applyFragmentItemFocusStyle, ...(fragment.callbacks.onFocusPercentChanged ?? [])];
        }
        if (tracks.rowFocusPercent.length > 0) {
          fragment.callbacks.onRowFocusPercentChanged = [applyFragmentRowFocusStyle, ...(fragment.callbacks.onRowFocusPercentChanged ?? [])];
        }
        applyFragmentFocusStyle(focusFragment, 0);
      }
    }

    //create datamap if required
    if (fragment.dataMap) {

      for (const key in fragment.dataMap.view) {
        fragment.dataMapViewsById[key] = viewsById[key];
      }

      for (const key in fragment.dataMap.data) {
        if (!fragment.dataMapViewsById[key]) {
          fragment.dataMapViewsById[key] = viewsById[key];
        }
      }

      const fnDataMap = fragment.dataMap.fn;
      for (const key in fnDataMap) {
        const viewFuncMapping = fnDataMap[key];

        for (const field in viewFuncMapping) {
          const value = viewFuncMapping[field] as IParsedFunctionMapping;
          if (value) {
            const handler = this.callbackRegistry[ViewFragmentCallbackType.OnSpecificViewDataChange]?.[value.funcName];
            if (handler) {
              fragment.specificViewCallbacks[value.funcName] = handler as ISpecificViewFragmentCallbackHandler;
            }
          }
        }
        fragment.dataMapViewsById[key] = viewsById[key];
      }

      const constraints = fragment.dataMap.constraints;
      if (constraints) {
        for (let i = 0; i < constraints.length; i++) {
          const constraint = constraints[i];
          if (constraint.viewId && viewsById[constraint.viewId]) {
            fragment.dataMapViewsById[constraint.viewId] = viewsById[constraint.viewId];
          }
          for (let argIndex = 0; argIndex < constraint.args.length; argIndex++) {
            const arg = constraint.args[argIndex];
            if (typeof arg === 'string') {
              const viewId = arg.indexOf('.') >= 0 ? arg.split('.')[0] : arg;
              if (viewId !== 'cell' && viewsById[viewId]) {
                fragment.dataMapViewsById[viewId] = viewsById[viewId];
              }
            }
          }
        }
      }

      if (constraints?.length) {
        const plans = this.getConstraintPlans(styleKey, fromAppConfig ? resolvedStyleGeneration : 0, constraints);
        const viewFragment = fragment as unknown as IViewFragment;
        viewFragment.compiledConstraintPlan = plans.full;
        viewFragment.compiledStaticConstraintPlan = plans.staticPlan;
        viewFragment.compiledDynamicConstraintPlan = plans.dynamicPlan;
      }

      const computedViewMap = fragment.dataMap.view;
      for (const key in computedViewMap) {
        const fields = computedViewMap[key];
        for (const field in fields) {
          if (isComputedReference(fields[field])) {
            fragment.dataMapViewsById[key] = viewsById[key];
          }
        }
      }
    }
    if (__ROKU__) {
      const geometryById = (styleJson as unknown as JsonData).hsShapeGeometryById as JsonData | undefined;
      const shapesById: Record<string, CompiledShapeRoku> = {};
      const dataGeometryById: NonNullable<IViewFragment['rokuShapeDataGeometryById']> = {};
      if (geometryById) {
        for (const id in geometryById) {
          const geometry = geometryById[id] as JsonData;
          dataGeometryById[id] = {};
          if (!geometry.shapeStyleKey) continue;
          const compiled = this.appConfig.get<CompiledShapeRoku>(getCompiledShapeKey(geometry.shapeStyleKey as string));
          if (compiled?.uri) shapesById[id] = compiled;
        }
      }
      const shapeFragment = fragment as unknown as IViewFragment;
      shapeFragment.rokuShapesById = shapesById;
      shapeFragment.rokuShapeDataGeometryById = dataGeometryById;
      shapeFragment.applyShapeStyle = (nodeId, shapeStyleKey) => {
        const currentFragment = this.fragmentsByInstanceToken[instanceToken];
        if (!currentFragment) return;
        const compiled = this.appConfig.get<CompiledShapeRoku>(getCompiledShapeKey(shapeStyleKey));
        if (!compiled?.uri) throw new Error(`No compiled shape for '${shapeStyleKey}'`);
        const node = currentFragment.viewsById[nodeId] as ISGNPoster;
        const previous = currentFragment.rokuShapesById?.[nodeId];
        const fields: JsonData = {
          shapeStyleKey,
          width: (node.width ?? 0) - (previous?.sizeOffset[0] ?? 0),
          height: (node.height ?? 0) - (previous?.sizeOffset[1] ?? 0),
          translation: [node.translation[0] - (previous?.translationOffset[0] ?? 0), node.translation[1] - (previous?.translationOffset[1] ?? 0)],
        };
        node.update(this.resolveShapeStatusFields(nodeId, fields, currentFragment), true);
      };
    }
    this.allFragmentsById[fragment.id] = fragment as unknown as IViewFragment;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('fragment-create-end', `styleKey=${styleKey} fragmentId=${fragment.id} viewId=${scrollJankNodeId(view)} durationMs=${scrollJankDuration(scrollJankStartMs)}`);
    }
    return fragment as unknown as IViewFragment;
  }

  private resolveFocusPercentCallbacks(
    callbackType: ViewFragmentCallbackType,
    entries: FocusPercentFragmentCallbackEntry[],
  ): ViewFragmentFocusPercentCallbackHandler[] {
    const handlers: ViewFragmentFocusPercentCallbackHandler[] = [];
    for (const entry of entries) {
      let handler: ViewFragmentFocusPercentCallbackHandler | undefined;
      if (typeof entry === 'string') {
        handler = this.callbackRegistry[callbackType]?.[entry] as ViewFragmentFocusPercentCallbackHandler | undefined;
        if (__ROKU__) {
          if (!handler) {
            try {
              handler = hs_resolveAsyncFunctionPointer(entry as unknown as AsyncFunctionPointer<ViewFragmentFocusPercentCallbackHandler>);
            } catch {
              // An unregistered name may not be a resolvable native function pointer.
            }
          }
        }
      } else if (typeof entry === 'function') {
        handler = entry;
      }
      if (handler) {
        handlers.push(handler);
      } else {
        console.error(`Callback for ${callbackType} could not be resolved`);
      }
    }
    return handlers;
  }

  /**
   * Releases a fragment, making it available for reuse.
   * @param fragment The fragment to release.
   */
  releaseFragment(fragment: IViewFragment): void {
    let availableBefore = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      availableBefore = this.availableFragmentsavailableFragmentsById[fragment.styleKey]?.length ?? 0;
    }
    if (isFragmentStyleStale(fragment, this.appConfig)) {
      this.discardFragment(fragment);
      return;
    }
    const styleCap = this.getEffectiveMaxForStyleKey(fragment.styleKey);
    const existingIdleCount = this.availableFragmentsavailableFragmentsById[fragment.styleKey]?.length ?? 0;
    if (styleCap <= 0 || this.maxTotalIdle <= 0 || existingIdleCount >= styleCap) {
      this.discardFragment(fragment);
      return;
    }
    if (this.totalIdleCount >= this.maxTotalIdle) {
      this.evictOneForTotalBound();
    }
    if (fragment.focusStyleTracks) {
      fragment.focusPercent = undefined;
      fragment.rowFocusPercent = undefined;
      if (fragment.viewStatus === ViewStatus.Normal) applyFragmentFocusStyle(fragment, 0);
      else this.applyViewStatus(fragment, ViewStatus.Normal);
    }
    this.clearFragmentPosters(fragment, false);
    fragment.staticPostersEvicted = false;
    const view = fragment.view;
    if (view) {
      if (view.id && this.viewsThatNeedToBeRemovedById[view.id]) {
        delete this.viewsThatNeedToBeRemovedById[view.id];
      }
      try {
        const parent = view.getParent?.();
        if (this.fragmentHolder) {
          if (!parent || !parent.isSameNode(this.fragmentHolder)) {
            if (parent) {
              parent.removeChild(view);
            }
            this.fragmentHolder.appendChild(view);
          }
        } else if (parent) {
          parent.removeChild(view);
        }
      } catch (e) {
        console.error(`Error parking released fragment view: ${e}`);
      }
    }
    fragment.lastAppliedLayoutCacheKey = undefined;
    this.unregisterFragmentInUse(fragment);
    const fragmentCachce = this.availableFragmentsavailableFragmentsById[fragment.styleKey];

    if (fragmentCachce) {
      fragmentCachce.push(fragment);
    } else {
      this.availableFragmentsavailableFragmentsById[fragment.styleKey] = [fragment];
    }
    this.totalIdleCount++;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('fragment-release', `styleKey=${fragment.styleKey} fragmentId=${fragment.id} viewId=${scrollJankNodeId(fragment.view)} parentId=${scrollJankNodeId(fragment.view?.getParent?.())} availableBefore=${availableBefore} availableAfter=${this.availableFragmentsavailableFragmentsById[fragment.styleKey]?.length ?? 0}`);
    }
  }

  private getEffectiveMaxForStyleKey(styleKey: string): number {
    const override = this.maxIdleByStyleKey[styleKey];
    return override !== undefined ? override : this.maxIdlePerStyleKey;
  }

  private recomputeTotalIdleCount(): void {
    let total = 0;
    for (const styleKey in this.availableFragmentsavailableFragmentsById) {
      total += this.availableFragmentsavailableFragmentsById[styleKey]?.length ?? 0;
    }
    this.totalIdleCount = total;
  }

  private evictOneForTotalBound(): boolean {
    let largestStyleKey: string | undefined = undefined;
    let largestCount = 0;
    for (const styleKey in this.availableFragmentsavailableFragmentsById) {
      const count = this.availableFragmentsavailableFragmentsById[styleKey]?.length ?? 0;
      if (count > largestCount) {
        largestCount = count;
        largestStyleKey = styleKey;
      }
    }
    if (largestStyleKey !== undefined && largestCount > 0) {
      const evicted = this.availableFragmentsavailableFragmentsById[largestStyleKey].shift();
      this.totalIdleCount = Math.max(0, this.totalIdleCount - 1);
      if (evicted) {
        this.discardFragment(evicted);
      }
      return true;
    }
    return false;
  }

  setBounds(bounds: IViewFragmentPoolBounds): void {
    if (bounds.maxIdlePerStyleKey !== undefined) {
      this.maxIdlePerStyleKey = normalizeFragmentPoolBound(
        bounds.maxIdlePerStyleKey,
        DEFAULT_FRAGMENT_POOL_MAX_IDLE_PER_STYLE_KEY,
      );
    }
    if (bounds.maxTotalIdle !== undefined) {
      this.maxTotalIdle = normalizeFragmentPoolBound(
        bounds.maxTotalIdle,
        DEFAULT_FRAGMENT_POOL_MAX_TOTAL_IDLE,
      );
    }
    if (bounds.maxIdleByStyleKey !== undefined) {
      const nextBounds: Record<string, number> = {};
      for (const styleKey in bounds.maxIdleByStyleKey) {
        nextBounds[styleKey] = normalizeFragmentPoolBound(
          bounds.maxIdleByStyleKey[styleKey],
          this.maxIdlePerStyleKey,
        );
      }
      this.maxIdleByStyleKey = nextBounds;
    }
    this.enforceBounds();
  }

  getBounds(): { maxIdlePerStyleKey: number; maxTotalIdle: number; maxIdleByStyleKey: Record<string, number> } {
    return {
      maxIdlePerStyleKey: this.maxIdlePerStyleKey,
      maxTotalIdle: this.maxTotalIdle,
      maxIdleByStyleKey: { ...this.maxIdleByStyleKey },
    };
  }

  private enforceBounds(): number {
    let evicted = 0;
    for (const styleKey in this.availableFragmentsavailableFragmentsById) {
      const bucket = this.availableFragmentsavailableFragmentsById[styleKey];
      if (!bucket || bucket.length === 0) {
        continue;
      }
      const cap = this.getEffectiveMaxForStyleKey(styleKey);
      if (bucket.length > cap) {
        const removeCount = bucket.length - cap;
        const removed = bucket.splice(0, removeCount);
        for (let i = 0; i < removed.length; i++) {
          this.discardFragment(removed[i]);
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
   * Trims idle pooled fragments per style key down to `maxIdlePerStyleKey`
   * (default: half current idle count per style key), discarding oldest first.
   */
  trim(maxIdlePerStyleKey?: number): number {
    let evicted = 0;
    const explicitTarget =
      maxIdlePerStyleKey !== undefined ? normalizeFragmentPoolBound(maxIdlePerStyleKey, 0) : undefined;
    for (const styleKey in this.availableFragmentsavailableFragmentsById) {
      const bucket = this.availableFragmentsavailableFragmentsById[styleKey];
      if (!bucket || bucket.length === 0) {
        continue;
      }
      const target = explicitTarget !== undefined ? explicitTarget : Math.floor(bucket.length / 2);
      if (bucket.length > target) {
        const removeCount = bucket.length - target;
        const removed = bucket.splice(0, removeCount);
        for (let i = 0; i < removed.length; i++) {
          this.discardFragment(removed[i]);
        }
        evicted += removeCount;
      }
    }
    this.recomputeTotalIdleCount();
    return evicted;
  }

  /**
   * Evicts all poster texture URIs (including static URIs, loading/failed placeholders, and retry observers)
   * on remaining idle pooled fragments without discarding their SG node trees. Static URIs are restored
   * automatically if a fragment is later checked out.
   */
  evictUnusedTextures(): number {
    let evictedFragments = 0;
    for (const styleKey in this.availableFragmentsavailableFragmentsById) {
      const bucket = this.availableFragmentsavailableFragmentsById[styleKey];
      if (!bucket || bucket.length === 0) {
        continue;
      }
      for (let i = 0; i < bucket.length; i++) {
        const fragment = bucket[i];
        this.clearFragmentPosters(fragment, true);
        fragment.staticPostersEvicted = true;
        evictedFragments++;
      }
    }
    return evictedFragments;
  }

  /** Drains all idle pooled fragments and clears compiled style metadata. */
  clear(): number {
    let evicted = 0;
    for (const styleKey in this.availableFragmentsavailableFragmentsById) {
      const bucket = this.availableFragmentsavailableFragmentsById[styleKey];
      if (!bucket || bucket.length === 0) {
        continue;
      }
      for (let i = 0; i < bucket.length; i++) {
        this.discardFragment(bucket[i]);
      }
      evicted += bucket.length;
      this.availableFragmentsavailableFragmentsById[styleKey] = [];
    }
    this.dataMapBindingIdsByStyleKey = {};
    this.lastConstraintPlans = undefined;
    this.totalIdleCount = 0;
    return evicted;
  }

  /**
   * Debug-only: rows for fragments checked out but not yet released (parent fragmentHolder or missing parent = suspicious).
   */
  getDanglingFragmentsForDebug(): JsonData[] {
    const holderId = this.fragmentHolder?.id != null ? String(this.fragmentHolder.id) : 'fragmentHolder';
    const rows: JsonData[] = [];
    for (const id in this.inUseFragmentById) {
      const frag = this.inUseFragmentById[id];
      const view = frag.view;
      const parent = view?.getParent?.();
      const parentId = parent != null && parent.id != null ? String(parent.id) : undefined;
      const parentSubtype = sgSubtypeStringForDebug(parent);
      const parentIsHolder = parentId === holderId;
      const v: ISGNGroup & { _hid?: unknown } = view;
      const _hid = typeof v?._hid === 'string' && v._hid !== '' ? v._hid : undefined;
      const sgId =
        view != null && view.id != null && String(view.id) !== '' ? String(view.id) : String(frag.id);
      let isDangling = false;
      let danglingReason = '';
      if (!parent) {
        isDangling = true;
        danglingReason = 'Fragment view has no SG parent';
      } else if (parentId === holderId) {
        isDangling = true;
        danglingReason = 'Fragment view still under fragmentHolder (not attached to row container)';
      }
      rows.push({
        id: sgId,
        styleKey: frag.styleKey,
        parentId,
        parentSubtype,
        parentIsHolder,
        _hid,
        isDangling,
        danglingReason: danglingReason || undefined,
      });
    }
    return rows;
  }

  /**
   * Creates a view from a fragment style definition.
   * @param fragmentStyle The fragment style.
   * @returns The created view group.
   */
  private createView(fragmentStyle: IFragmentStyle, effectStyleKeysById?: Record<string, string>): ISGNGroup {
    //FIXME: this should happen in the style parser
    //we potentially want to have a $isViewFragment flag to support this
    const children = fragmentStyle.views.base as JsonData[];
    if (!fragmentStyle.isResolutionApplied) {
      const scale = this.hosannaDevice.resolutionInfo.scale;
      const shapeGeometryById: JsonData = {};
      let hasUnresolvedShapes = false;

      // flat traversal of the whole child tree (no per-node function calls)
      const workList: JsonData[] = [];
      for (let i = 0; i < children.length; i++) {
        workList.push(children[i]);
      }
      for (let i = 0; i < workList.length; i++) {
        const child = workList[i];
        const nested = child.children as JsonData[] | undefined;
        if (Array.isArray(nested)) {
          for (let j = 0; j < nested.length; j++) {
            workList.push(nested[j]);
          }
        }
        if (typeof child.effectStyleKey === 'string') (fragmentStyle as unknown as JsonData).hsHasEffects = true;
        const fontKey = child.fontKey || child.fontStyleKey;
        if (fontKey) {
          const font = this.fontManager.getFontWithKey(fontKey as string);
          child.font = font;
        }
        if (__ROKU__) {
          // Roku MaskGroup sizes are output-resolution pixels; other bridges use design points.
          const maskSize = child.maskSize as [number, number] | undefined;
          if (maskSize) {
            child.maskSize = [maskSize[0] * scale, maskSize[1] * scale];
          }
        }
        if (typeof child.shapeStyle === 'string' && child.shapeStyle) {
          this.resolveShapeStyleMask(child, scale);
        }
        const subType = typeof child.subType === 'string' ? child.subType.toLowerCase() : '';
        if (__ROKU__) {
          if (typeof child.text === 'string' && needsRokuRtlTransform(child.text)) {
            child.text = shapeFragmentNodeText(subType, child.text, this.appConfig);
          }
        }
        if (subType === 'hs_shape') {
          if (__ROKU__) {
            const bindings = (fragmentStyle as unknown as JsonData)._dataMap as IViewFragmentDataMap | undefined;
            const id = child.id as string;
            if (!child.shapeStyleKey && (bindings?.data[id]?.shapeStyleKey || bindings?.fn[id]?.shapeStyleKey)) {
              shapeGeometryById[id] = {
                width: typeof child.width === 'number' ? child.width : 0,
                height: typeof child.height === 'number' ? child.height : 0,
                translation: Array.isArray(child.translation) ? child.translation : [0, 0],
              };
              child.subType = 'Poster';
              child.uri = '';
              delete child.shapeStyleKey;
              continue;
            }
          }
          if (!this.resolveShapeChild(child, shapeGeometryById)) {
            hasUnresolvedShapes = true;
          }
        }
      }

      (fragmentStyle as unknown as JsonData).hsShapeGeometryById = shapeGeometryById;
      (fragmentStyle as unknown as JsonData).hsShapesUnresolved = hasUnresolvedShapes;
      fragmentStyle.isResolutionApplied = true;
    } else if ((fragmentStyle as unknown as JsonData).hsShapesUnresolved === true) {
      this.retryUnresolvedShapeChildren(fragmentStyle, children);
    }

    const updateStyle: JsonData = {
      children: (fragmentStyle as unknown as JsonData).hsHasEffects ? this.prepareEffectChildren(children) : children,
      translation: [-5000, -5000],
    };
    // const view = scene.createChild('Group');
    const view = CreateObject<ISGNGroup>('roSGNode', 'Group');
    let childCountBefore = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      childCountBefore = scrollJankChildCount(this.fragmentHolder);
    }
    this.fragmentHolder.appendChild(view);
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('add-sg-node', `source=ViewFragmentProvider.createView parentId=${scrollJankNodeId(this.fragmentHolder)} childId=${scrollJankNodeId(view)} reason=fragment-create childCountBefore=${childCountBefore} childCountAfter=${scrollJankChildCount(this.fragmentHolder)}`);
    }
    // console.info('CREATE VIEW: UPDATING ', JSON.stringify(updateStyle));
    view.update(updateStyle, true);
    if ((fragmentStyle as unknown as JsonData).hsHasEffects) {
      this.applyInitialEffects(view, children, effectStyleKeysById ?? {});
    }
    return view;
  }

  private prepareEffectChildren(children: JsonData[]): JsonData[] {
    const result: JsonData[] = [];
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const fields = { ...child };
      delete fields.effectStyleKey;
      if (typeof child.effectStyleKey === 'string') delete fields.uri;
      if (Array.isArray(child.children)) fields.children = this.prepareEffectChildren(child.children as JsonData[]);
      result.push(fields);
    }
    return result;
  }

  private applyInitialEffects(parent: ISGNGroup, children: JsonData[], effectStyleKeysById: Record<string, string>): void {
    const nodes: ISGNNode[] = parent.getChildren(-1, 0);
    for (let index = 0; index < children.length; index++) {
      const fields = children[index];
      const node = nodes[index];
      if (!node) continue;
      if (typeof fields.effectStyleKey === 'string') {
        if (typeof fields.id === 'string' && fields.effectStyleKey) effectStyleKeysById[fields.id] = fields.effectStyleKey;
        applyEffectStyle(node, this.appConfig, fields.effectStyleKey);
        if (typeof fields.uri === 'string') node.setField('uri', fields.uri);
      }
      if (Array.isArray(fields.children)) this.applyInitialEffects(node as ISGNGroup, fields.children as JsonData[], effectStyleKeysById);
    }
  }

  /**
   * Resolves a mask child's `shapeStyle` against theme.compiledShapes. On
   * Roku the field is swizzled to `maskUri` (the style's launch-compiled
   * flat mask image) and, when the fragment declares no maskSize, the mask
   * is sized to the child rect — matching the native fallback; the SG
   * MaskGroup scales the bitmap to maskSize. On other platforms the child
   * is left untouched — the bridge MaskGroup resolves its own shapeStyle
   * when rendering.
   */
  private resolveShapeStyleMask(child: JsonData, scale: number): void {
    if (!__ROKU__) {
      return;
    }
    const shapeStyle = child.shapeStyle as string;
    const compiled = this.appConfig.get<CompiledShapeRoku>(getCompiledShapeKey(shapeStyle));
    if (!compiled || typeof compiled.uri !== 'string') {
      console.warn(`[ViewFragmentProvider] No compiled shape for '${shapeStyle}' - was loadShapes() run?`);
      return;
    }
    if (typeof compiled.maskUri !== 'string') {
      console.warn(`[ViewFragmentProvider] shape style '${shapeStyle}' has no compiled mask image - declare mask: true (and width/height) on theme.shapes.${shapeStyle}`);
      return;
    }
    delete child.shapeStyle;
    child.maskUri = compiled.maskUri;
    if (child.maskSize === undefined) {
      const width = typeof child.width === 'number' ? child.width : 0;
      const height = typeof child.height === 'number' ? child.height : 0;
      if (width > 0 && height > 0) {
        // The declared-maskSize scaling in the traversal already ran, so
        // this default scales itself.
        child.maskSize = [width * scale, height * scale];
      }
    }
  }

  /**
   * Re-attempts hs_shape resolution for a fragment style whose first
   * hydration ran before theme.compiledShapes contained every referenced
   * style (loadShapes() not yet run, or a config reload wiped the compiled
   * branch). Fonts and maskSize scaling are not re-applied.
   */
  private retryUnresolvedShapeChildren(fragmentStyle: IFragmentStyle, children: JsonData[]): void {
    if (!__ROKU__) {
      (fragmentStyle as unknown as JsonData).hsShapesUnresolved = false;
      return;
    }
    const style = fragmentStyle as unknown as JsonData;
    const shapeGeometryById = (style.hsShapeGeometryById ?? {}) as JsonData;
    let hasUnresolvedShapes = false;
    const workList: JsonData[] = [];
    for (let i = 0; i < children.length; i++) {
      workList.push(children[i]);
    }
    for (let i = 0; i < workList.length; i++) {
      const child = workList[i];
      const nested = child.children as JsonData[] | undefined;
      if (Array.isArray(nested)) {
        for (let j = 0; j < nested.length; j++) {
          workList.push(nested[j]);
        }
      }
      const subType = typeof child.subType === 'string' ? child.subType.toLowerCase() : '';
      if (subType === 'hs_shape') {
        if (!this.resolveShapeChild(child, shapeGeometryById)) {
          hasUnresolvedShapes = true;
        }
      }
    }
    style.hsShapeGeometryById = shapeGeometryById;
    style.hsShapesUnresolved = hasUnresolvedShapes;
  }

  /**
   * Resolves an hs_shape fragment child against theme.compiledShapes (see ShapeLoader).
   * On Roku the child JSON is rewritten in place to a Poster pointing at the
   * pre-generated nine-patch, with the compiled offsets played on top of the
   * child's translation and width/height. On other platforms the child is left
   * untouched — the HsShape node resolves its own shapeStyleKey when rendering.
   *
   * Returns false only when the style is not compiled yet (retryable on the
   * next fragment creation); malformed children are not retried.
   */
  private resolveShapeChild(child: JsonData, shapeGeometryById: JsonData): boolean {
    const shapeStyleKey = typeof child.shapeStyleKey === 'string' ? child.shapeStyleKey : '';
    if (!shapeStyleKey) {
      console.warn('[ViewFragmentProvider] hs_shape view is missing shapeStyleKey:', child.id);
      return true;
    }
    if (!__ROKU__) {
      return true;
    }
    const width = typeof child.width === 'number' ? child.width : 0;
    const height = typeof child.height === 'number' ? child.height : 0;
    const translation = Array.isArray(child.translation) ? child.translation as number[] : [0, 0];
    if (typeof child.id === 'string') {
      shapeGeometryById[child.id] = { width, height, translation, shapeStyleKey };
    }
    const posterFields = this.getCompiledShapePosterFields(shapeStyleKey, width, height, translation);
    if (!posterFields) {
      return false;
    }
    delete child.shapeStyleKey;
    for (const key in posterFields) {
      child[key] = posterFields[key];
    }
    return true;
  }

  private getCompiledShapePosterFields(shapeStyleKey: string, width: number, height: number, translation: number[]): JsonData | undefined {
    const compiled = this.appConfig.get<CompiledShapeRoku>(getCompiledShapeKey(shapeStyleKey));
    if (!compiled || typeof compiled.uri !== 'string') {
      console.warn(`[ViewFragmentProvider] No compiled shape for '${shapeStyleKey}' - was loadShapes() run?`);
      return undefined;
    }
    const posterWidth = width + compiled.sizeOffset[0];
    const posterHeight = height + compiled.sizeOffset[1];
    return {
      subType: 'Poster',
      uri: compiled.uri,
      width: posterWidth,
      height: posterHeight,
      loadWidth: posterWidth,
      loadHeight: posterHeight,
      loadDisplayMode: 'scaleToFill',
      translation: [translation[0] + compiled.translationOffset[0], translation[1] + compiled.translationOffset[1]],
    };
  }

  /**
   * Translates status-style updates targeting a Roku shape node (already
   * rendered as a Poster) into the equivalent Poster field updates. Status
   * width/height/translation are logical shape geometry, so the compiled
   * shape offsets are played on top of them, exactly like the base geometry
   * was during fragment hydration. Handles both shapeStyleKey swaps and
   * geometry-only updates (which keep the shape style a previous status or
   * the base style applied).
   */
  private resolveShapeStatusFields(nodeId: string, fields: JsonData, viewFragment: IViewFragment): JsonData {
    if (!__ROKU__) {
      return fields;
    }
    const statusShapeStyleKey = typeof fields.shapeStyleKey === 'string' ? fields.shapeStyleKey : '';
    const fragmentStyle = this.appConfig.get<IFragmentStyle>(viewFragment.styleKey) as unknown as JsonData;
    const geometryById = fragmentStyle ? fragmentStyle.hsShapeGeometryById as JsonData | undefined : undefined;
    const geometry = geometryById ? geometryById[nodeId] as { width: number; height: number; translation: number[]; shapeStyleKey?: string } | undefined : undefined;
    if (!geometry) {
      if (statusShapeStyleKey) {
        console.warn(`[ViewFragmentProvider] No base shape geometry for '${nodeId}'; ignoring shapeStyleKey status update`);
      }
      return fields;
    }
    const updatesGeometry = typeof fields.width === 'number'
      || typeof fields.height === 'number'
      || Array.isArray(fields.translation);
    if (!statusShapeStyleKey && !updatesGeometry) {
      return fields;
    }
    const activeKeys = viewFragment.activeShapeStyleKeysById;
    const shapeStyleKey = statusShapeStyleKey
      || (activeKeys ? activeKeys[nodeId] : undefined)
      || geometry.shapeStyleKey;
    if (!shapeStyleKey) {
      return fields;
    }
    // Status styles override logical geometry explicitly. Otherwise retain this
    // instance's bound geometry; the shared style only knows the static defaults.
    const boundGeometry = viewFragment.rokuShapeDataGeometryById?.[nodeId];
    const width = typeof fields.width === 'number' ? fields.width : boundGeometry?.width ?? geometry.width;
    const height = typeof fields.height === 'number' ? fields.height : boundGeometry?.height ?? geometry.height;
    const translation = Array.isArray(fields.translation) ? fields.translation as number[] : boundGeometry?.translation ?? geometry.translation;
    const posterFields = this.getCompiledShapePosterFields(shapeStyleKey, width, height, translation);
    if (!posterFields) {
      return fields;
    }
    if (!viewFragment.activeShapeStyleKeysById) {
      viewFragment.activeShapeStyleKeysById = {};
    }
    viewFragment.activeShapeStyleKeysById[nodeId] = shapeStyleKey;
    if (viewFragment.rokuShapesById) {
      const compiled = this.appConfig.get<CompiledShapeRoku>(getCompiledShapeKey(shapeStyleKey));
      if (compiled) {
        viewFragment.rokuShapesById[nodeId] = compiled;
      }
    }
    const output: JsonData = {};
    for (const key in fields) {
      if (key !== 'shapeStyleKey') {
        output[key] = fields[key];
      }
    }
    for (const key in posterFields) {
      if (key !== 'subType') {
        output[key] = posterFields[key];
      }
    }
    return output;
  }

  getUniqueSGId(): string {
    this.uniqueSGId++;
    return `fv_${this.uniqueSGId}`;
  }

  /**
   * Applies a view status (e.g., focused, normal) to a fragment.
   * @param viewFragment The fragment to update.
   * @param status The view status.
   */
  public applyViewStatus(viewFragment: IViewFragment, status: ViewStatus) {
    const style = this.appConfig.get<IFragmentStyle>(viewFragment.styleKey);
    const statusStyle = status === ViewStatus.None ? undefined : style?.views?.[status];
    const overridesProgress = viewFragment.focusStyleTracks !== undefined && statusOverridesFragmentFocusStyle(status);
    if (overridesProgress) {
      applyFragmentFocusStyle(viewFragment, 0, ViewStatus.Normal);
    }
    viewFragment.viewStatus = status;
    if (statusStyle) {
      for (const key in statusStyle) {
        //TODO use the datamap dictionary for this
        const node = viewFragment.viewsById![key];
        if (node) {
          applyFragmentStatusNodeUpdate(
            node,
            key,
            this.resolveShapeStatusFields(key, substituteComputedReferences(statusStyle[key], viewFragment.computedValues) as JsonData, viewFragment),
            viewFragment,
            this.appConfig,
          );
        } else {
          // If the node is not found in viewsById, try to find it under the fragment root (legacy lookup).
          // dataMapViewsById holds constraint/computed targets too; applyDataMap only walks data/fn-bound ids (FragmentUtils).
          const node = findNode(viewFragment.view, key);
          if (node) {
            applyFragmentStatusNodeUpdate(
              node,
              key,
              this.resolveShapeStatusFields(key, substituteComputedReferences(statusStyle[key], viewFragment.computedValues) as JsonData, viewFragment),
              viewFragment,
              this.appConfig,
            );
          }
        }
      }
    }
    if (viewFragment.focusStyleTracks && !overridesProgress) applyFragmentFocusStyle(viewFragment);
    viewFragment.refreshEffectStyles?.(true);
  }

  /**
   * Gets counts of all, available, and created fragments by style key.
   * @returns The fragment counts.
   */
  getFragmentCounts(): IViewFragmentCounts {
    const total = Object.keys(this.allFragmentsById).length;
    const availableFragmentsById: Record<string, number> = {};
    const createdFragmentsById: Record<string, number> = {};

    for (const key in this.availableFragmentsavailableFragmentsById) {
      availableFragmentsById[key] = this.availableFragmentsavailableFragmentsById[key].length;
    }

    for (const key in this.allFragmentsById) {
      const fragment = this.allFragmentsById[key];
      if (!createdFragmentsById[fragment.styleKey]) {
        createdFragmentsById[fragment.styleKey] = 0;
      }
      createdFragmentsById[fragment.styleKey]++;
    }

    return { total, availableFragmentsById, createdFragmentsById };
  }

  /**
   * Generates a unique fragment ID.
   * @returns The unique fragment ID string.
   */
  private generateUniqueId(): string {
    this.fragmentId++;
    return 'fragment_' + this.fragmentId;
  }

  /**
   * Registers a callback handler by type and name.
   * @param type - The callback type (e.g., OnMount).
   * @param name - The name used in style JSON.
   * @param handler - The function implementation.
   */
  registerViewFragmentCallback<T extends ViewFragmentCallbackHandler | ISpecificViewFragmentCallbackHandler | ViewFragmentFocusPercentCallbackHandler>(callbackType: ViewFragmentCallbackType, name: string, handler: T): void {
    if (!this.callbackRegistry[callbackType]) {
      this.callbackRegistry[callbackType] = {};
    }
    this.callbackRegistry[callbackType]![name] = handler;
    console.debug(`Registered callback: ${callbackType}.${name}`);
  }
}
