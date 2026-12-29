import type { SuspendedPoster } from '../../lib/PosterRecovery';
import type { FragmentFocusStyleTracks } from '../../lib/FragmentFocusStyle';
import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IResolutionInfo } from '@hs-src/hosanna-bridge-core/device-api';
import { ISGNGroup, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ICollectionViewCell, ICollectionViewCellSettings, ICollectionViewDataSourceRow, ICollectionViewRowSettings } from '@hs-src/hosanna-list/CollectionViewAPI';
import { JsonData } from '../../async/AsyncApi';
import { createOperationResult, OperationReason, IOperationResult, ViewStatus, IAppPerformanceSettingsJSON } from '../../hosanna-api';
import { clearFragmentConstraintLayoutCache } from '../../lib/FragmentConstraintLayoutCache';
import { applyConstraintSplitToDataMap } from '../../lib/fragment-constraint-datamap-split';
import { getPath } from '../../lib/FragmentUtils';
import type { CompiledShapeRoku } from '../../lib/shapes/ShapeTypes';
import { IHosannaView, ViewState } from './view-api';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
import { parseConstraintArg, ParsedConstraintOptions, safeParseFloat, splitConstraintArgs } from './utils';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
import { LocaleChangeEvent, LocaleChangeHandler, LocaleSettings, LogicalHorizontalAlignment, ReadingDirection } from '../../lib/locale';
import type { AppConfigAssetBundles } from '../../lib/AppConfigAssetBundles';
import type { CompiledShape, ShapeStyleEntry } from '../../lib/shapes/ShapeTypes';

export type ThemeFontDelivery = 'embedded' | 'bundled';
export interface ThemeFontObject {
  uri: string;
  size: number;
  delivery?: ThemeFontDelivery;
}
export type ThemeFontValue = string | ThemeFontObject;

export type IAppConfigStyle = {
  [key: string]: IStyle | IAppPerformanceSettingsJSON | INodePoolPristineDefaults;
  translations?: {
    [key: string]: IStyleDictionary;
  };
  /** Optional locale metadata; language tags fall back to standard RTL language defaults. */
  locales?: {
    [key: string]: LocaleSettings;
  };
  theme?: {
    fonts?: {
      [key: string]: ThemeFontValue;
    };
    colors?: {
      [key: string]: string;
    };
    shapes?: Record<string, ShapeStyleEntry>;
    compiledShapes?: Record<string, CompiledShape>;
  };
  assetBundles?: AppConfigAssetBundles;
  controls?: {
    [key: string]: IStatefulStyle;
  };
  performance?: IAppPerformanceSettingsJSON;
  classMap?: {
    [key: string]: string;
  };
  row?: { [key: string]: ICollectionViewRowSettings };
  cell?: { [key: string]: ICollectionViewCellSettings };
  /**
   * Pristine default field values that NodePool replays on every `get()` via
   * `node.update(...)` so pooled SG nodes start clean for the next owner.
   *
   * Required because Roku's native "pristine" state for several SG fields
   * (e.g. `clippingRect`) cannot round-trip through read-and-replay — any
   * write activates the field and a zero-size value clips the node. See
   * `node-pool-pristine-schema.ts` for the list of required buckets/fields.
   */
  nodePoolPristineDefaults?: INodePoolPristineDefaults;
}
export type ViewFragmentCallbackHandler = (
  host: ICollectionViewCell | IHosannaView<ViewState>,
  viewFragment: IViewFragment,
  data: JsonData,
  viewStatus: ViewStatus,
  field?: string,
  args?: unknown[],
) => void;

/** CollectionView presentation callback; receives a normalized focus value without rebinding content. */
export type ViewFragmentFocusPercentCallbackHandler = (
  viewFragment: IViewFragment,
  percent: number,
) => void;

export type ISpecificViewFragmentCallbackHandler = (
  data: JsonData,
  view: ISGNNode,
  field: string,
  args: unknown[],
) => unknown;

export enum ViewFragmentCallbackType {
  OnMount = 'onMount',
  OnUnmount = 'onUnmount',
  OnApplyViewStatus = 'onApplyViewStatus',
  OnDataChange = 'onDataChange',
  OnSpecificViewDataChange = 'onSpecificViewDataChange',
  OnFocusPercentChanged = 'onFocusPercentChanged',
  OnRowFocusPercentChanged = 'onRowFocusPercentChanged',
}

export interface IViewFragmentCallbackMap {
  onMount?: ViewFragmentCallbackHandler[];
  onUnmount?: ViewFragmentCallbackHandler[];
  onApplyViewStatus?: ViewFragmentCallbackHandler[];
  onDataChange?: ViewFragmentCallbackHandler[];
  onSpecificViewDataChange?: ISpecificViewFragmentCallbackHandler[];
  onFocusPercentChanged?: ViewFragmentFocusPercentCallbackHandler[];
  onRowFocusPercentChanged?: ViewFragmentFocusPercentCallbackHandler[];
}

export type FragmentCallbackEntry = string | AsyncFunctionPointer<ViewFragmentCallbackHandler>;
export type SpecificFragmentCallbackEntry = string | AsyncFunctionPointer<ISpecificViewFragmentCallbackHandler>;
export type FocusPercentFragmentCallbackEntry = string | AsyncFunctionPointer<ViewFragmentFocusPercentCallbackHandler>;

export interface IViewFragmentCallbackNameMap {
  onMount?: FragmentCallbackEntry[];
  onUnmount?: FragmentCallbackEntry[];
  onApplyViewStatus?: FragmentCallbackEntry[];
  onDataChange?: FragmentCallbackEntry[];
  onSpecificViewDataChange?: SpecificFragmentCallbackEntry[];
  onFocusPercentChanged?: FocusPercentFragmentCallbackEntry[];
  onRowFocusPercentChanged?: FocusPercentFragmentCallbackEntry[];
}

export interface IParsedFunctionMapping {
  funcName: string;
  args: unknown[];
}

/**
 * The `IViewFragment` interface represents a view fragment that can be used to create cells and other views.
 * This is the rehydrated version of a view fragment, containing all necessary data to render the view, including styles and data, which come from the IFragmentStyle stored in the  style registry.
 */
export interface IViewFragment {
  /** Roku shape artifacts for translating data-bound logical geometry to Poster geometry. */
  rokuShapesById?: Record<string, CompiledShapeRoku>;
  /** Roku: last data/function-bound logical geometry, before compiled outsets or status overrides. */
  rokuShapeDataGeometryById?: Record<string, { width?: number; height?: number; translation?: number[] }>;
  $supportsDataMap?: boolean;
  id: string;
  styleKey: string;
  view: ISGNGroup;
  viewStatus: ViewStatus;
  /** CollectionView-owned item focus from 0 to 1; present only for an opted-in cell fragment. */
  focusPercent?: number;
  /** CollectionView-owned row focus from 0 to 1; present only for an opted-in cell or header fragment. */
  rowFocusPercent?: number;
  /** Compiled presentation fields for an opted-in fragment. */
  focusStyleTracks?: FragmentFocusStyleTracks;
  dataMap: IViewFragmentDataMap;
  /** Shared from the provider's resolved-style cache; avoids rebuilding the data/fn binding-id set per fragment and bind. */
  dataMapBindingViewIds?: string[];
  computedValues?: Record<string, ComputedValue>;
  dataMapViewsById?: { [key: string]: ISGNNode };
  callbacks?: IViewFragmentCallbackMap;
  specificViewCallbacks?: { [key: string]: ISpecificViewFragmentCallbackHandler };
  viewsById: { [key: string]: ISGNNode };
  /** Populated by ViewFragmentProvider when constraints exist; skips repeated ref parsing in hot passes. */
  compiledConstraintPlan?: ICompiledConstraintPlan;
  compiledStaticConstraintPlan?: ICompiledConstraintPlan;
  compiledDynamicConstraintPlan?: ICompiledConstraintPlan;
  /** Skips layout replay when the pooled instance already has geometry for this cache key. */
  lastAppliedLayoutCacheKey?: string;
  constraintLayoutBindingSignature?: string;
  /** Roku: shape style currently rendered by each shape Poster node, set by status updates that swap shapeStyleKey. */
  activeShapeStyleKeysById?: Record<string, string>;
  applyEffectStyle?: (nodeId: string, effectStyleKey: string | undefined) => void;
  /** Framework layout passes may reuse unchanged styles. Explicit refreshes also reset manual field edits. */
  refreshEffectStyles?: (reuseUnchanged?: boolean) => void;
  /** Roku shape bindings update compiled Posters through the fragment provider. */
  applyShapeStyle?: (nodeId: string, shapeStyleKey: string) => void;
  /** Roku: true when this instance was built before its hs_shape styles compiled, so it must be rebuilt (not reused) once they do. */
  hsShapesUnresolved?: boolean;
  /** Style/locale revision at which this pooled fragment's SG tree was created. */
  styleLayoutRevision?: number;
  /** Cached Poster nodes and their static base/normal URIs for fast texture cleanup on release/eviction. */
  posterResetEntries?: Array<{ poster: ISGNNode; staticUri: string; staticLoadingBitmapUri: string; staticFailedBitmapUri: string }>;
  /** Poster bindings retained across Roku suspend, valid only for the current binding. */
  suspendedPosters?: SuspendedPoster[];
  /** True when memory-pressure texture eviction cleared static poster URIs on an idle pooled fragment. */
  staticPostersEvicted?: boolean;
  /** Resolved configuration used to build this fragment's nodes and tracks. */
  resolvedStyleGeneration?: number;
}

export function isFragmentStyleStale(fragment: IViewFragment, config: IAppConfig): boolean {
  if (fragment.styleLayoutRevision !== undefined && fragment.styleLayoutRevision !== config.getStyleLayoutRevision()) return true;
  return fragment.resolvedStyleGeneration !== undefined
    && fragment.resolvedStyleGeneration !== config.getResolvedStyleGeneration(fragment.styleKey);
}

export interface IFragmentChildViewStyle {
  [key: string]: unknown;
}

/**
 * The `IFragmentStyle` interface represents a style for a view fragment.
 * This is how the style is stored in the style registry.
 */
export interface IFragmentFocusAnimation {
  progress: 'focusPercent' | 'rowFocusPercent';
  properties: Record<string, string[]>;
}

export interface IFragmentStyle {
  hsShapeGeometryById?: Record<string, unknown>;
  isResolutionApplied?: boolean;
  $supportsDataMap?: boolean;
  id?: string;
  views: {
    base: IFragmentChildViewStyle[];
    normal: IFragmentChildViewStyle;
    focused?: IFragmentChildViewStyle;
    focusFootprint?: IFragmentChildViewStyle;
    interacted?: IFragmentChildViewStyle;
    disabled?: IFragmentChildViewStyle;
    error?: IFragmentChildViewStyle;
    selected?: IFragmentChildViewStyle;
    focusSelected?: IFragmentChildViewStyle;
  };
  /** Interpolate named child fields between the existing status styles using CollectionView progress. */
  animated?: IFragmentFocusAnimation | IFragmentFocusAnimation[];
  dataMap?: IViewFragmentDataMap;
  callbacks?: IViewFragmentCallbackNameMap;
}

/**
 * The `IViewFragmentStyle` interface represents the style for a view fragment of BaseViewFragmentView.
 * This extends the base fragment style with additional properties specific to view fragments.
 */
export interface IViewFragmentStyle extends IFragmentStyle {
  width: number;
  height: number;
  /**
   * Opt-in for styles whose constraint results are stable for a given
   * style/cell-size/status/computed tuple. CollectionView cells can reuse the
   * cached writes across fragment instances instead of resolving every rule.
   */
  cacheFragmentConstraintLayout?: boolean;
  /**
   * `full` (default): cache key includes computed signature.
   * `geometry`: cache key uses style/size/focus only — safe when computed values do not affect layout.
   */
  cacheFragmentConstraintLayoutKeyMode?: 'full' | 'geometry';
  /**
   * After data map + constraints, measure this subview id and set the fragment host height to its bottom edge,
   * then apply constraints again (so rules anchored to `cell` bottom, e.g. border FillY, match content).
   */
  contentHeightAnchorViewId?: string;
}

export interface IViewFragmentDataMap {
  view: { [key: string]: IStyleDictionary }; // Not implemented yet - things like cell size, screen size, etc?
  data: { [key: string]: IStyleDictionary }; // This is mapping to content
  fn: { [key: string]: IStyleDictionary }; // Custom functions - not implemented yet
  constraints?: IConstraintRule[];
  /** Rules whose args contain no computed references; may be layout-cached per geometry key. */
  staticConstraints?: IConstraintRule[];
  /** Rules with computed args; re-applied each bind. */
  dynamicConstraints?: IConstraintRule[];
  computed?: IComputedVariable[];
}

export type IStyleDictionary = { [key: string]: unknown };

export enum ComputedFunctionName {
  Compare = 'compare',
  Select = 'select',
  Clamp = 'clamp',
  Min = 'min',
  Max = 'max',
  Multiply = 'multiply',
  Add = 'add',
  Subtract = 'subtract',
  Divide = 'divide',
}

export type ComputedValue = number | string | boolean;

export interface IComputedVariable {
  name: string;
  fn: ComputedFunctionName | `${ComputedFunctionName}`;
  args: ComputedValue[];
}

export enum ConstraintProperty {
  X = 'x',
  Y = 'y',
  Width = 'width',
  Height = 'height',
}

export enum ConstraintFunctionName {
  Pin = 'pin',
  FillX = 'fillX',
  FillY = 'fillY',
  Inset = 'inset',
  AspectRatio = 'aspectRatio',
  MatchSize = 'matchSize',
  MatchFrame = 'matchFrame',
}

export enum ConstraintEdge {
  Left = 'left',
  Right = 'right',
  Start = 'start',
  End = 'end',
  Top = 'top',
  Bottom = 'bottom',
  CenterX = 'centerX',
  CenterY = 'centerY',
  Width = 'width',
  Height = 'height',
  X = 'x',
  Y = 'y',
}

export enum ConstraintAspectRatioSourceDimension {
  Width = 'width',
  Height = 'height',
}

export interface IConstraintRule {
  viewId: string;
  property: ConstraintProperty | `${ConstraintProperty}`;
  fn: ConstraintFunctionName | `${ConstraintFunctionName}`;
  args: Array<number | string>;
  options?: IConstraintRuleOptions;
}

export interface IConstraintRuleOptions {
  priority?: number;
  min?: number;
  max?: number;
}

/** Bounds anchor after splitting dotted refs (`poster.right` → view id `poster`). */
export type ICompiledRef = { kind: 'cell' } | { kind: 'view'; id: string };
export type ICompiledConstraintNumberArg = number | { computed: string };

export const enum CompiledConstraintOpKind {
  Pin = 1,
  FillX = 2,
  FillY = 3,
  Inset = 4,
  AspectRatio = 5,
  MatchSize = 6,
  MatchFrame = 7,
  FillFrame = 8,
}

export interface ICompiledConstraintOps {
  pin?: { targetRef: ICompiledRef; sourceEdge?: ConstraintEdge; targetEdge?: ConstraintEdge };
  fillX?: {
    leftRef: ICompiledRef;
    rightRef: ICompiledRef;
    leftEdge?: ConstraintEdge;
    rightEdge?: ConstraintEdge;
  };
  fillY?: {
    topRef: ICompiledRef;
    bottomRef: ICompiledRef;
    topEdge?: ConstraintEdge;
    bottomEdge?: ConstraintEdge;
  };
  inset?: { ref: ICompiledRef };
  matchSize?: { ref: ICompiledRef };
  matchFrame?: { ref: ICompiledRef };
}

export interface ICompactCompiledConstraintOp {
  kind: CompiledConstraintOpKind;
  viewId: string;
  fn: ConstraintFunctionName | `${ConstraintFunctionName}`;
  property: ConstraintProperty | `${ConstraintProperty}`;
  targetRef?: ICompiledRef;
  leftRef?: ICompiledRef;
  rightRef?: ICompiledRef;
  topRef?: ICompiledRef;
  bottomRef?: ICompiledRef;
  ref?: ICompiledRef;
  sourceEdge?: ConstraintEdge;
  targetEdge?: ConstraintEdge;
  leftEdge?: ConstraintEdge;
  rightEdge?: ConstraintEdge;
  topEdge?: ConstraintEdge;
  bottomEdge?: ConstraintEdge;
  sourceDimension?: ConstraintAspectRatioSourceDimension | `${ConstraintAspectRatioSourceDimension}`;
  n0?: ICompiledConstraintNumberArg;
  n1?: ICompiledConstraintNumberArg;
  n2?: ICompiledConstraintNumberArg;
  n3?: ICompiledConstraintNumberArg;
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  widthMin?: number;
  widthMax?: number;
  heightMin?: number;
  heightMax?: number;
}

/** Built when the fragment is created; skips repeated string ref parsing in constraint passes. */
export interface ICompiledConstraintPlan {
  ops: ICompiledConstraintOps[];
  compactOps?: ICompactCompiledConstraintOp[];
}

/**
 * Wildcard bucket key in `nodePoolPristineDefaults` — defaults under this key
 * apply to every pooled SG subtype. Subtype-specific buckets (e.g. 'Poster',
 * 'Video') override or extend the wildcard for that subtype.
 */
export const NODE_POOL_PRISTINE_DEFAULTS_WILDCARD = '*';

/**
 * App-config section that supplies pristine default field values for pooled
 * SG nodes. NodePool merges `section['*']` with `section[<subtype>]` (subtype
 * wins) into the per-subtype pristine snapshot and replays the merged snapshot
 * via `node.update(...)` on every `get()`.
 *
 * - Required: the `'*'` (wildcard) bucket, including at least the fields
 *   listed in `NODE_POOL_PRISTINE_REQUIRED['*']` (see
 *   `node-pool-pristine-schema.ts`).
 * - Optional: per-subtype buckets keyed by SG subtype name (`'Poster'`,
 *   `'Video'`, ...). A required-subtype bucket appears in
 *   `NODE_POOL_PRISTINE_REQUIRED` and is enforced by the validator.
 * - Cross-subtype safety: NodePool only writes a configured field when the
 *   field is present in `node.Keys()` — so stray keys in a subtype bucket
 *   cannot pollute unrelated subtypes.
 */
export interface INodePoolPristineDefaults {
  /** Defaults applied to every pooled SG subtype. */
  '*': IStyleDictionary;
  /** Optional per-subtype overrides/extensions (keyed by SG subtype name). */
  [subtype: string]: IStyleDictionary;
}

export type IStyle =
  | string
  | number
  | unknown[]
  | null
  | undefined
  | IStatefulStyle
  | IStyleDictionary;


/** Provisional focus-transition descriptor; endpoint values stay in the status styles. */
export interface IViewStyleAnimation {
  properties: string[];
  focusInMs: number;
  focusOutMs: number;
}

export interface IStatefulStyle {
  none?: IStyleDictionary;
  normal: IStyleDictionary;
  focused?: IStyleDictionary;
  selected?: IStyleDictionary;
  error?: IStyleDictionary;
  disabled?: IStyleDictionary;
  focuseeSelected?: IStyleDictionary;
  focusSelected?: IStyleDictionary;
  animated?: IViewStyleAnimation;
}

export interface IFunctionMapping {
  func: ISpecificViewFragmentCallbackHandler | undefined;
  args: unknown[];
  field: string;
}

/**
 * The `IAppConfig` interface provides access to application configuration data loaded from `app.config.json` files.
 * These configuration files are used by Hosanna UI apps to control styling, text, services, and behavior settings.
 * Configurations can be loaded from local files or remote services, allowing for dynamic app customization
 * and theming without requiring code changes.
 *
 * The interface supports:
 * - Hierarchical style inheritance and resolution
 * - Dynamic data binding with `${data.key}` syntax
 * - Internationalization and locale management
 * - Style merging and caching for performance
 */
export interface IAppConfig {
  /**
   * Sets the initial JSON with all configuration, clearing any cached configurations.
   * @param json - The JSON containing all configuration.
   */
  setConfig(json: { [key: string]: IStyle }): void;

  /**
   * Sets a single configuration entry in the registry, with an option to merge with existing configurations.
   * @param key - The unique identifier for the configuration.
   * @param config - The configuration data to be set.
   * @param merge - If true, merges with an existing configuration.
   */
  set(key: string, config: IStyle, merge?: boolean): void;

  /**
   * Updates a single branch inside the configuration tree and invalidates cached
   * resolved styles for that branch only.
   */
  updateBranch(key: string, config: IStyle, options?: { merge?: boolean; invalidateCache?: boolean }): void;

  /**
   * Invalidates cached resolved styles for a branch and its descendants without
   * clearing unrelated resolved-style cache entries.
   */
  invalidateCacheForBranch(key: string): void;

  /**
   * Retrieves a configuration by its key, resolving nested references as needed.
   * @param key - The key for the configuration to retrieve.
   * @param defaultValue - The value returned when the configuration is missing.
   * @returns The resolved configuration.
   */
  get<T = IStyle>(key: string): T | undefined;
  get<T>(key: string, defaultValue: T): T;

  /**
   * Returns the generation of the resolved style currently cached at `key`.
   * A newly resolved style receives a new generation even when a targeted
   * invalidation does not advance the global layout revision.
   */
  getResolvedStyleGeneration(key: string): number;

  /**
   * Resolves the configuration for a given row, applying any overrides.
   * @param row - The row for which to resolve the configuration.
   */
  resolveRowStyle(row: ICollectionViewDataSourceRow): IOperationResult;

  /**
   * Gets a translation for the given key.
   * @param key - The translation key.
   * @returns The translated string.
   */
  translate(key: string): string;

  /**
   * Sets the current language/locale for translations.
   * @param languageCode - The language code to set.
   * @param sectionKey - The section key for translations (optional).
   */
  setLocale(languageCode: string, sectionKey?: string): void;

  /** Returns the active BCP-47 language tag. */
  getLocale(): string;

  /** Returns the physical reading direction resolved for the active locale. */
  getReadingDirection(): ReadingDirection;

  /** Subscribes to successful locale changes and returns a removable subscription id. */
  subscribeLocaleChanges(handler: LocaleChangeHandler): number;

  /** Removes a locale-change subscription. */
  unsubscribeLocaleChanges(subscriptionId: number): void;

  /**
   * Clears resolved-style cache and process-local fragment constraint layout cache
   * (`clearFragmentConstraintLayoutCache` from `FragmentConstraintLayoutCache.ts`), so constraint replay keys cannot outlive style reloads.
   */
  resetCache(): void;

  /**
   * Configures the app config, setting up necessary resolution information.
   * This method is called by the framework to initialize the config with device-specific settings.
   */
  configure(): void;

  /**
   * Indicates whether `setConfig(...)` has been called with app configuration data.
   */
  isLoaded(): boolean;

  /**
   * Monotonic epoch bumped whenever resolved styles or constraint layout validity may change
   * (`setConfig`, `set`, `resetCache`). Included in fragment constraint layout cache keys.
   */
  getStyleLayoutRevision(): number;

  setBounds?(bounds: { maxEntries?: number }): void;
  getBounds?(): { maxEntries: number };
  trim?(maxEntries?: number): number;
  clear?(): number;
}


interface CachedStyleLink {
  previous?: string;
  next?: string;
}

/**
 * The `AppConfig` class implements the IAppConfig interface and provides the core functionality for managing
 * application configuration data loaded from `app.config.json` files. These configuration files contain
 * styling information, text strings, service endpoints, and behavioral settings that control how Hosanna UI
 * applications look and behave.
 *
 * Configurations can be loaded from:
 * - Local `app.config.json` files bundled with the app
 * - Remote services via HTTP/HTTPS endpoints for dynamic theming and A/B testing
 * - Multiple sources that are merged together for layered configuration management
 *
 * Key features:
 * - Automatic resolution of style inheritance using `$extends` syntax
 * - Dynamic data binding with `${data.key}` expressions that map to runtime data
 * - Resolution-aware styling with automatic FHD/SD scaling
 * - Internationalization support with locale switching
 * - Performance optimization through style caching and lazy resolution
 * - Circular reference detection to prevent infinite loops
 */
export class AppConfig implements IAppConfig {
  // Reuse compiled patterns across style values. Only replace() uses a global pattern.
  private static readonly CONSTRAINT_BINDING = /^\s*\{\{\s*constraint\.[\s\S]+\}\}\s*$/;
  private static readonly COMPUTED_REFERENCE = /^computed\.[A-Za-z_][A-Za-z0-9_.-]*$/;
  private static readonly LOCALIZABLE_URL = /^(pkg:|https?:\/\/|\/\/|\/)/i;
  private static readonly LOCALE_TOKEN = /@locale/g;

  private static readonly VALID_CONSTRAINT_EDGES: Record<string, boolean> = {
    [ConstraintEdge.Left]: true,
    [ConstraintEdge.Right]: true,
    [ConstraintEdge.Top]: true,
    [ConstraintEdge.Bottom]: true,
    [ConstraintEdge.CenterX]: true,
    [ConstraintEdge.CenterY]: true,
    [ConstraintEdge.Start]: true,
    [ConstraintEdge.End]: true,
  };

  private styles: IStyleDictionary = {};
  private cachedStyles: { [key: string]: IStyle } = {};
  // Keep links as keys to avoid cyclic object references on Roku.
  private cachedStyleLinks: Record<string, CachedStyleLink> = {};
  private oldestStyleKey?: string;
  private newestStyleKey?: string;
  private cachedStyleCount = 0;
  private maxCachedStyles = 256;
  private resolvedStyleGenerationByKey: Record<string, number> = {};
  private resolvedStyleGenerationCounter = 0;
  /** Bumped with fragment constraint layout cache clear when style or active locale changes; see `getStyleLayoutRevision`. */
  private styleLayoutRevision = 0;
  private activeDataMap: IViewFragmentDataMap | null = null;
  private translations: IStyleDictionary = {};
  private currentLanguage: string = 'en';
  private currentReadingDirection = ReadingDirection.LeftToRight;
  private localeChangeHandlers: Record<string, LocaleChangeHandler> = {};
  private localeSubscriptionCounter = 0;
  private configLoaded = false;

  private resolutionInfo!: IResolutionInfo;
  private resolutionSuffix = 'fhd';

  constructor() {
    console.debug('Created AppConfig');
  }

  configure(): void {
    this.resolutionInfo = AppUtils.resolve<IHosannaDevice>('hosannaDevice')!.resolutionInfo;
    this.resolutionSuffix = this.resolutionInfo.suffix;
    console.info('AppConfig configured with resolution:', this.resolutionInfo);
  }

  public getStyleLayoutRevision(): number {
    return this.styleLayoutRevision;
  }

  /** Clears fragment constraint layout replay entries and advances the epoch used in cache keys. */
  private bumpStyleLayoutRevision(): void {
    clearFragmentConstraintLayoutCache();
    this.styleLayoutRevision++;
  }

  /**
   * Sets the initial JSON with all configurations, clearing any cached configurations.
   * @param json - The JSON containing all configurations.
   */
  public setConfig(json: IStyleDictionary) {
    if (!json || Object.keys(json).length === 0) {
      console.warn('Empty config JSON provided');
    }
    this.styles = json ?? {};
    this.currentReadingDirection = this.resolveReadingDirection(this.currentLanguage);
    const currentTranslations = (this.styles.translations as IStyleDictionary | undefined)?.[this.currentLanguage];
    if (currentTranslations !== undefined) {
      this.styles.locale = currentTranslations;
    }
    this.configLoaded = true;
    this.resetCache();
  }

  public isLoaded(): boolean {
    return this.configLoaded;
  }

  /**
   * Sets a single configuration entry in the registry, with an option to merge with existing configurations.
   * @param key - The unique identifier for the configuration.
   * @param config - The configuration data to be set.
   * @param merge - If true, merges with an existing configuration.
   */
  public set(key: string, config: IStyle, merge = true) {
    if (
      merge &&
      typeof this.styles[key] === 'object' &&
      config != null &&
      typeof config === 'object'
    ) {
      this.styles[key] = this.deepMerge(this.styles[key] as JsonData, config as JsonData);
    } else {
      this.styles[key] = config;
    }
    this.resetCache();
  }

  public updateBranch(
    key: string,
    config: IStyle,
    options: { merge?: boolean; invalidateCache?: boolean } = {}
  ): void {
    const merge = options.merge ?? true;
    const invalidateCache = options.invalidateCache ?? true;
    const currentValue = getPath(this.styles, key) as IStyle | undefined;
    const nextValue = merge && this.isMergeableObject(currentValue) && this.isMergeableObject(config)
      ? this.deepMerge(currentValue as JsonData, config as JsonData)
      : config;

    this.setPath(this.styles, key, nextValue);

    if (invalidateCache) {
      this.invalidateCacheForBranch(key);
    }
  }

  public invalidateCacheForBranch(key: string): void {
    if (!key || key.trim() === '') {
      return;
    }
    const branchKey = key.trim();
    const branchPrefix = `${branchKey}.`;
    const cachedKeys = Object.keys(this.cachedStyles);
    for (let i = 0; i < cachedKeys.length; i++) {
      const cachedKey = cachedKeys[i];
      if (
        cachedKey === branchKey ||
        cachedKey.startsWith(branchPrefix) ||
        branchKey.startsWith(`${cachedKey}.`)
      ) {
        delete this.cachedStyles[cachedKey];
        delete this.resolvedStyleGenerationByKey[cachedKey];
        const link = this.cachedStyleLinks[cachedKey];
        this.detachCachedStyle(link);
        delete this.cachedStyleLinks[cachedKey];
        this.cachedStyleCount--;
      }
    }
    const generationKeys = Object.keys(this.resolvedStyleGenerationByKey);
    for (let i = 0; i < generationKeys.length; i++) {
      const genKey = generationKeys[i];
      if (
        genKey === branchKey ||
        genKey.startsWith(branchPrefix) ||
        branchKey.startsWith(`${genKey}.`)
      ) {
        delete this.resolvedStyleGenerationByKey[genKey];
      }
    }
  }

  private isMergeableObject(value: unknown): value is JsonData {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private setPath(target: IStyleDictionary, key: string, value: IStyle): void {
    const rawParts = key.split('.');
    const parts: string[] = [];
    for (let i = 0; i < rawParts.length; i++) {
      if (rawParts[i]) {
        parts.push(rawParts[i]);
      }
    }
    if (parts.length === 0) {
      return;
    }

    let current: JsonData = target as JsonData;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      const existing = current[part];
      if (!this.isMergeableObject(existing)) {
        current[part] = {};
      }
      current = current[part] as JsonData;
    }
    current[parts[parts.length - 1]] = value;
  }

  /**
   * Retrieves a configuration by its key, resolving nested references as needed.
   * @param key - The key for the configuration to retrieve.
   * @param defaultValue - The value returned when the configuration is missing.
   * @returns The resolved configuration.
   */
  public get<T = IStyle>(key: string): T | undefined;
  public get<T>(key: string, defaultValue: T): T;
  public get<T = IStyle>(key: string, defaultValue?: T): T | undefined {
    const config = this.resolveConfig<T>(key);
    return config === undefined ? defaultValue : config;
  }

  /**
   * Resolves a configuration while carrying private circular-reference state.
   */
  private resolveConfig<T = IStyle>(key: string, seenStyles?: Record<string, boolean>): T | undefined {
    if (!key) {
      return undefined;
    }

    let config = this.cachedStyles[key];

    if (config !== undefined) {
      this.touchCachedStyleKey(key);
    } else {
      if (key.trim() === '') {
        return undefined;
      }
      config = this.parseStyle(key, seenStyles ?? {});
      if (config !== undefined) {
        this.setCachedStyleEntry(key, config);
        if (this.resolvedStyleGenerationByKey[key] === undefined) {
          this.resolvedStyleGenerationCounter++;
          this.resolvedStyleGenerationByKey[key] =
            this.resolvedStyleGenerationCounter;
        }
      } else if (this.styles[key] === null) {
        return null as T;
      } else {
        return undefined;
      }
    }

    return config as T;
  }

  public getResolvedStyleGeneration(key: string): number {
    return this.resolvedStyleGenerationByKey[key] ?? 0;
  }

  private parseStyle(key: string, seenStyles: { [key: string]: boolean }): IStyle {
    const style = getPath(this.styles, key);

    if (style !== undefined) {
      if (typeof style === 'object' && style !== null) {
        return this.resolveNestedStyles((style as JsonData), seenStyles);
      } else {
        return this.substituteLocaleInString(style as IStyle);
      }
    }
    return undefined;
  }

  private mapCounter = 0;
  /**
   * Resolves nested styles by handling `$extends` and `~reference` within the style.
   * @param style - The style object to resolve.
   * @returns The resolved style.
   */
  private resolveNestedStyles(style: IStyleDictionary | unknown[], seenStyles?: Record<string, boolean>, ownerId?: string): IStyle {
    // Native Roku lists can support array operations without having an object type tag.
    if (style === null) return style;
    if (typeof style === 'object') {
      if (!__ROKU__) {
        if (typeof (style as JsonData).subtype === 'function') return style;
      }
      const activeSeenStyles = seenStyles ?? {};
      if (Array.isArray(style)) {
        const resolvedArray = [];
        for (let i = 0; i < style.length; i++) {
          resolvedArray.push(
            this.resolveNestedStyleValue(style[i], undefined, '', activeSeenStyles, ownerId)
          );
        }
        return resolvedArray;
      } else {
        if (__ROKU__) {
          // Object.assign lowers to native Append on a fresh Roku dictionary.
          // Walk the copy in place so a callback can add an observe field during iteration.
          // Keep inheritance, data maps and special keys on the full path below.
          if (
            !('$extends' in style) &&
            !('$supportsDataMap' in style) &&
            !('_dataMap' in style) &&
            !('observe' in style) &&
            !Object.keys(style).includes('__proto__')
          ) {
            const result: IStyleDictionary = {};
            Object.assign(result, style);
            for (const field in result) {
              const item = result[field];
              const resolved = this.resolveNestedStyleValue(item, result, field, activeSeenStyles, ownerId);
              if (resolved !== null) {
                result[field] = resolved;
              } else if (item !== null) {
                delete result[field];
              }
            }
            return result;
          }
        }

        const resolvedStyle: IStyleDictionary = { ...style };

        // Handle $extends: copy base style properties
        if (style.$extends) {
          const baseKey = style.$extends as string;
          if (activeSeenStyles[baseKey] !== undefined) {
            console.warn('Circular reference detected on key: ', baseKey);
            return style;
          }
          activeSeenStyles[baseKey] = true;

          const baseStyle = this.resolveConfig(baseKey, activeSeenStyles);
          if (baseStyle) {
            const inherited = { ...baseStyle as JsonData };
            if (inherited._dataMap) {
              inherited._dataMap = this.copyFragmentBindings(inherited._dataMap as IViewFragmentDataMap);
              this.removeReplacedFragmentBindings(
                inherited.views as IStyle,
                resolvedStyle.views as IStyle,
                inherited._dataMap as IViewFragmentDataMap,
              );
            }
            const merged = this.deepMerge(inherited, resolvedStyle);
            delete merged.$extends;
            try {
              return this.resolveNestedStyles(merged, activeSeenStyles, ownerId);
            } finally {
              delete activeSeenStyles[baseKey];
            }
          } else {
            delete activeSeenStyles[baseKey];
            console.warn(`Extended style ${baseKey} is empty or not found`);
          }
        }

        const supportsDataMap = Boolean(style.$supportsDataMap);
        const previousActiveDataMap = this.activeDataMap;

        try {
          // Initialize _dataMap if $supportsDataMap is true
          if (supportsDataMap) {
            this.mapCounter++;
            const existingDataMap = style._dataMap as IViewFragmentDataMap | undefined;
            resolvedStyle._dataMap = this.copyFragmentBindings(existingDataMap);
            if (existingDataMap?.constraints) {
              const normalizedConstraints: IConstraintRule[] = [];
              for (let i = 0; i < existingDataMap.constraints.length; i++) {
                normalizedConstraints.push(this.normalizeExplicitConstraintRule(existingDataMap.constraints[i]));
              }
              (resolvedStyle._dataMap as IViewFragmentDataMap).constraints = normalizedConstraints;
            }
            if (existingDataMap?.computed) {
              (resolvedStyle._dataMap as IViewFragmentDataMap).computed = existingDataMap.computed;
            }
            this.activeDataMap = resolvedStyle._dataMap as IViewFragmentDataMap;
          }

          // Resolve ~ references within each property
          for (const key in resolvedStyle) {
            if (key !== '$extends' && key !== '_dataMap') {
              console.debug('resolving key: ', key);
              if (Object.keys(resolvedStyle).includes(key)) {
                const oldValue = resolvedStyle[key];
                const newValue = this.resolveNestedStyleValue(
                  oldValue,
                  resolvedStyle,
                  key,
                  activeSeenStyles,
                  ownerId
                );
                if (newValue !== null) {
                  resolvedStyle[key] = newValue;
                } else if (oldValue !== null) {
                  // Bindings consume their field. Explicit nulls already belong to the copy.
                  delete resolvedStyle[key];
                }
              }
            }
          }

          if (supportsDataMap && this.activeDataMap?.constraints) {
            this.sortConstraintsByPriority(this.activeDataMap.constraints);
            applyConstraintSplitToDataMap(this.activeDataMap);
          }
          return resolvedStyle;
        } finally {
          if (supportsDataMap) {
            this.activeDataMap = previousActiveDataMap;
          }
        }
      }
    }
    return style;
  }

  private copyFragmentBindings(source?: IViewFragmentDataMap): IViewFragmentDataMap {
    const result: IViewFragmentDataMap = { view: {}, data: {}, fn: {} };
    for (const section of ['view', 'data', 'fn'] as const) {
      for (const id in source?.[section] ?? {}) {
        // Resolution replaces field entries; callback argument values stay intact.
        (result[section] as JsonData)[id] = { ...source![section][id] };
      }
    }
    if (source?.constraints) result.constraints = source.constraints;
    if (source?.computed) result.computed = source.computed;
    return result;
  }

  private removeReplacedFragmentBindings(base: IStyle, override: IStyle, map: IViewFragmentDataMap): void {
    if (override === undefined) return;
    if (Array.isArray(base) || Array.isArray(override) || override === null || typeof override !== 'object') {
      this.removeFragmentViewBindings(base, map);
    } else if (typeof base === 'object' && base !== null && typeof override === 'object') {
      const id = (base as JsonData).id as string | undefined;
      for (const key in override) {
        if (id) {
          for (const section of ['view', 'data', 'fn'] as const) {
            const fields = map[section][id];
            if (fields) {
              delete fields[key];
              if (key === 'translation') {
                delete fields['translation.0'];
                delete fields['translation.1'];
              }
            }
          }
        }
        this.removeReplacedFragmentBindings((base as JsonData)[key], (override as JsonData)[key], map);
      }
    }
  }

  private removeFragmentViewBindings(value: IStyle, map: IViewFragmentDataMap): void {
    if (typeof value !== 'object' || value === null) return;
    if (!__ROKU__) {
      if (typeof (value as JsonData).subtype === 'function') return;
    }
    if (Array.isArray(value)) {
      for (const child of value as IStyle[]) this.removeFragmentViewBindings(child, map);
      return;
    }
    const id = (value as JsonData).id as string | undefined;
    if (id) {
      delete map.view[id];
      delete map.data[id];
      delete map.fn[id];
    }
    for (const key in value) this.removeFragmentViewBindings((value as JsonData)[key], map);
  }

  /**
   * Resolves individual style values, handling `~` and `$` references.
   * @param value - The value to resolve.
   * @returns The resolved value.
   */
  /**
 * Resolves nested style values for a given style key, handling multiple types of references:
 *
 * - If the value is a string starting with `~`, it treats it as a reference to another named style
 *   and recursively resolves it (while detecting circular references).
 * - If the value is a string starting with `${}`, it binds the value dynamically to a data/view/fn
 *   section of the active data map, mapping the key for reactive updates.
 * - If the value is a string starting with `$()`, it binds the value to an observer for the style.
 * - If the value is an array or an object, it recursively resolves nested styles.
 *
 * This function is critical for supporting dynamic and nested style bindings, enabling the framework
 * to handle complex style dependencies and reactivity.
 */
  private resolveNestedStyleValue(
    value: unknown,
    style: IStyleDictionary | undefined,
    key: string,
    seenStyles?: Record<string, boolean>,
    ownerId?: string
  ): unknown {
    console.debug('Looking at style value: ', value, ' key: ', key);
    if (typeof value === 'string') {
      // Separate guards avoid a truthiness helper on every string with HSC 1.61.
      if (value === LogicalHorizontalAlignment.Start) return this.resolveLogicalStyleValue(value, key);
      if (value === LogicalHorizontalAlignment.End) return this.resolveLogicalStyleValue(value, key);
      const firstCharacter = value.charAt(0);
      if (firstCharacter === 'c') {
        if (!ownerId || !key || !this.activeDataMap || !this.isExactComputedReference(value)) {
          return value;
        }
        if (!this.activeDataMap.view[ownerId]) {
          this.activeDataMap.view[ownerId] = {};
        }
        this.activeDataMap.view[ownerId][key] = value;
        return null;
      } else if (firstCharacter === '~') {
        const activeSeenStyles = seenStyles ?? {};
        console.debug('potential nested style reference: ', value);

        const nestedKey = value.slice(1);
        if (activeSeenStyles[nestedKey] === true) {
          console.warn('Circular reference detected on key: ', nestedKey);
          return value; // Return the original value to prevent further processing
        }
        activeSeenStyles[nestedKey] = true;
        const nestedStyle = this.resolveConfig(nestedKey, activeSeenStyles);
        if (nestedStyle === undefined || nestedStyle === null) {
          delete activeSeenStyles[nestedKey];
          console.warn(`Could not find nested style with key ${nestedKey}`);
          return value;
        }
        delete activeSeenStyles[nestedKey];
        const resolved = typeof nestedStyle === 'object'
          ? (nestedStyle as JsonData)[key]
          : nestedStyle;
        const localizedValue = this.substituteLocaleInString(resolved);
        return typeof localizedValue === 'string'
          ? this.resolveLogicalStyleValue(localizedValue, key)
          : localizedValue;
      } else if (firstCharacter === '$') {
        console.debug('potential datamap reference: ', value);
        if (value.startsWith('${')) {
          console.debug('found data map binding', value);
          if (!ownerId) {
            console.error(
              'Cannot resolve dynamic style without ownerId - did you declare a view with no id?'
            );
            return value;
          }
          if (style) {
            if (!this.activeDataMap) {
              console.error(
                'Cannot resolve dynamic style without activeDataMap, with owner',
                ownerId
              );
              return value;
            }

            let parsedValue: string | IParsedFunctionMapping = value
              .slice(2, -1)
              .replace('[', '.')
              .replace(']', '');
            let section = '';
            if (parsedValue.startsWith('data.')) {
              console.debug('was a "data" binding " ', parsedValue, ' ownerId: ', ownerId);
              section = 'data';
              parsedValue = parsedValue.slice(5);
              if (parsedValue.includes('$RES$')) {
                parsedValue = parsedValue.replace('$RES$', this.resolutionSuffix);
              }
            } else if (parsedValue.startsWith('view.')) {
              console.warn('view bindings is not supported yet');
              section = 'view';
              parsedValue = parsedValue.slice(5);
            } else if (parsedValue.startsWith('fn.')) {
              console.warn('fn bindings is not supported yet');
              section = 'fn';
              parsedValue = parsedValue.slice(3);
              parsedValue = this.parseFunctionMapping(parsedValue);
            } else {
              console.error(
                'Cannot resolve mapping for unknown map type',
                parsedValue
              );
              return value;
            }
            if (!((this.activeDataMap as JsonData)[section] as JsonData)[ownerId]) {
              console.debug('CREATING datamap SECTION on ', section, ' OWNER ', ownerId);
              ((this.activeDataMap as JsonData)[section] as JsonData)[ownerId] = {};
            }

            (((this.activeDataMap as JsonData)[section] as JsonData)[ownerId] as JsonData)[key] = parsedValue;
            return null;
          }
        } else if (value.startsWith('$(')) {
          console.warn('Callback bindings are not supported yet');
          if (style) {
            if (!style.observe) {
              style.observe = {};
            }
            const parsedValue = value.slice(2, -1);
            (style.observe as IStyleDictionary)[key] = parsedValue;
            return null;
          }
        }
        return value;
      } else if (firstCharacter === '{') {
        if (this.isConstraintBinding(value)) {
          return this.resolveConstraintBinding(value, key, ownerId);
        }
      } else if (value.length > '@locale'.length) {
        // A localizable URL needs a prefix as well as the token.
        if (value.includes('@locale')) {
          return this.replaceLocaleInUrl(value);
        }
      }
    } else if (Array.isArray(value)) {
      if (key === 'translation') {
        return this.resolveTranslationStyleValue(value, seenStyles, ownerId);
      }
      return this.resolveNestedStyles(value, seenStyles, ownerId);
    } else if (typeof value === 'object') {
      if (value !== null) {
        const nested = value as IStyleDictionary;
        return this.resolveNestedStyles(nested, seenStyles, nested.id as string | undefined);
      }
    }
    return value;
  }

  private resolveTranslationStyleValue(
    value: unknown[],
    seenStyles?: Record<string, boolean>,
    ownerId?: string
  ): IStyle {
    let hasConstraint = false;
    const resolvedArray: unknown[] = [];

    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      const axisKey = i === 0 ? 'translation.0' : i === 1 ? 'translation.1' : `translation.${i}`;
      const resolved = this.resolveNestedStyleValue(item, undefined, axisKey, seenStyles, ownerId);
      if (resolved === null && (this.isConstraintBinding(item) || (typeof item === 'string' && this.isExactComputedReference(item)))) {
        hasConstraint = true;
        resolvedArray.push(0);
      } else {
        resolvedArray.push(resolved);
      }
    }

    if (!hasConstraint) {
      return resolvedArray;
    }

    const allLayoutAxesConstrained = value.length >= 2 &&
      this.isConstraintBinding(value[0]) &&
      this.isConstraintBinding(value[1]);

    return allLayoutAxesConstrained ? null : resolvedArray;
  }

  private isConstraintBinding(value: unknown): value is string {
    return typeof value === 'string' && value.indexOf('constraint.') !== -1 && AppConfig.CONSTRAINT_BINDING.test(value);
  }

  private resolveConstraintBinding(value: string, fieldKey: string, ownerId?: string): IStyle {
    if (!ownerId) {
      throw new Error(`Cannot resolve constraint binding without view id: ${value}`);
    }
    if (!this.activeDataMap) {
      throw new Error(`Cannot resolve constraint binding for view "${ownerId}" without active data map: ${value}`);
    }

    const rule = this.parseConstraintBinding(value, fieldKey, ownerId);
    if (!this.activeDataMap.constraints) {
      this.activeDataMap.constraints = [];
    }
    this.activeDataMap.constraints.push(rule);
    return null;
  }

  private parseConstraintBinding(value: string, fieldKey: string, viewId: string): IConstraintRule {
    const expression = value.trim().slice(2, -2).trim();
    const mapping = this.parseConstraintFunction(expression, viewId, value);
    const fn = mapping.funcName;
    const parsed = this.extractConstraintOptions(mapping.args, viewId, value);
    const args = parsed.args;
    const property = this.getConstraintPropertyForField(fieldKey, fn, viewId, value);

    if (fn === ConstraintFunctionName.Pin) {
      this.assertArgCount(args, 2, 4, viewId, value);
      const sourceEdge = this.getConstraintStringArg(args, 0, viewId, value);
      const target = this.parseConstraintEdgeRef(this.getConstraintStringArg(args, 1, viewId, value), viewId, value);
      const margin = this.getOptionalConstraintNumberArg(args, 2, 0, viewId, value);
      const options = this.mergeLegacyConstraintPriority(parsed.options, args, 3, viewId, value);
      this.assertConstraintEdge(sourceEdge, viewId, value);
      return this.createConstraintRule(viewId, property, ConstraintFunctionName.Pin, [target.id, sourceEdge, target.edge, margin], options);
    }

    if (fn === ConstraintFunctionName.FillX || fn === ConstraintFunctionName.FillY) {
      this.assertArgCount(args, 2, 5, viewId, value);
      const startTarget = this.parseConstraintStartEdgeRef(this.getConstraintStringArg(args, 0, viewId, value), viewId, value);
      const endTarget = this.parseConstraintEdgeRef(this.getConstraintStringArg(args, 1, viewId, value), viewId, value);
      const startMargin = this.getOptionalConstraintNumberArg(args, 2, 0, viewId, value);
      const endMargin = this.getOptionalConstraintNumberArg(args, 3, 0, viewId, value);
      const options = this.mergeLegacyConstraintPriority(parsed.options, args, 4, viewId, value);
      return this.createConstraintRule(viewId, property, fn, [startTarget.id, startTarget.edge, endTarget.id, endTarget.edge, startMargin, endMargin], options);
    }

    if (fn === ConstraintFunctionName.Inset) {
      this.assertArgCount(args, 5, 6, viewId, value);
      const target = this.getConstraintStringArg(args, 0, viewId, value);
      const left = this.getConstraintNumberArg(args, 1, viewId, value);
      const top = this.getConstraintNumberArg(args, 2, viewId, value);
      const right = this.getConstraintNumberArg(args, 3, viewId, value);
      const bottom = this.getConstraintNumberArg(args, 4, viewId, value);
      const options = this.mergeLegacyConstraintPriority(parsed.options, args, 5, viewId, value);
      return this.createConstraintRule(viewId, property, ConstraintFunctionName.Inset, [target, left, top, right, bottom], options);
    }

    if (fn === ConstraintFunctionName.MatchSize) {
      this.assertArgCount(args, 1, 2, viewId, value);
      const target = this.getConstraintStringArg(args, 0, viewId, value);
      const options = this.mergeLegacyConstraintPriority(parsed.options, args, 1, viewId, value);
      return this.createConstraintRule(viewId, property, ConstraintFunctionName.MatchSize, [target], options);
    }

    if (fn === ConstraintFunctionName.MatchFrame) {
      this.assertArgCount(args, 1, 6, viewId, value);
      const target = this.getConstraintStringArg(args, 0, viewId, value);
      const left = this.getOptionalConstraintNumberArg(args, 1, 0, viewId, value);
      const top = this.getOptionalConstraintNumberArg(args, 2, 0, viewId, value);
      const right = this.getOptionalConstraintNumberArg(args, 3, 0, viewId, value);
      const bottom = this.getOptionalConstraintNumberArg(args, 4, 0, viewId, value);
      const options = this.mergeLegacyConstraintPriority(parsed.options, args, 5, viewId, value);
      return this.createConstraintRule(viewId, property, ConstraintFunctionName.MatchFrame, [target, left, top, right, bottom], options);
    }

    if (fn === ConstraintFunctionName.AspectRatio) {
      this.assertArgCount(args, 1, 3, viewId, value);
      const ratio = this.getConstraintNumberArg(args, 0, viewId, value);
      const compiledArgs: Array<number | string> = [ratio];
      let legacyPriorityIndex = 1;
      if (args.length >= 2) {
        if (typeof args[1] === 'number') {
          legacyPriorityIndex = 1;
        } else {
          const sourceDimension = this.getConstraintStringArg(args, 1, viewId, value);
          if (sourceDimension !== ConstraintAspectRatioSourceDimension.Width && sourceDimension !== ConstraintAspectRatioSourceDimension.Height) {
            throw new Error(`Invalid constraint source dimension "${sourceDimension}" for view "${viewId}" in ${value}`);
          }
          compiledArgs.push(sourceDimension);
          legacyPriorityIndex = 2;
        }
      }
      const options = this.mergeLegacyConstraintPriority(parsed.options, args, legacyPriorityIndex, viewId, value);
      return this.createConstraintRule(viewId, property, ConstraintFunctionName.AspectRatio, compiledArgs, options);
    }

    throw new Error(`Unknown constraint function "${fn}" for view "${viewId}" in ${value}`);
  }

  private parseConstraintFunction(expression: string, viewId: string, original: string): IParsedFunctionMapping {
    if (!expression.startsWith('constraint.')) {
      throw new Error(`Malformed constraint binding for view "${viewId}" in ${original}`);
    }
    const functionExpression = expression.slice('constraint.'.length);
    const openParenIndex = functionExpression.indexOf('(');
    const closeParenIndex = functionExpression.lastIndexOf(')');
    if (openParenIndex <= 0 || closeParenIndex !== functionExpression.length - 1) {
      throw new Error(`Malformed constraint binding for view "${viewId}" in ${original}`);
    }
    const funcName = functionExpression.slice(0, openParenIndex).trim();
    const argsString = functionExpression.slice(openParenIndex + 1, closeParenIndex);
    const args: Array<string | number | ParsedConstraintOptions> = [];
    if (argsString.trim() !== '') {
      const rawArgs = splitConstraintArgs(argsString);
      for (let i = 0; i < rawArgs.length; i++) {
        args.push(parseConstraintArg(rawArgs[i]));
      }
    }
    return { funcName: funcName, args: args };
  }

  private getConstraintPropertyForField(
    fieldKey: string,
    fn: string,
    viewId: string,
    original: string
  ): ConstraintProperty {
    if (fieldKey === 'translation.0' || fieldKey === ConstraintProperty.X) {
      return fn === ConstraintFunctionName.FillX ? ConstraintProperty.Width : ConstraintProperty.X;
    }
    if (fieldKey === 'translation.1' || fieldKey === ConstraintProperty.Y) {
      return fn === ConstraintFunctionName.FillY ? ConstraintProperty.Height : ConstraintProperty.Y;
    }
    if (fieldKey === ConstraintProperty.Width) {
      return ConstraintProperty.Width;
    }
    if (fieldKey === ConstraintProperty.Height) {
      return ConstraintProperty.Height;
    }
    if (fn === ConstraintFunctionName.Inset || fn === ConstraintFunctionName.MatchFrame) {
      return ConstraintProperty.X;
    }
    throw new Error(`Invalid constraint field "${fieldKey}" for view "${viewId}" in ${original}`);
  }

  private parseConstraintEdgeRef(ref: string, viewId: string, original: string): { id: string; edge: string } {
    const parts = ref.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error(`Malformed constraint ref "${ref}" for view "${viewId}" in ${original}`);
    }
    this.assertConstraintEdge(parts[1], viewId, original);
    return { id: parts[0], edge: parts[1] };
  }

  private parseConstraintStartEdgeRef(ref: string, viewId: string, original: string): { id: string; edge: string } {
    if (ref.includes('.')) {
      return this.parseConstraintEdgeRef(ref, viewId, original);
    }
    this.assertConstraintEdge(ref, viewId, original);
    return { id: viewId, edge: ref };
  }

  private assertConstraintEdge(edge: string, viewId: string, original: string): void {
    if (AppConfig.VALID_CONSTRAINT_EDGES[edge] !== true) {
      throw new Error(`Invalid constraint edge "${edge}" for view "${viewId}" in ${original}`);
    }
  }

  private assertArgCount(args: unknown[], min: number, max: number, viewId: string, original: string): void {
    if (args.length < min || args.length > max) {
      throw new Error(`Invalid constraint argument count for view "${viewId}" in ${original}`);
    }
  }

  private getConstraintStringArg(args: unknown[], index: number, viewId: string, original: string): string {
    const arg = args[index];
    if (typeof arg !== 'string' || arg.trim() === '') {
      throw new Error(`Invalid constraint string argument at index ${index} for view "${viewId}" in ${original}`);
    }
    return arg.trim();
  }

  private getConstraintNumberArg(args: unknown[], index: number, viewId: string, original: string): number {
    const arg = args[index];
    if (typeof arg !== 'number' || isNaN(arg)) {
      throw new Error(`Invalid constraint number argument at index ${index} for view "${viewId}" in ${original}`);
    }
    return arg;
  }

  private getOptionalConstraintNumberArg(args: unknown[], index: number, defaultValue: number, viewId: string, original: string): number {
    return args.length > index
      ? this.getConstraintNumberArg(args, index, viewId, original)
      : defaultValue;
  }

  private getOptionalConstraintPriority(args: unknown[], index: number, viewId: string, original: string): number | undefined {
    if (args.length <= index) {
      return undefined;
    }
    const arg = args[index];
    if (typeof arg !== 'number' || isNaN(arg)) {
      throw new Error(`Invalid constraint priority for view "${viewId}" in ${original}`);
    }
    const priority = arg;
    if (!Number.isInteger(priority)) {
      throw new Error(`Invalid constraint priority for view "${viewId}" in ${original}`);
    }
    return priority;
  }

  private extractConstraintOptions(
    args: unknown[],
    viewId: string,
    original: string
  ): { args: unknown[]; options?: IConstraintRuleOptions } {
    if (args.length === 0) {
      return { args: args };
    }
    const lastArg = args[args.length - 1];
    if (!this.isParsedConstraintOptions(lastArg)) {
      return { args: args };
    }
    const options = this.validateConstraintOptions(lastArg, viewId, original);
    return { args: args.slice(0, args.length - 1), options: options };
  }

  private isParsedConstraintOptions(value: unknown): value is ParsedConstraintOptions {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private validateConstraintOptions(options: ParsedConstraintOptions, viewId: string, original: string): IConstraintRuleOptions {
    const validKeys = ['priority', 'min', 'max'];
    const result: IConstraintRuleOptions = {};
    const keys = Object.keys(options);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (!validKeys.includes(key)) {
        throw new Error(`Invalid constraint option "${key}" for view "${viewId}" in ${original}`);
      }
      const value = options[key];
      if (typeof value !== 'number' || isNaN(value)) {
        throw new Error(`Invalid constraint option "${key}" for view "${viewId}" in ${original}`);
      }
      if (key === 'priority') {
        if (!Number.isInteger(value)) {
          throw new Error(`Invalid constraint priority for view "${viewId}" in ${original}`);
        }
        result.priority = value;
      } else if (key === 'min') {
        result.min = value;
      } else if (key === 'max') {
        result.max = value;
      }
    }
    if (result.min !== undefined && result.max !== undefined && result.min > result.max) {
      throw new Error(`Invalid constraint options min > max for view "${viewId}" in ${original}`);
    }
    return result;
  }

  private mergeLegacyConstraintPriority(
    options: IConstraintRuleOptions | undefined,
    args: unknown[],
    priorityIndex: number,
    viewId: string,
    original: string
  ): IConstraintRuleOptions | undefined {
    const priority = this.getOptionalConstraintPriority(args, priorityIndex, viewId, original);
    if (priority === undefined) {
      return options;
    }
    const merged = options ? { ...options } : {};
    merged.priority = priority;
    return merged;
  }

  private createConstraintRule(
    viewId: string,
    property: ConstraintProperty,
    fn: ConstraintFunctionName | string,
    args: Array<number | string>,
    options?: IConstraintRuleOptions
  ): IConstraintRule {
    const rule: IConstraintRule = {
      viewId: viewId,
      property: property,
      fn: fn as ConstraintFunctionName,
      args: this.resolveLogicalConstraintArgs(fn, args),
    };
    if (options !== undefined && Object.keys(options).length > 0) {
      rule.options = options;
    }
    return rule;
  }

  private sortConstraintsByPriority(constraints: IConstraintRule[]): void {
    const ordered: Array<{ constraint: IConstraintRule; order: number }> = [];
    for (let i = 0; i < constraints.length; i++) {
      ordered.push({ constraint: constraints[i], order: i });
    }
    ordered.sort((a, b) => {
      const priorityDiff = (a.constraint.options?.priority ?? 0) - (b.constraint.options?.priority ?? 0);
      return priorityDiff !== 0 ? priorityDiff : a.order - b.order;
    });
    for (let i = 0; i < ordered.length; i++) {
      constraints[i] = ordered[i].constraint;
    }
  }

  private normalizeExplicitConstraintRule(constraint: IConstraintRule): IConstraintRule {
    const normalized: IConstraintRule = {
      ...constraint,
      args: this.resolveLogicalConstraintArgs(constraint.fn, constraint.args),
    };
    const legacyPriority = (constraint as unknown as { priority?: unknown }).priority;
    if (typeof legacyPriority !== 'number' || isNaN(legacyPriority)) {
      return normalized;
    }
    delete (normalized as unknown as { priority?: number }).priority;
    normalized.options = { ...normalized.options, priority: legacyPriority };
    return normalized;
  }

  private isLogicalConstraintEdge(value: number | string | undefined): boolean {
    return value === ConstraintEdge.Start || value === ConstraintEdge.End;
  }

  private resolveLogicalConstraintArgs(
    fn: ConstraintFunctionName | string,
    args: Array<number | string>
  ): Array<number | string> {
    const resolvedArgs = [...args];
    const isRtl = this.currentReadingDirection === ReadingDirection.RightToLeft;
    if (fn === ConstraintFunctionName.Pin) {
      const hasLogicalEdge = this.isLogicalConstraintEdge(args[1]) || this.isLogicalConstraintEdge(args[2]);
      resolvedArgs[1] = this.resolveLogicalConstraintEdge(args[1]);
      resolvedArgs[2] = this.resolveLogicalConstraintEdge(args[2]);
      if (isRtl && hasLogicalEdge && typeof resolvedArgs[3] === 'number' && resolvedArgs[3] !== 0) {
        resolvedArgs[3] = -resolvedArgs[3];
      }
    } else if (fn === ConstraintFunctionName.FillX) {
      const bothEdgesLogical = this.isLogicalConstraintEdge(args[1]) && this.isLogicalConstraintEdge(args[3]);
      const resolvedStartEdge = this.resolveLogicalConstraintEdge(args[1]);
      const resolvedEndEdge = this.resolveLogicalConstraintEdge(args[3]);
      if (isRtl && bothEdgesLogical) {
        resolvedArgs[0] = args[2];
        resolvedArgs[1] = resolvedEndEdge;
        resolvedArgs[2] = args[0];
        resolvedArgs[3] = resolvedStartEdge;
        if (args.length > 4) {
          resolvedArgs[4] = args[5] ?? 0;
          resolvedArgs[5] = args[4] ?? 0;
        }
      } else {
        resolvedArgs[1] = resolvedStartEdge;
        resolvedArgs[3] = resolvedEndEdge;
      }
    }
    return resolvedArgs;
  }

  private resolveLogicalConstraintEdge(value: number | string | undefined): number | string {
    if (value === ConstraintEdge.Start) {
      return this.currentReadingDirection === ReadingDirection.RightToLeft
        ? ConstraintEdge.Right
        : ConstraintEdge.Left;
    }
    if (value === ConstraintEdge.End) {
      return this.currentReadingDirection === ReadingDirection.RightToLeft
        ? ConstraintEdge.Left
        : ConstraintEdge.Right;
    }
    return value ?? '';
  }

  private resolveLogicalStyleValue(value: string, key: string): string {
    switch (key) {
      case 'horizontalAlignment':
      case 'horizAlign':
      case 'horizAlignment':
      case 'horizOrigin':
        if (value === LogicalHorizontalAlignment.Start) {
          if (this.currentReadingDirection === ReadingDirection.RightToLeft) return 'right';
          return 'left';
        }
        if (value === LogicalHorizontalAlignment.End) {
          if (this.currentReadingDirection === ReadingDirection.RightToLeft) return 'left';
          return 'right';
        }
    }
    return value;
  }

  private resolveReadingDirection(languageCode: string): ReadingDirection {
    const localeSettings = (this.styles.locales as IStyleDictionary | undefined)?.[languageCode] as LocaleSettings | undefined;
    if (localeSettings?.readingDirection) {
      return localeSettings.readingDirection;
    }
    const language = languageCode.toLowerCase().split('-')[0];
    const rtlLanguages = ['ar', 'dv', 'fa', 'he', 'ku', 'ps', 'sd', 'ug', 'ur', 'yi'];
    return rtlLanguages.includes(language) ? ReadingDirection.RightToLeft : ReadingDirection.LeftToRight;
  }

  private notifyLocaleChange(event: LocaleChangeEvent): void {
    for (const subscriptionId in this.localeChangeHandlers) {
      try {
        this.localeChangeHandlers[subscriptionId](event);
      } catch (error) {
        console.error(`Locale change handler ${subscriptionId} failed:`, error);
      }
    }
  }

  private isExactComputedReference(value: string): boolean {
    if (!value.startsWith('computed.')) {
      return false;
    }
    return AppConfig.COMPUTED_REFERENCE.test(value);
  }

  /**
   * Replaces @locale in URL-like strings with -{currentLanguage} (e.g. pkg:/hero@locale.png → pkg:/hero-en.png).
   * Scoped to pkg:/http(s):/ URLs only so arbitrary copy (e.g. emails containing "@locale") is not rewritten.
   */
  private substituteLocaleInString(value: IStyle): IStyle {
    if (typeof value !== 'string' || !value.includes('@locale')) {
      return value;
    }
    return this.replaceLocaleInUrl(value);
  }

  private replaceLocaleInUrl(value: string): string {
    // Web often uses root-relative asset paths; Roku uses pkg:; allow protocol-relative URLs.
    if (AppConfig.LOCALIZABLE_URL.test(value)) {
      return value.replace(AppConfig.LOCALE_TOKEN, `-${this.currentLanguage}`);
    }
    return value;
  }

  /**
   * Generates a unique key for a style object to track seen styles.
   * @param style - The style object.
   * @returns The generated key.
   */
  private generateStyleKey(style: JsonData): string {
    // hs:disable-next-line HS-1037
    return style.id || style.name || JSON.stringify(style);
  }

  /**
   * Deeply merges two objects.
   * @param target - The target object.
   * @param source - The source object.
   * @returns The merged object.
   */
  private deepMerge(target: JsonData, source: JsonData): JsonData {
    if (Array.isArray(source)) {
      return [...source]; // or return [...target, ...source] if desired
    }
    if (typeof target !== 'object' || target === null) return source;
    if (typeof source !== 'object' || source === null) return target;

    const merged = { ...target };
    for (const key in source) {
      if (!Object.keys(source).includes(key)) continue;

      const sourceVal = source[key];
      const targetVal = target[key];

      if (
        typeof sourceVal === 'object' &&
        sourceVal !== null &&
        !Array.isArray(sourceVal)
      ) {
        merged[key] = this.deepMerge(targetVal as JsonData, sourceVal as JsonData);
      } else {
        merged[key] = sourceVal;
      }
    }
    return merged;
  }

  private _deepMerge(target: JsonData, source: JsonData): JsonData {
    if (typeof target !== 'object' || target === null) {
      return source;
    }
    if (typeof source !== 'object' || source === null) {
      return target;
    }

    const merged = { ...target };
    for (const key in source) {
      if (Object.keys(source).includes(key)) {
        if (typeof source[key] === 'object' && source[key] !== null) {
          //CHECK THIS
          merged[key] = this.deepMerge(target[key], source[key]);
        } else {
          merged[key] = source[key];
        }
      }
    }
    return merged;
  }

  public resolveRowStyle(row: ICollectionViewDataSourceRow): IOperationResult {
    if (row.settings) {
      return createOperationResult(true, OperationReason.WasntNeeded);
    }
    try {

      let style = this.get<ICollectionViewRowSettings>(row.settingsKey ?? '');
      if (!style) {
        HosannaAppUtils.sendSystemMessage(SystemMessageLevel.Warn, `Unknown row style: ${row.settingsKey} for row ${row.id}`);
        return createOperationResult(false, OperationReason.NotFound, `Could not find style for row ${row.id} with key ${row.settingsKey}`);
      }
      if (row.settingsOverrides) {
        // Fully merge the overrides
        style = this.deepMerge(style, row.settingsOverrides);
      }
      (row as JsonData).settings = style;
    } catch {
      return createOperationResult(false, OperationReason.Unknown, `Could not resolve style for row ${row.id}`);
    }
    return createOperationResult(true);
  }

  public translate(key: string): string {
    return this.get(key, key);
  }

  public setLocale(languageCode: string, sectionKey = 'locale'): void {
    if (languageCode === this.currentLanguage) {
      return;
    }
    if (!this.styles.translations || !(this.styles.translations as IStyleDictionary)[languageCode]) {
      throw new Error(`Translations for language "${languageCode}" not found`);
    }
    const previousLocale = this.currentLanguage;
    const previousReadingDirection = this.currentReadingDirection;
    const previousCachedStyles = this.cachedStyles;
    const previousLinks = this.cachedStyleLinks;
    const previousOldest = this.oldestStyleKey;
    const previousNewest = this.newestStyleKey;
    const previousCount = this.cachedStyleCount;
    const previousGenerations = this.resolvedStyleGenerationByKey;
    const previousDataMap = this.activeDataMap;
    const previousRevision = this.styleLayoutRevision;
    const previousSection = this.styles[sectionKey];
    const hadPreviousSection = previousSection !== undefined;
    const nextReadingDirection = this.resolveReadingDirection(languageCode);
    try {
      this.styles[sectionKey] = (this.styles.translations as IStyleDictionary)[languageCode];
      //TODO - it might be a more efficient way to do this
      this.resetCache();
    } catch (error) {
      if (hadPreviousSection) {
        this.styles[sectionKey] = previousSection;
      } else {
        delete this.styles[sectionKey];
      }
      this.cachedStyles = previousCachedStyles;
      this.cachedStyleLinks = previousLinks;
      this.oldestStyleKey = previousOldest;
      this.newestStyleKey = previousNewest;
      this.cachedStyleCount = previousCount;
      this.resolvedStyleGenerationByKey = previousGenerations;
      this.activeDataMap = previousDataMap;
      this.styleLayoutRevision = previousRevision;
      this.currentLanguage = previousLocale;
      this.currentReadingDirection = previousReadingDirection;
      console.error('Error setting language:', error);
      return;
    }
    this.currentLanguage = languageCode;
    this.currentReadingDirection = nextReadingDirection;
    this.notifyLocaleChange({
      locale: languageCode,
      previousLocale: previousLocale,
      readingDirection: nextReadingDirection,
    });
  }

  public getLocale(): string {
    return this.currentLanguage;
  }

  public getReadingDirection(): ReadingDirection {
    return this.currentReadingDirection;
  }

  public subscribeLocaleChanges(handler: LocaleChangeHandler): number {
    this.localeSubscriptionCounter++;
    this.localeChangeHandlers[this.localeSubscriptionCounter.toString()] = handler;
    return this.localeSubscriptionCounter;
  }

  public unsubscribeLocaleChanges(subscriptionId: number): void {
    delete this.localeChangeHandlers[subscriptionId.toString()];
  }

  public setBounds(bounds: { maxEntries?: number }): void {
    if (bounds.maxEntries !== undefined && typeof bounds.maxEntries === 'number' && bounds.maxEntries === bounds.maxEntries) {
      const floored = Math.floor(bounds.maxEntries);
      this.maxCachedStyles = floored < 0 ? 0 : floored;
    }
    if (this.cachedStyleCount > this.maxCachedStyles) {
      this.trim(this.maxCachedStyles);
    }
  }

  public getBounds(): { maxEntries: number } {
    return { maxEntries: this.maxCachedStyles };
  }

  /**
   * Trims resolved style cache entries down to `maxEntries` (default: half current size).
   * Preserves `resolvedStyleGenerationByKey` so live fragments are not falsely marked stale
   * when underlying style definitions have not changed.
   */
  public trim(maxEntries?: number): number {
    const currentCount = this.cachedStyleCount;
    if (currentCount === 0) {
      return 0;
    }
    let target = Math.floor(currentCount / 2);
    if (maxEntries !== undefined && typeof maxEntries === 'number' && maxEntries === maxEntries) {
      const floored = Math.floor(maxEntries);
      target = floored < 0 ? 0 : floored;
    }
    if (currentCount <= target) {
      return 0;
    }
    if (target === 0) {
      return this.clear();
    }

    // Drop the whole prefix before repairing the one surviving boundary.
    const evictCount = currentCount - target;
    const links = this.cachedStyleLinks;
    const styles = this.cachedStyles;
    let key = this.oldestStyleKey!;
    for (let i = 0; i < evictCount; i++) {
      const nextKey = links[key].next!;
      // Both dictionaries use string keys. Avoid two hs_toString allocations per eviction.
      hs_native_roku(`
        styles.delete(key)
        links.delete(key)
      `);
      // hs:exclude-from-platform roku
      delete styles[key];
      // hs:exclude-from-platform roku
      delete links[key];
      key = nextKey;
    }
    links[key].previous = undefined;
    this.oldestStyleKey = key;
    this.cachedStyleCount = target;
    return evictCount;
  }

  /**
   * Drains all cached resolved styles without bumping `styleLayoutRevision` or invalidating
   * `resolvedStyleGenerationByKey` (use `resetCache()` when style definitions actually change).
   */
  public clear(): number {
    const evicted = this.cachedStyleCount;
    this.cachedStyles = {};
    this.cachedStyleLinks = {};
    this.oldestStyleKey = undefined;
    this.newestStyleKey = undefined;
    this.cachedStyleCount = 0;
    return evicted;
  }

  private detachCachedStyle(link: CachedStyleLink): void {
    if (link.previous !== undefined) {
      this.cachedStyleLinks[link.previous].next = link.next;
    } else {
      this.oldestStyleKey = link.next;
    }
    if (link.next !== undefined) {
      this.cachedStyleLinks[link.next].previous = link.previous;
    } else {
      this.newestStyleKey = link.previous;
    }
  }

  private appendCachedStyle(key: string, link: CachedStyleLink): void {
    link.previous = this.newestStyleKey;
    link.next = undefined;
    if (this.newestStyleKey !== undefined) {
      this.cachedStyleLinks[this.newestStyleKey].next = key;
    } else {
      this.oldestStyleKey = key;
    }
    this.newestStyleKey = key;
  }

  private touchCachedStyleKey(key: string): void {
    if (key === this.newestStyleKey) {
      return;
    }
    const link = this.cachedStyleLinks[key];
    this.detachCachedStyle(link);
    this.appendCachedStyle(key, link);
  }

  private setCachedStyleEntry(key: string, style: IStyle): void {
    if (this.maxCachedStyles <= 0) {
      return;
    }
    this.cachedStyles[key] = style;
    if (this.cachedStyleLinks[key] !== undefined) {
      this.touchCachedStyleKey(key);
      return;
    }
    const link: CachedStyleLink = {};
    this.cachedStyleLinks[key] = link;
    this.appendCachedStyle(key, link);
    this.cachedStyleCount++;
    if (this.cachedStyleCount > this.maxCachedStyles) {
      this.trim(this.maxCachedStyles);
    }
  }

  public resetCache(): void {
    this.clear();
    this.resolvedStyleGenerationByKey = {};
    this.activeDataMap = null;
    this.bumpStyleLayoutRevision();
  }

  private parseFunctionMapping(viewFuncMapping: string): IParsedFunctionMapping {
    // Handle function names without parentheses (backward compatibility)
    if (!viewFuncMapping.includes('(')) {
      return { funcName: viewFuncMapping.trim(), args: [] };
    }

    const parsed = viewFuncMapping.split('(');
    if (parsed.length < 2) {
      console.error('Error parsing viewFuncMapping: ', viewFuncMapping);
      return { funcName: '', args: [] };
    }
    const funcName = parsed[0].trim();

    // Check if there's a closing parenthesis
    const hasClosingParen = parsed[1].includes(')');
    const argsString = hasClosingParen ? parsed[1].split(')')[0] : parsed[1];

    // Handle empty args case
    if (!argsString.trim()) {
      return { funcName: funcName, args: [] };
    }

    const args = argsString.split(',');

    const newArgs = [];
    for (const arg of args) {
      const trimmedArg = arg.trim();
      if (trimmedArg === 'true') {
        newArgs.push(true);
      } else if (trimmedArg === 'false') {
        newArgs.push(false);
      } else if (trimmedArg === 'null') {
        newArgs.push(null);
      } else if (trimmedArg === 'undefined') {
        newArgs.push(undefined);
      } else if ((trimmedArg.startsWith("'") && trimmedArg.endsWith("'")) ||
        (trimmedArg.startsWith('"') && trimmedArg.endsWith('"'))) {
        newArgs.push(trimmedArg.slice(1, -1));
      } else {
        const numValue = safeParseFloat(trimmedArg);
        newArgs.push(numValue);
      }
    }

    return {
      funcName: funcName,
      args: newArgs,
    }
  }

  private static readonly SKIP_KEYS: Record<string, boolean> = {
    '$schema': true,
    note: true,
    translations: true,
  };
  private static readonly MAX_FLATTEN_DEPTH = 6;

  /**
   * Returns all style keys from the config as flattened dot-paths with their value types.
   * Used by the remote debugger extension for style key autocompletion.
   */
  public getAllStyleKeys(): Array<{ path: string; type: string }> {
    const result: Array<{ path: string; type: string }> = [];
    this.flattenStyleKeys(this.styles, '', 0, result);
    return result;
  }

  /**
   * Deep-cloned styles JSON for remote debugger tree view. Omits root-only noise keys
   * (`$schema`, `note`, `translations`) consistent with {@link getAllStyleKeys}.
   */
  public getStylesSnapshotForDebug(): JsonData {
    const raw = JSON.parse(JSON.stringify(this.styles)) as Record<string, unknown>;
    for (const key in AppConfig.SKIP_KEYS) {
      delete raw[key];
    }
    return raw as JsonData;
  }

  private flattenStyleKeys(
    obj: IStyleDictionary,
    prefix: string,
    depth: number,
    result: Array<{ path: string; type: string }>,
  ): void {
    if (depth > AppConfig.MAX_FLATTEN_DEPTH) return;

    for (const key of Object.keys(obj)) {
      if (AppConfig.SKIP_KEYS[key] === true && depth === 0) continue;

      const path = prefix ? `${prefix}.${key}` : key;
      const val = obj[key];

      if (val === undefined || val === null) continue;

      if (Array.isArray(val)) {
        result.push({ path, type: 'array' });
        for (let i = 0; i < val.length; i++) {
          this.flattenStyleArrayElement(val[i], `${path}.${i}`, depth + 1, result);
        }
      } else if (typeof val === 'object') {
        result.push({ path, type: 'object' });
        this.flattenStyleKeys(val as IStyleDictionary, path, depth + 1, result);
      } else {
        result.push({ path, type: typeof val });
      }
    }
  }

  /** Walk one style value that may be nested inside an array (objects, nested arrays, primitives). */
  private flattenStyleArrayElement(
    item: unknown,
    path: string,
    depth: number,
    result: Array<{ path: string; type: string }>,
  ): void {
    if (depth > AppConfig.MAX_FLATTEN_DEPTH) return;
    if (item === undefined || item === null) return;

    if (Array.isArray(item)) {
      result.push({ path, type: 'array' });
      for (let i = 0; i < item.length; i++) {
        this.flattenStyleArrayElement(item[i], `${path}.${i}`, depth + 1, result);
      }
    } else if (typeof item === 'object') {
      result.push({ path, type: 'object' });
      this.flattenStyleKeys(item as IStyleDictionary, path, depth + 1, result);
    } else {
      result.push({ path, type: typeof item });
    }
  }
}
