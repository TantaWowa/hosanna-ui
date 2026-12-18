import { IHsIdentifiable, IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { markClosurePoolOwned, recycleOwnedClosureIfOwned } from '@hs-src/hosanna-bridge-core/closure-pool';
import { ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from './async/AsyncApi';
import { INotificationClient, toggleNotificationSubscription } from './lib/notification-api';
import { IHosannaView, ViewState, getUniqueViewId } from './views/lib/view-api';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
export type {
  BrowserHistoryAction,
  BrowserHistoryEntry,
  BrowserHistorySnapshot,
  BrowserHistoryListener,
  IBrowserHistoryManager,
} from '@hs-src/hosanna-bridge-lib/browser-history';
import type {
  HosannaMemoryPressureEvent,
  HosannaMemoryPressureLevel,
  HosannaMemoryPressureScope,
  HosannaMemoryPressureSource,
} from '@hs-src/hosanna-bridge-lib/memory-pressure';

export type {
  HosannaMemoryPressureEvent,
  HosannaMemoryPressureLevel,
  HosannaMemoryPressureListener,
  HosannaMemoryPressureReport,
  HosannaMemoryPressureScope,
  HosannaMemoryPressureSource,
  IHosannaMemoryPressureManager,
} from '@hs-src/hosanna-bridge-lib/memory-pressure';

export {
  findDragController,
} from './lib/input/DragController';
export type {
  DragController,
  DragControllerProvider,
  DragEndHandler,
  DragEvent,
  DragLifecyclePhase,
  DragStartHandler,
  DragUpdateHandler,
  ResolvedDragController,
} from './lib/input/DragController';

export enum Color {
  Red = '#ff0000',
  Green = '#00ff00',
  Blue = '#0000ff',
  LightGray = '#d3d3d3',
  DarkGray = '#808080',
  Transparent = '#00000000',
  TransparentActive = '#00000040', // 40 percent transparent (for OS elements that lay over app, such as search results, "show more" section dividers, etc.)
  Black = '#000000',
  White = '#ffffff',
  Yellow = '#ffff00',
  Orange = '#ff8000',
  LightRed = '#ff7070',
  LightGreen = '#70ff70',
  LightBlue = '#7070ff',
  Purple = '#800080',
  LightYellow = '#ffffe0',
  Pink = '#ffc0cb',
  Cyan = '#00ffff',
}
export enum HsMainCommandType {
  None = 'None',
  ExitApp = 'ExitApp',
  RefreshAudioGuide = 'RefreshAudioGuide',
  UseSceneClock = 'UseSceneClock',
  SetSceneClockActive = 'SetSceneClockActive',
}

export interface IHosannaMainCommand {
  command: HsMainCommandType;
  active?: boolean;
}

export interface IHosannaScene extends ISGNScene {
  mainCommand?: IHosannaMainCommand; //this is how the main scene communicates with main.brs
}

export interface IReusable extends IHsIdentifiable {
  _cacheKey?: string;
  onWillRelease?(): void; // Called before the object is released to the pool
  onWillReuse?(): void; // Called before the object is reused from the pool
}

export interface IInstancePoolBounds {
  maxIdlePerClass?: number;
  maxTotalIdle?: number;
  maxIdleByClass?: Record<string, number>;
}

export interface INodePoolBounds {
  maxIdlePerType?: number;
  maxTotalIdle?: number;
  maxIdleByType?: Record<string, number>;
}

export interface IViewFragmentPoolBounds {
  maxIdlePerStyleKey?: number;
  maxTotalIdle?: number;
  maxIdleByStyleKey?: Record<string, number>;
}

export interface IFontCacheBounds {
  maxEntries?: number;
}

export interface IStyleCacheBounds {
  maxEntries?: number;
}

export interface IMeasurementCacheBounds {
  maxLabels?: number;
  maxSimpleLabels?: number;
}

export interface IAppMemoryManagementConfig {
  instancePool?: IInstancePoolBounds;
  nodePool?: INodePoolBounds;
  fragmentPool?: IViewFragmentPoolBounds;
  fontCache?: IFontCacheBounds;
  styleCache?: IStyleCacheBounds;
  constraintCache?: { maxEntries?: number };
  measurementCache?: IMeasurementCacheBounds;
  /** Minimum interval in ms between `RunGarbageCollector()` calls on this thread. Default: 10000. */
  gcMinIntervalMs?: number;
  /** Allow Low/Critical pressure to hibernate off-screen NavController/TabController views. */
  hibernateOffscreenViewsOnPressure?: boolean;
  /** Trigger throttled GC before native video playback begins. Default: false. */
  gcBeforeVideoPlayback?: boolean;
}

export interface IMemoryPressureActionResult {
  level: HosannaMemoryPressureLevel;
  evictedInstances: number;
  evictedNodes: number;
  evictedFragments: number;
  evictedFragmentTextures: number;
  evictedFonts: number;
  evictedStyles: number;
  evictedConstraints: number;
  evictedMeasurementLabels: number;
  evictedClosureShells: number;
  hibernatedViews: number;
  gcTriggered: boolean;
}

export interface IMemoryPressureResponder {
  configure(config?: IAppMemoryManagementConfig): void;
  setPreVideoPlaybackGcEnabled(enabled: boolean): void;
  setPreVideoPlaybackGcHook(hook: (() => void) | undefined): void;
  onBeforeVideoPlayback(): boolean;
  handleMemoryPressure(event: HosannaMemoryPressureEvent): IMemoryPressureActionResult;
}

export interface IInstancePool {
  getPoolCounts(): IInstancePoolCounts;
  get<T extends IReusable>(className: string, clazz?: new () => T): T;
  release(item: IReusable): void;
  prepopulate<T extends IReusable>(className: string, clazz: new () => T, count: number): void;
  /**
   * Snapshot of class-level @state / @layoutState initialisers for pooled reuse, keyed by pool
   * class name. Stored on the pool (not on the constructor) so Roku builds work — function
   * references there cannot carry expando properties.
   */
  getClassDefaults(className: string): JsonData | undefined;
  setBounds?(bounds: IInstancePoolBounds): void;
  getBounds?(): { maxIdlePerClass: number; maxTotalIdle: number; maxIdleByClass: Record<string, number> };
  trim?(maxIdlePerClass?: number): number;
  clear?(): number;
}

export interface IInstancePoolCounts {
  [key: string]: {
    free: number;
    total: number;
  };
}

export interface ICellPreloadConfig {
  styleKey: string;
  clazz: new () => IReusable;
  count: number;
}

export interface IInstancePoolPreloadConfig {
  styleKey: string;
  clazz: new () => IReusable;
  count: number;
}

/**
 * Controls when NavController transitions may call hibernate/wake on child views (see AggregateViewTransition.finish).
 * Does not apply to BaseAggregateView.hibernateView/wakeView or TabController tab switching.
 */
export enum AggregateViewHibernationPolicy {
  Never = 'Never',
  /** Apply transition hibernate when Nav stack depth > 10 (not under TabController). */
  Light = 'Light',
  /** Apply when stack depth > 5 (not under TabController). */
  Balanced = 'Balanced',
  Aggressive = 'Aggressive',
}

/**
 * JSON-friendly version of performance settings config that uses className strings instead of class constructors.
 * This is used when loading from app.config.json.
 */
export interface IAppPerformanceSettingsJSON {
  cellPoolSettings: Array<{ styleKey: string; className: string; count: number }>;
  instancePoolSettings: Array<{ styleKey: string; className: string; count: number }>;
  animationsEnabled: boolean;
  forceHDGraphics: boolean;
  aggregateViewHibernationPolicy?: AggregateViewHibernationPolicy | string;
  memory?: IAppMemoryManagementConfig;
}

export interface IAppPerformanceSettings {
  cellPoolSettings: ICellPreloadConfig[];
  instancePoolSettings: IInstancePoolPreloadConfig[];
  animationsEnabled: boolean;
  forceHDGraphics: boolean;
  aggregateViewHibernationPolicy?: AggregateViewHibernationPolicy;
  memory?: IAppMemoryManagementConfig;
}

export interface IAppPerformanceConfig {
  low: IAppPerformanceSettings;
  medium: IAppPerformanceSettings;
  high: IAppPerformanceSettings;
  active: IAppPerformanceSettings;
}

/**
 * Task configuration JSON structure for app.config.json.
 * Maps task pool IDs to the number of tasks in each pool.
 * Example: { "default": 1, "analytics": 2, "storeOnly": 1 }
 */
export interface ITaskConfigJson {
  [taskPoolId: string]: number; // taskPoolId -> number of tasks in pool
}

export enum ViewStatus {
  None = 'None',
  Normal = 'normal',
  Focused = 'focused',
  FocusFootprint = 'focusFootprint',
  /** Temporary pointer/touch activation feedback for fragment-backed controls. */
  Interacted = 'interacted',
  Selected = 'selected',
  Disabled = 'disabled',
  Error = 'error',
  FocusSelected = 'focusSelected',
}

export enum HsInternalCommand {
  AsyncCancel = '$hs$_AsyncCancel',
  SystemDeviceInfoEvent = '$hs$_SystemDeviceInfoEvent',
  CurrentDesignResolutionChanged = '$hs$_CurrentDesignResolutionChanged',
  DeviceUpdateSnapshot = '$hs$_DeviceUpdateSnapshot',
}

export interface IHsObservable {
  reset(): void;
  update(values: JsonData): this;
  getData<T>(): T;
}

export type ObservableStateCallback = (key: string, value: unknown) => void;

export class HsObservable implements IReusable, IHsObservable {
  _cacheKey = 'TODO';
  __hs_isObservable = true;
  version = 0;
  private _state: JsonData = {};
  /** When true for a key, `setField` notifies even when the new value equals the previous. Default (false/absent): skip notification on duplicate values. */
  protected onlyNotifyOnChangeKeys: Record<string, boolean> = {};

  private eventHandlers: Record<string, Record<string, ObservableStateCallback>> = {};

  /** Identifies this object as an observer of other observables. Assigned on first use. */
  _hid?: string;
  protected observableObjects?: Record<string, HsObservable>;
  protected decoratedObservables?: Record<string, string[]>;

  constructor() {
    if ((this as INotificationClient).notificationHandlers) {
      toggleNotificationSubscription(this as INotificationClient, true);
    }
  }

  /*******************************************************************
   * State
   *******************************************************************/

  update(values: JsonData): this {
    for (const key in values) {
      this.setField(key, values[key]);
    }
    return this;
  }

  getData<T>(): T {
    const data: Partial<T> = {};
    for (const key in this._state) {
      if (Object.keys(this._state).includes(key)) {
        (data as JsonData)[key as string] = this._state[key] as T[keyof T];
      }
    }
    return data as T;
  }

  reset() {
    this._state = {};
    this.notifyGeneralChange('__internalState', undefined);
  }

  /*******************************************************************
   * Observable
   *******************************************************************/

  addObserver(key: string, owner: IIdentifiable, handler: ObservableStateCallback) {
    if (!this.eventHandlers[key]) {
      this.eventHandlers[key] = {};
    }
    this.eventHandlers[key][owner._hid!] = handler;
  }

  removeObserver(key: string, owner: IIdentifiable) {
    //TODO this would not really work - as we cannot index things like this on a real roku device..
    if (!this.eventHandlers[key]) {
      return;
    }
    const existing = this.eventHandlers[key][owner._hid!];
    delete this.eventHandlers[key][owner._hid!];
    recycleOwnedClosureIfOwned(existing);
  }

  removeObservers(owner: IIdentifiable) {
    for (const key in this.eventHandlers) {
      const existing = this.eventHandlers[key][owner._hid!];
      delete this.eventHandlers[key][owner._hid!];
      recycleOwnedClosureIfOwned(existing);
    }
  }

  /*******************************************************************
   * Observing other observables
   *
   * `@observable(['fieldA', 'fieldB']) other!: OtherObservable` on an
   * HsObservable subclass observes those fields of `other`, the same way the
   * decorator does on a view. Changes arrive in `onObservableFieldUpdated`.
   *******************************************************************/

  registerObservableField(field: string, fieldFilters?: string[]): void {
    if (!this.decoratedObservables) {
      this.decoratedObservables = {};
    }
    this.decoratedObservables[field] = fieldFilters ?? ['__internalState'];
  }

  updateObservable(observedFieldName: string, value?: HsObservable): HsObservable | undefined {
    if (!this._hid) {
      this._hid = `observable_${getUniqueViewId()}`;
    }
    if (!this.observableObjects) {
      this.observableObjects = {};
    }
    const previous = this.observableObjects[observedFieldName];
    if (previous) {
      previous.removeObservers(this as unknown as IIdentifiable);
    }

    if (value) {
      const fields = this.decoratedObservables?.[observedFieldName] ?? ['__internalState'];
      for (const subField of fields) {
        value.addObserver(subField, this as unknown as IIdentifiable, markClosurePoolOwned((changedField) => {
          this.onObservableFieldUpdated(observedFieldName, changedField);
        }));
      }
      this.observableObjects[observedFieldName] = value;
    } else {
      delete this.observableObjects[observedFieldName];
    }
    return value;
  }

  /** Assignment to an `@observable` field: observe the new object and notify this object's own observers. */
  setObservableStateField(key: string, value: unknown) {
    this.updateObservable(key, value as HsObservable | undefined);
    this.setField(key, value);
  }

  /**
   * Called when an observed field changes on an object held in an `@observable` field.
   *
   * @param observableFieldName - The `@observable` field on this object.
   * @param field - The field that changed on the observed object.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected onObservableFieldUpdated(observableFieldName: string, field: string): void {
  }

  /** Stops observing every object held in an `@observable` field. Call when this object is no longer needed. */
  dispose(): void {
    const observableObjects = this.observableObjects;
    if (observableObjects) {
      for (const key in observableObjects) {
        observableObjects[key].removeObservers(this as unknown as IIdentifiable);
      }
    }
    this.observableObjects = {};
  }

  /** Observes again after `dispose()`, using the objects currently held in the `@observable` fields. */
  resumeObserving(): void {
    const decoratedObservables = this.decoratedObservables;
    if (!decoratedObservables) {
      return;
    }
    for (const key in decoratedObservables) {
      const value = this.getField(key) as HsObservable | undefined;
      if (value) {
        this.updateObservable(key, value);
      }
    }
  }

  protected notifyValueChanged(key: string, value: unknown) {
    this.version++;
    // console.info(`HsObservable: notifyValueChanged: ${key} = ${value}`);
    // console.info(`eventHandlers:`, this.eventHandlers);
    for (const currentKey of [key, '__internalState']) {
      if (this.eventHandlers[currentKey]) {
        for (const handlerKey in this.eventHandlers[currentKey]) {
          this.eventHandlers[currentKey][handlerKey](key, value);
        }
      }
    }
  }

  protected notifyGeneralChange(key: string, value: unknown) {
    this.version++;
    for (const handlerKey in this.eventHandlers['__internalState']) {
      this.eventHandlers['__internalState'][handlerKey](key, value);
    }
  }

  setField(key: string, value: unknown) {
    // hs:disable-next-line HS-1118
    if (!this.onlyNotifyOnChangeKeys[key] && this._state[key] === value) {
      return;
    }
    this._state[key] = value;
    this.notifyValueChanged(key, value);
  }

  getField(key: string): unknown {
    if (Object.keys(this._state).includes(key)) {
      return this._state[key];
    } else {
      return (this as JsonData)[key];
    }
  }

  /*******************************************************************
   * Reusable
   *******************************************************************/

  onWillRelease() {
    this.dispose();
    this.eventHandlers = {};
    this._state = {};
    if ((this as INotificationClient).notificationHandlers) {
      toggleNotificationSubscription(this as INotificationClient, false);
    }
  }

  onWillReuse() {
    if ((this as INotificationClient).notificationHandlers) {
      toggleNotificationSubscription(this as INotificationClient, true);
    }
  }
}

/** Runs a contract action. `input` carries the action's named inputs. */
export type ViewModelActionHandler = (input: JsonData) => void;

/** What a tool sees of a model: its name, its state and the actions it accepts. */
export interface IViewModelInspection {
  name: string;
  state: JsonData;
  actions: string[];
}

/**
 * A model's declared contract: named state a view may read and named actions
 * a view may send. The same names are used by every client of the product.
 */
export class HsViewModelContract {
  name = '';
  private stateReaders: Record<string, () => unknown> = {};
  private stateNames: string[] = [];
  private actionHandlers: Record<string, ViewModelActionHandler> = {};
  private actionInputs: Record<string, Record<string, string>> = {};
  private actionNames: string[] = [];

  state(name: string, read: () => unknown): void {
    if (!this.stateReaders[name]) {
      this.stateNames.push(name);
    }
    this.stateReaders[name] = read;
  }

  /** `inputs` names each input the action takes and its type: `string`, `number`, `integer` or `boolean`. */
  action(name: string, handler: ViewModelActionHandler, inputs: Record<string, string> = {}): void {
    if (!this.actionHandlers[name]) {
      this.actionNames.push(name);
    }
    this.actionHandlers[name] = handler;
    this.actionInputs[name] = inputs;
  }

  /** The declared inputs of an action; empty when it takes none. */
  getActionInputs(name: string): Record<string, string> {
    return this.actionInputs[name] ?? {};
  }

  getActionNames(): string[] {
    return this.actionNames;
  }

  readState(): JsonData {
    const state: JsonData = {};
    for (const name of this.stateNames) {
      state[name] = this.stateReaders[name]();
    }
    return state;
  }

  /** @return false when the contract has no such action. */
  perform(name: string, input: JsonData): boolean {
    const handler = this.actionHandlers[name];
    if (!handler) {
      return false;
    }
    handler(input);
    return true;
  }
}

/**
 * Screen behaviour that lives outside its view.
 *
 * The lifecycle methods are the shared vocabulary every client uses:
 * `start`, `suspend`, `resume`, `refresh`, `cancel`, `dispose`. A view that
 * holds a model in `viewModel` sends them itself; a test or a command-line host
 * sends the same ones through `perform`. Do not add other names for these
 * events.
 *
 * Declare what a view may read and send in `describeContract`. State is
 * `@observableField`s on the subclass.
 */
export class HsViewModel extends HsObservable {
  /** The contract name, shared by every client's model for this screen. */
  contractName = '';
  isDisposed = false;
  private contract?: HsViewModelContract;
  private focusTarget = '';

  constructor() {
    super();
    if (!this._hid) {
      this._hid = `vm_${getUniqueViewId()}`;
    }
    // A focus request is a command: asking for the same target again must reach the view.
    this.onlyNotifyOnChangeKeys['focus'] = true;
  }

  /*******************************************************************
   * Lifecycle
   *******************************************************************/

  /** The screen is shown for the first time. `context` is what only the view knows, such as layout. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  start(context?: unknown): void {
  }

  /** The screen is no longer visible but still exists. Stop in-flight work. */
  suspend(): void {
  }

  /** The screen is visible again. Restart what `suspend` stopped. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  resume(context?: unknown): void {
  }

  /** Load again on request; also the retry after a failure. */
  refresh(): void {
  }

  /** Stop in-flight work without leaving the screen. */
  cancel(): void {
  }

  /** The screen is gone. Later results must be ignored. */
  override dispose(): void {
    this.isDisposed = true;
    super.dispose();
  }

  /*******************************************************************
   * Focus
   *******************************************************************/

  /**
   * The focus target this model last asked for, or '' for none. Setting it asks
   * the view to move focus there, every time, even to the same target. It is a
   * view id, never a node or a coordinate.
   *
   * This is a request, not the current focus. To follow where focus is,
   * override `focused`.
   */
  get focus(): string {
    return this.focusTarget;
  }

  set focus(target: string) {
    this.focusTarget = target;
    this.setField('focus', target);
  }

  /**
   * The view reports that focus moved to `target` for a reason other than this
   * model asking: the user navigated, or the view restored focus. A focus move
   * this model requested through `focus` is not reported back.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  focused(target: string): void {
  }

  /*******************************************************************
   * Keys
   *******************************************************************/

  /**
   * A key reached the view that holds this model without a focused control
   * handling it first.
   *
   * @param key - The key, as a `Key` value such as 'back' or 'play'.
   * @param isPress - true for the press, false for the release.
   * @return true if this model handled the key; the view and its parents then ignore it.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onKey(key: string, isPress: boolean): boolean {
    return false;
  }

  /*******************************************************************
   * Contract
   *******************************************************************/

  /** What a base class adds for every model built on it. A model declares its own entries in `describeContract`. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected describeStandardContract(contract: HsViewModelContract): void {
  }

  /** Declare this model's own state and actions. The standard lifecycle actions are already present. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected describeContract(contract: HsViewModelContract): void {
  }

  getContract(): HsViewModelContract {
    let contract = this.contract;
    if (!contract) {
      contract = new HsViewModelContract();
      contract.name = this.contractName;
      contract.action('Start', (input) => { this.start(input['context']); });
      contract.action('Suspend', () => { this.suspend(); });
      contract.action('Resume', (input) => { this.resume(input['context']); });
      contract.action('Refresh', () => { this.refresh(); });
      contract.action('Cancel', () => { this.cancel(); });
      contract.action('Dispose', () => { this.dispose(); });
      contract.state('focus', () => this.focus);
      contract.action('Focused', (input) => { this.focused(String(input['id'])); }, { id: 'string' });
      contract.action('Key', (input) => { this.onKey(String(input['key']), true); }, { key: 'string' });
      this.describeStandardContract(contract);
      this.describeContract(contract);
      this.contract = contract;
    }
    return contract;
  }

  /** What a tool sees: name, current state and available actions. */
  inspect(): IViewModelInspection {
    const contract = this.getContract();
    return { name: contract.name, state: contract.readState(), actions: contract.getActionNames() };
  }

  /** Sends a contract action by name, as a tool or a test does. @return false when there is no such action. */
  perform(action: string, input: JsonData = {}): boolean {
    return this.getContract().perform(action, input);
  }
}

/**
 * A screen's view model: `HsViewModel` plus the loading state every screen
 * shares, already in its contract. A screen overrides `hasError` (and
 * `canRetry` when it differs), sets `requesting`, and declares only its own
 * state and actions.
 */
export class HsScreenViewModel extends HsViewModel {
  private isRequesting = false;

  /** A load is in flight. */
  get requesting(): boolean {
    return this.isRequesting;
  }

  set requesting(value: boolean) {
    this.isRequesting = value;
    this.setField('requesting', value);
  }

  /** The last load failed and nothing is shown in its place. */
  get hasError(): boolean {
    return false;
  }

  /** `refresh` would do something useful now. */
  get canRetry(): boolean {
    return this.hasError;
  }

  protected override describeStandardContract(contract: HsViewModelContract): void {
    contract.state('requesting', () => this.requesting);
    contract.state('hasError', () => this.hasError);
    contract.state('canRetry', () => this.canRetry);
  }
}

export interface IProgressReportingItem {
  position: number;
  duration: number;
}

export interface IComboBoxItem {
  label: string;
  value: unknown;
}

export enum DropdownPosition {
  Top = 'top',
  Bottom = 'bottom',
}

export enum OperationReason {
  None = 'None',
  Unknown = 'Unknown',
  WasntNeeded = 'WasntNeeded',
  NotFound = 'NotFound',
  UndefinedView = 'UndefinedView',
  LockedFocus = 'LockedFocus',
  AppLaunching = "AppLaunching",
}

export interface IOperationResult {
  success: boolean;
  reason?: OperationReason;
  message?: string;
}

export function createOperationResult(success: boolean, reason?: OperationReason, message?: string): IOperationResult {
  return { success: success, reason, message };
}

export enum SystemNotificationType {
  None = 'None',
  KeyEvent = 'KeyEvent',
  Error = 'Error',
}

export enum Direction {
  Horizontal = 'horizontal',
  Vertical = 'vertical',
}

export enum HttpMethod {
  Get = 'GET',
  Post = 'POST',
  Put = 'PUT',
  Delete = 'DELETE',
  Patch = 'PATCH',
  Head = 'HEAD',
}

export enum IAudioGuideItemType {
  Information = 'Information',
  Warning = 'Warning',
  Error = 'Error',
}

export interface IAudioGuideItem {
  text: string;
  priority?: number; // Higher priority flushes lower-priority item
  type?: IAudioGuideItemType;
  flushPrevious?: boolean;
  origin?: IHosannaView<ViewState>;
  dontRepeat?: boolean;
}

export interface ITextToSpeechManager {
  silenceBackground(arg0: number): unknown;
  setEnabled(value: boolean): void;
  getEnabled(): boolean;
  sayAudioItem(item: IAudioGuideItem | undefined): void;
  flush(priority?: number): void;
  clearQueue(): void;
  pause(): void;
  resume(): void;
  isPaused(): boolean;
  onSystemAudioGuideEvent(event: ISystemEvent): void;
  getDebugState(): JsonData;
  triggerDebugNotification(): void;
}

export enum SystemEventType {
  Unknown = 'Unknown',
  RoTextToSpeechEvent = 'roTextToSpeechEvent',
  RoDeviceInfoEvent = 'roDeviceInfoEvent',
  RoInputEvent = 'roInputEvent',
  HsSystemMessageEvent = 'HsSystemMessageEvent',
}

export enum TextToSpeechEventType {
  Started = 0,
  Completed = 1,
  Interrupted = 2,
  Enabled = 3,
  LanguageChanged = 4,
  VoiceChanged = 5,
  RateChanged = 6,
  VolumeChanged = 7,
}

export enum DeeplinkStatus {
  // When no deeplink is being processed
  None = 'none',
  // When the deeplink is being prepared, such as when the app is launched
  Invalid = 'invalid',
  //When the deeplink needs to load more metadata to asceratin actions to take
  Resolving = 'resolving',
  // When the deeplink is being executed, such as when a player is launched, or a page is being displayed
  Executing = 'executing',
  // When the deeplink is cancelled, such as when the user navigates away from the deeplink
  Cancelled = 'cancelled',
  // When the deeplink has failed, such as when the content is not found or the user is not authenticated
  Failed = 'failed',
  // When the deeplink has been successfully executed, such as when the content is displayed or played
  Finished = 'finished',
}

export enum DeeplinkMediaType {
  None = 'none',
  Movie = 'movie',
  ShortForm = 'shortForm',
  ShortFormVideo = 'shortFormVideo',
  Live = 'live',
  TvSpecial = 'tvSpecial',
  Episode = 'episode',
  Series = 'series',
  Season = 'season',
}

export enum DeeplinkAction {
  None = 'none',
  Play = 'play',
  Display = 'display',
  DisplayAndPlay = 'displayAndPlay',
  PlayLive = 'playLive',
}

export interface IDeeplinkArgs {
  mediaType?: DeeplinkMediaType | string;
  contentId?: string;
}

export interface ISystemDeviceInfoEventData extends IDeeplinkArgs {
  eventType?: string;
  internetStatus?: boolean;
  linkStatus?: boolean;
  connectionInfo?: unknown;
  connectionType?: string;
  ipAddrs?: Record<string, string>;
  externalIp?: string;
  audioGuideEnabled?: boolean;
  textToSpeechEnabled?: boolean;
  appFocused?: boolean;
  deviceLocked?: boolean;
  appLifecycleState?: string;
  captionMode?: string;
  reducedMotion?: boolean;
  batteryLevel?: number;
  batteryCharging?: boolean;
  lowPowerMode?: boolean;
  hdrEnabled?: boolean;
  hdmiConnected?: boolean;
  capabilities?: Record<string, unknown>;
  features?: string[];
  generalMemoryLevel?: HosannaMemoryPressureLevel | string;
  memoryPressureSource?: HosannaMemoryPressureSource;
  memoryPressureScope?: HosannaMemoryPressureScope;
  memoryUsagePercent?: number;
  nativeMemoryLevel?: string | number;
  /** Opaque transport identity used to collapse one native report replayed into shared task state. */
  memoryPressureDeliveryId?: string;
  simulated?: boolean;
  contentId?: string; // Optional content ID for the event
  mediaType?: DeeplinkMediaType; // Optional media type for the event
}

export interface ISystemTextToSpeechEventData {
  eventType: TextToSpeechEventType;
  id?: number; // Unique identifier for the TTS event - for eventTypes Started, Completed, Interrupted
  enabled?: true; // for eventType Enabled
  language?: string; // for eventType LanguageChanged
  voice?: string; // for eventType VoiceChanged
  rate?: number; // for eventType RateChanged
  volume?: number; // for eventType VolumeChanged
}

export interface ISystemMessageEventData {
  level: SystemMessageLevel;
  text: string;
}

/**
 * Abstraction of a raw roku event, which was received in main.brs
 * These events cannot be passed into scenegraph, as they are not
 * part of the scenegraph event system, so the main thread will translate
 * them into a useable format.
 *
 * Note, emulated web components, will package these up and send them directly to the main app, via HosannaAppUtils.getApp().onSystemEvent(), until we come up with an abstraction for that, and send the real event from the emulated web component.
 */
export interface ISystemEvent<T extends JsonData = JsonData> {
  type: SystemEventType;
  data: T;
}

export interface ILaunchArgs extends IDeeplinkArgs {
  /** Enables deterministic test-only runtime commands in non-production builds. */
  hsTestMode?: boolean | string;
  /** Identifies the exact test runtime that launched this app instance. */
  hsTestRunId?: string;
  /** Identifies the Hosanna platform flavour selected by the test runtime. */
  hsTestPlatform?: string;
  /** Test-only debugger host override used by devices that cannot reach localhost on the development machine. */
  hsTestDebugHost?: string;
  /** Test-only debugger device WebSocket port override. */
  hsTestDeviceAppPort?: number | string;
  /** Test-only debugger web WebSocket port override. */
  hsTestWebAppPort?: number | string;
  /** Test-only debugger management HTTP port override. */
  hsTestManagementPort?: number | string;
  mediaType?: DeeplinkMediaType | string;
  contentId?: string;
  /** Web: `?expression=tv|web|phone|tablet` — primary app/layout intent. */
  expression?: string;
  /** Selects an app config variant by short name, file name, or path. Web: `?appConfig=mobile`. */
  appConfig?: string;
  /** Selects the resolved build-config environment. Web: `?env=dev`; Roku may pass launch args. */
  env?: string;
  /** Selects an optional build-config profile. Web: `?profile=no-spinner`; Roku may pass launch args. */
  profile?: string;
  /** Selects the Roku or emulated web platform capability id. */
  platformId?: string;
  /**
   * Auto-launch a specific springboard rig on app start by button label or
   * view factory function name (e.g. `ButtonRig`). Overrides the stored
   * "auto open last screen" preference. Intended for agents/tests.
   *
   * Web: `?defaultSpringboardRig=ButtonRig`.
   */
  defaultSpringboardRig?: string;
  /** Prevents restoring the last opened screen when launch args should drive startup deterministically. */
  noAutoOpenLastScreen?: boolean | string;
  //TODO other launch args, like lastExitReason, etc..
}

export enum AggregateViewTransitionType {
  Fade = 'Fade',
  Simple = 'Simple',
  Slide = 'Slide',
}

export interface IAggregateViewTransitionParams {
  transitionType: AggregateViewTransitionType;
  transitionOptions?: JsonData; // Additional options for the transition, such as duration, easing, etc.
}
