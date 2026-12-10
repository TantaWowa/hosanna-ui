import type { IHosannaScreenInfo } from '@hs-src/hosanna-bridge-lib/api';
import { Key, PlatformType } from '@hs-src/hosanna-bridge-core/api';
import type { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IBuildConfig } from '@hs-src/hosanna-ui/views/lib/BuildConfig';
import { resolvePlatformCapabilitiesService } from '../platform-capabilities-service';
import { HsInputEventType, KeyState } from '../input/input-api';
import type { HsInputEvent, IInputAdapterManager } from '../input/input-api';

type DebugOverlayLaunchArgs = Record<string, unknown>;
type HorizontalDockSide = 'left' | 'right';
export type HosannaDebugOverlayTab = 'device' | 'display' | 'capabilities' | 'code';

const DEBUG_HANDLE_SIZE = 44;
const DEBUG_HANDLE_INITIAL_Y = 24;
const DEBUG_HANDLE_IDLE_DOCK_MS = 3000;
const DEBUG_HANDLE_DRAG_THRESHOLD = 4;
const DEBUG_PANEL_WIDTH = 496;
const DEBUG_PANEL_HEIGHT = 292;
const DEBUG_PANEL_TOP = 56;
const DEBUG_PANEL_MARGIN = 8;
const DEFAULT_DEBUG_OVERLAY_WIDTH = 1920;
const DEFAULT_DEBUG_OVERLAY_HEIGHT = 1080;
const DEBUG_FONT_BODY_SIZE = 12;
const DEBUG_FONT_TITLE_SIZE = 9;
const DEBUG_FONT_HANDLE_SIZE = 18;
const DEBUG_PANEL_CONTENT_X = 12;
const DEBUG_PANEL_TITLE_Y = 8;
const DEBUG_PANEL_TAB_Y = 30;
const DEBUG_PANEL_TAB_HEIGHT = 22;
const DEBUG_PANEL_TAB_GAP = 4;
const DEBUG_PANEL_BODY_Y = 60;
const DEBUG_CODE_BUTTON_HEIGHT = 24;
const DEBUG_CODE_BUTTON_WIDTH = 156;
const DEBUG_BODY_LINE_HEIGHT = 17;
const DEBUG_TV_PRESENTATION_SCALE = 2;
const DEBUG_OVERLAY_ACTIVATION_HOLD_MS = 5000;
const DEBUG_OVERLAY_NAV_REPEAT_MS = 180;
const DEBUG_OVERLAY_SCROLL_STEP = DEBUG_BODY_LINE_HEIGHT * 3;
const DEBUG_REMOTE_ACCENT_COLOR = '#00d8ffff';
const DEBUG_REMOTE_BODY_COLOR = '#00d8ff22';
const DEBUG_HANDLE_COLOR = '#ffffff';
const DEBUG_ACTIVE_COLOR = '#f6f8fa';
const DEBUG_INACTIVE_COLOR = '#273241dd';
const DEBUG_DARK_TEXT_COLOR = '#101820';

const DEBUG_OVERLAY_TABS: Array<{
  id: HosannaDebugOverlayTab;
  label: string;
  compactLabel: string;
  width: number;
}> = [
  { id: 'device', label: 'Device', compactLabel: 'Dev', width: 76 },
  { id: 'display', label: 'Display', compactLabel: 'Disp', width: 82 },
  { id: 'capabilities', label: 'Capabilities', compactLabel: 'Caps', width: 122 },
  { id: 'code', label: 'Code', compactLabel: 'Code', width: 58 },
];

interface DebugOverlayNode {
  id?: string;
  width?: number;
  height?: number;
  translation?: [number, number];
  scale?: [number, number];
  color?: string;
  text?: string;
  font?: string | DebugOverlayNode;
  horizAlign?: string;
  vertAlign?: string;
  visible?: boolean;
  maxLines?: number;
  wrap?: boolean;
  clippingRect?: [number, number, number, number];
  render?: () => void;
  createChild(type: string): DebugOverlayNode;
  appendChild?(child: DebugOverlayNode): boolean;
  removeChild?(child: DebugOverlayNode): boolean;
  getChildCount(): number;
  getChild(index: number): DebugOverlayNode | undefined;
  isSameNode?(node: DebugOverlayNode): boolean;
  size?: number;
  uri?: string;
  fallbackGlyph?: string;
  /** Non-Roku lifecycle hook retained on a surviving node across JS module reloads. */
  __hsDebugOverlayDispose?: () => void;
}

interface DebugOverlayPanelLayout {
  width: number;
  height: number;
  innerWidth: number;
  bodyHeight: number;
}

interface DebugOverlayTabLayout {
  id: HosannaDebugOverlayTab;
  label: string;
  renderedLabel: string;
  width: number;
}

export interface HosannaDebugOverlayOptions {
  launchArgs?: DebugOverlayLaunchArgs;
}

export interface HosannaDebugOverlaySnapshot {
  launch: {
    raw: DebugOverlayLaunchArgs;
    expanded: Record<string, unknown>;
  };
  device: {
    expression?: unknown;
    formFactor?: unknown;
    orientation?: unknown;
    designWidth?: unknown;
    designHeight?: unknown;
    deviceDpi?: unknown;
    screenInfo?: IHosannaScreenInfo | unknown;
  };
  renderer: Record<string, unknown>;
  capabilities: Record<string, unknown>;
  /** Development-only effective device state supplied by the web simulator. */
  emulation?: Record<string, unknown>;
  assets: {
    recentImageFailures: unknown[];
  };
  code: {
    hotReload: DebugHotReloadStatus;
  };
  runtime: {
    logLevel?: unknown;
    hotReloadStatus?: unknown;
    reloadAvailable: boolean;
    overlayExpanded: boolean;
    overlayInputCaptured: boolean;
    overlayActiveTab?: HosannaDebugOverlayTab;
    overlayRemoteTarget?: DebugOverlayRemoteTarget;
  };
}

export interface DebugHotReloadStatus {
  available: boolean;
  enabled: boolean;
  url?: string;
  version?: number | string;
  reloadCount?: number;
  lastLoadTimeMs?: number;
  lastReloadTimeMs?: number;
  message?: string;
}

export interface HosannaDebugOverlayTouchEvent {
  phase: 'start' | 'move' | 'end' | 'cancel';
  sceneX: number;
  sceneY: number;
  pointerId?: number;
  pointerType?: string;
  timestamp?: number;
}

interface DebugOverlayRuntime {
  launchArgs: DebugOverlayLaunchArgs;
  overlay: DebugOverlayNode;
  bubble?: DebugOverlayNode;
  bubbleLabel?: DebugOverlayNode;
  panel?: DebugOverlayNode;
  panelLayout: DebugOverlayPanelLayout;
  bodyScrollContainer?: DebugOverlayNode;
  bodyContent?: DebugOverlayNode;
  bodyFocusBackground?: DebugOverlayNode;
  body?: DebugOverlayNode;
  title?: DebugOverlayNode;
  panelBackground?: DebugOverlayNode;
  codeButton?: DebugOverlayNode;
  codeButtonLabel?: DebugOverlayNode;
  tabs: Partial<Record<HosannaDebugOverlayTab, {
    tab: DebugOverlayNode;
    label: DebugOverlayNode;
  }>>;
  activeTab: HosannaDebugOverlayTab;
  isExpanded: boolean;
  hasInputCapture: boolean;
  remoteTarget: DebugOverlayRemoteTarget;
  activationStartedAt?: number;
  activationSourceAdapter?: string;
  activationGestureId?: string;
  activationTriggered: boolean;
  swallowedKeyUntilRelease: Key;
  lastNavigationKey: Key;
  lastNavigationAt: number;
  dockController: DebugOverlayDockController;
  bodyScrollOffsetY: number;
  bodyContentHeight: number;
  activeTouch?: {
    pointerId: number;
    action: DebugOverlayTouchAction;
    startSceneY: number;
    startBodyScrollOffsetY: number;
  };
  isDisposed: boolean;
}

type DebugOverlayRemoteTarget = 'tabs' | 'body' | 'action';

type DebugOverlayTouchAction =
  | { type: 'toggle' }
  | { type: 'tab'; tab: HosannaDebugOverlayTab }
  | { type: 'hotReload' }
  | { type: 'bodyScroll' }
  | { type: 'consume' };

let activeDebugOverlayRuntime: DebugOverlayRuntime | undefined;

/**
 * Captures the debug overlay remote gesture before FocusManager dispatch.
 * The overlay deliberately owns logical focus only, so the app's real focus
 * target remains untouched and is automatically still current on release.
 */
export function handleHosannaDebugOverlayInputEvent(event: HsInputEvent): boolean {
  const runtime = activeDebugOverlayRuntime;
  if (!runtime || event.type !== HsInputEventType.Key) {
    return false;
  }

  if (event.key === Key.Play) {
    return handleDebugOverlayActivationInput(runtime, event);
  }

  if (runtime.swallowedKeyUntilRelease === event.key) {
    if (isDebugInputFinish(event.keyState)) {
      runtime.swallowedKeyUntilRelease = Key.None;
    }
    return true;
  }

  if (!runtime.hasInputCapture) {
    return false;
  }

  if (event.key === Key.Back && isDebugBackActivation(event.keyState)) {
    runtime.swallowedKeyUntilRelease = Key.Back;
    event.isInputCancelled = true;
    releaseDebugOverlayInput(runtime);
    return true;
  }

  if (isDebugNavigationKey(event.key) && shouldApplyDebugNavigation(runtime, event)) {
    applyDebugOverlayNavigation(runtime, event.key);
  }

  if (isDebugInputFinish(event.keyState) && runtime.lastNavigationKey === event.key) {
    runtime.lastNavigationKey = Key.None;
    runtime.lastNavigationAt = 0;
  }
  return true;
}

function handleDebugOverlayActivationInput(runtime: DebugOverlayRuntime, event: HsInputEvent): boolean {
  if (isDebugInputStart(event.keyState)) {
    runtime.activationStartedAt = event.timestamp;
    runtime.activationSourceAdapter = event.sourceAdapter;
    runtime.activationGestureId = event.longPress?.id;
    runtime.activationTriggered = false;
    return true;
  }

  if (event.longPress?.id && !runtime.activationGestureId) {
    runtime.activationGestureId = event.longPress.id;
  }

  if (event.keyState === KeyState.Press) {
    const wasCaptured = runtime.hasInputCapture;
    resetDebugOverlayActivation(runtime);
    return wasCaptured;
  }

  if (event.keyState === KeyState.Release) {
    const wasCaptured = runtime.hasInputCapture;
    resetDebugOverlayActivation(runtime);
    return wasCaptured;
  }

  if (event.keyState === KeyState.LongPress || event.keyState === KeyState.LongPressUpdate) {
    const startedAt = runtime.activationStartedAt ?? event.timestamp;
    const elapsedMs = event.longPress?.elapsedMs ?? Math.max(0, event.timestamp - startedAt);
    if (!runtime.activationTriggered && elapsedMs >= DEBUG_OVERLAY_ACTIVATION_HOLD_MS) {
      runtime.activationTriggered = true;
      event.isInputCancelled = true;
      toggleDebugOverlayInputCapture(runtime);
    }
    return true;
  }

  if (event.keyState === KeyState.LongPressEnd) {
    const startedAt = runtime.activationStartedAt ?? event.timestamp;
    const elapsedMs = Math.max(
      event.longPress?.elapsedMs ?? 0,
      Math.max(0, event.timestamp - startedAt),
    );
    if (!runtime.activationTriggered
      && event.longPress?.isCancelled !== true
      && elapsedMs >= DEBUG_OVERLAY_ACTIVATION_HOLD_MS) {
      runtime.activationTriggered = true;
      event.isInputCancelled = true;
      toggleDebugOverlayInputCapture(runtime);
    }
    const shouldReplayOrdinaryPlay = !runtime.activationTriggered
      && !runtime.hasInputCapture
      && event.longPress?.isCancelled !== true;
    resetDebugOverlayActivation(runtime);
    if (shouldReplayOrdinaryPlay) {
      replayOrdinaryPlayInput(event);
    }
    return true;
  }

  return runtime.hasInputCapture;
}

/**
 * A possible five-second activation must reserve Play while it is held, but a
 * completed shorter hold is still an ordinary Play/Pause action. The adapters
 * have already committed to LongPressEnd by then, so replay a clean press and
 * release through the normal manager rather than leaking long-press metadata.
 */
function replayOrdinaryPlayInput(sourceEvent: HsInputEvent): void {
  let inputAdapterManager: IInputAdapterManager | undefined;
  try {
    inputAdapterManager = AppUtils.resolve<IInputAdapterManager>('inputAdapterManager', false);
  } catch {
    return;
  }
  if (!inputAdapterManager) {
    return;
  }

  const pressEvent: HsInputEvent = {
    ...sourceEvent,
    keyState: KeyState.Press,
    phase: undefined,
    isKeyPress: true,
    isKeyRelease: false,
    longPress: undefined,
    preventDefault: false,
    consumed: false,
    isInputCancelled: false,
  };
  const releaseEvent: HsInputEvent = {
    ...pressEvent,
    keyState: KeyState.Release,
    phase: 'finish',
    isKeyPress: false,
    isKeyRelease: true,
  };
  inputAdapterManager.dispatchInputEvent(pressEvent);
  inputAdapterManager.dispatchInputEvent(releaseEvent);
}

function resetDebugOverlayActivation(runtime: DebugOverlayRuntime): void {
  runtime.activationStartedAt = undefined;
  runtime.activationSourceAdapter = undefined;
  runtime.activationGestureId = undefined;
  runtime.activationTriggered = false;
}

function toggleDebugOverlayInputCapture(runtime: DebugOverlayRuntime): void {
  if (runtime.hasInputCapture) {
    releaseDebugOverlayInput(runtime);
    return;
  }
  runtime.hasInputCapture = true;
  synchronizeDebugOverlaySystemInputCapture(true);
  runtime.remoteTarget = 'tabs';
  runtime.lastNavigationKey = Key.None;
  runtime.lastNavigationAt = 0;
  setDebugOverlayExpanded(runtime, true);
  applyDebugRemoteState(runtime);
  renderDebugRemoteState(runtime);
}

function releaseDebugOverlayInput(runtime: DebugOverlayRuntime): void {
  runtime.hasInputCapture = false;
  synchronizeDebugOverlaySystemInputCapture(false);
  runtime.remoteTarget = 'tabs';
  runtime.lastNavigationKey = Key.None;
  runtime.lastNavigationAt = 0;
  setDebugOverlayExpanded(runtime, false);
}

function isDebugInputStart(keyState: KeyState): boolean {
  return keyState === KeyState.None;
}

function isDebugInputFinish(keyState: KeyState): boolean {
  return keyState === KeyState.Release || keyState === KeyState.LongPressEnd;
}

function isDebugBackActivation(keyState: KeyState): boolean {
  return keyState === KeyState.None || keyState === KeyState.Press;
}

function isDebugNavigationKey(key: Key): boolean {
  return key === Key.Up
    || key === Key.Down
    || key === Key.Left
    || key === Key.Right
    || key === Key.Ok;
}

function shouldApplyDebugNavigation(runtime: DebugOverlayRuntime, event: HsInputEvent): boolean {
  if (event.key === Key.Ok) {
    return event.keyState === KeyState.None;
  }
  if (event.keyState === KeyState.None) {
    runtime.lastNavigationKey = event.key;
    runtime.lastNavigationAt = event.timestamp;
    return true;
  }
  if (event.keyState !== KeyState.LongPress && event.keyState !== KeyState.LongPressUpdate) {
    return false;
  }
  if (runtime.lastNavigationKey !== event.key || event.timestamp - runtime.lastNavigationAt >= DEBUG_OVERLAY_NAV_REPEAT_MS) {
    runtime.lastNavigationKey = event.key;
    runtime.lastNavigationAt = event.timestamp;
    return true;
  }
  return false;
}

function applyDebugOverlayNavigation(runtime: DebugOverlayRuntime, key: Key): void {
  if (runtime.remoteTarget === 'tabs') {
    if (key === Key.Left) {
      selectAdjacentDebugTab(runtime, -1);
    } else if (key === Key.Right) {
      selectAdjacentDebugTab(runtime, 1);
    } else if (key === Key.Down || key === Key.Ok) {
      runtime.remoteTarget = 'body';
      applyDebugRemoteState(runtime);
      renderDebugRemoteState(runtime);
    }
    return;
  }

  if (runtime.remoteTarget === 'action') {
    if (key === Key.Up) {
      runtime.remoteTarget = 'body';
      applyDebugRemoteState(runtime);
      renderDebugRemoteState(runtime);
    } else if (key === Key.Ok) {
      enableDebugOverlayHotReload(runtime);
    }
    return;
  }

  if (key === Key.Up) {
    if (runtime.bodyScrollOffsetY > 0) {
      setDebugBodyScrollOffset(runtime, runtime.bodyScrollOffsetY - DEBUG_OVERLAY_SCROLL_STEP);
    } else {
      runtime.remoteTarget = 'tabs';
      applyDebugRemoteState(runtime);
      renderDebugRemoteState(runtime);
    }
  } else if (key === Key.Down) {
    const maxOffset = debugBodyMaxScrollOffset(runtime);
    if (runtime.bodyScrollOffsetY < maxOffset) {
      setDebugBodyScrollOffset(runtime, runtime.bodyScrollOffsetY + DEBUG_OVERLAY_SCROLL_STEP);
    } else if (runtime.activeTab === 'code' && runtime.codeButton?.visible === true) {
      runtime.remoteTarget = 'action';
      applyDebugRemoteState(runtime);
      renderDebugRemoteState(runtime);
    }
  }
}

function selectAdjacentDebugTab(runtime: DebugOverlayRuntime, delta: number): void {
  let currentIndex = -1;
  for (let index = 0; index < DEBUG_OVERLAY_TABS.length; index++) {
    if (DEBUG_OVERLAY_TABS[index].id === runtime.activeTab) {
      currentIndex = index;
      break;
    }
  }
  if (currentIndex < 0) {
    currentIndex = 0;
  }
  const nextIndex = clamp(currentIndex + delta, 0, DEBUG_OVERLAY_TABS.length - 1);
  if (nextIndex !== currentIndex) {
    selectDebugOverlayTab(runtime, DEBUG_OVERLAY_TABS[nextIndex].id);
  }
}

function renderDebugRemoteState(runtime: DebugOverlayRuntime): void {
  const nodes = [
    runtime.overlay,
    runtime.bubble,
    runtime.bubbleLabel,
    runtime.panel,
    runtime.title,
    runtime.bodyFocusBackground,
    runtime.codeButton,
    runtime.codeButtonLabel,
  ].filter(Boolean) as DebugOverlayNode[];
  appendDebugTabNodes(nodes, runtime.tabs);
  renderNodes(...nodes);
}

export function isHosannaDebugOverlayEnabled(launchArgs: DebugOverlayLaunchArgs = {}): boolean {
  return isTruthyFlag(launchArgs.hosannaDebugOverlay)
    || isTruthyFlag(launchArgs.debugOverlay)
    || isTruthyFlag(readGlobalFlag('__HS_HOSANNA_DEBUG_OVERLAY'))
    || isTruthyFlag(readEnvironmentFlag('HS_HOSANNA_DEBUG_OVERLAY'))
    || isTruthyFlag(readBuildConfigFlag('hosannaDebugOverlay.isEnabled'))
    || isTruthyFlag(readBuildConfigFlag('debugOverlay.isEnabled'));
}

export function mountHosannaDebugOverlay(
  parent: unknown,
  options: HosannaDebugOverlayOptions = {}
): DebugOverlayNode | undefined {
  const launchArgs = options.launchArgs ?? {};
  const parentNode = parent as DebugOverlayNode;
  if (!isHosannaDebugOverlayEnabled(launchArgs)) {
    disposeActiveDebugOverlayRuntime();
    const existing = findDirectChildById(parentNode, 'hs_hosannaDebugOverlay');
    if (existing) {
      disposeRetainedDebugOverlayRuntime(existing);
    }
    synchronizeDebugOverlaySystemInputCapture(false);
    return undefined;
  }

  const existing = findDirectChildById(parentNode, 'hs_hosannaDebugOverlay');
  if (existing) {
    bringDebugOverlayToFront(parentNode, existing);
    updateExistingDebugOverlay(existing, launchArgs);
    return existing;
  }

  disposeActiveDebugOverlayRuntime();

  const overlay = createChild(parentNode, 'Group');
  overlay.id = 'hs_hosannaDebugOverlay';
  applyDebugOverlayPresentationScale(overlay, launchArgs);
  setDebugGroupSize(overlay, DEBUG_HANDLE_SIZE, DEBUG_HANDLE_SIZE);
  overlay.translation = [-readDebugHiddenHandleOffset(overlay), DEBUG_HANDLE_INITIAL_Y];
  overlay.visible = true;
  const handleFont = createDebugFont(overlay, 'hs_hosannaDebugHandleFont', DEBUG_FONT_HANDLE_SIZE);
  const titleFont = createDebugFont(overlay, 'hs_hosannaDebugTitleFont', DEBUG_FONT_TITLE_SIZE);
  const bodyFont = createDebugFont(overlay, 'hs_hosannaDebugBodyFont', DEBUG_FONT_BODY_SIZE);

  const bubble = createChild(overlay, 'Rectangle');
  bubble.id = 'hs_hosannaDebugBubble';
  bubble.width = DEBUG_HANDLE_SIZE;
  bubble.height = DEBUG_HANDLE_SIZE;
  bubble.translation = [0, 0];
  bubble.color = DEBUG_HANDLE_COLOR;

  const bubbleLabel = createChild(overlay, 'Label');
  bubbleLabel.id = 'hs_hosannaDebugBubbleLabel';
  bubbleLabel.width = DEBUG_HANDLE_SIZE;
  bubbleLabel.height = DEBUG_HANDLE_SIZE;
  bubbleLabel.translation = [0, 0];
  bubbleLabel.text = 'H';
  bubbleLabel.font = handleFont;
  bubbleLabel.horizAlign = 'center';
  bubbleLabel.vertAlign = 'center';
  bubbleLabel.color = '#000000';

  const panelLayout = readDebugPanelLayout();
  const panel = createChild(overlay, 'Group');
  panel.id = 'hs_hosannaDebugPanel';
  setDebugGroupSize(panel, panelLayout.width, panelLayout.height);
  panel.translation = [0, DEBUG_PANEL_TOP];
  panel.visible = false;

  const panelBackground = createChild(panel, 'Rectangle');
  panelBackground.id = 'hs_hosannaDebugPanelBackground';
  panelBackground.width = panelLayout.width;
  panelBackground.height = panelLayout.height;
  panelBackground.color = '#101820dd';

  const title = createChild(panel, 'Label');
  title.id = 'hs_hosannaDebugPanelTitle';
  title.width = panelLayout.innerWidth;
  title.height = 18;
  title.translation = [DEBUG_PANEL_CONTENT_X, DEBUG_PANEL_TITLE_Y];
  title.text = 'Hosanna Debug';
  title.font = titleFont;
  title.color = DEBUG_ACTIVE_COLOR;
  title.maxLines = 1;

  const tabs: DebugOverlayRuntime['tabs'] = {};
  const tabLayout = resolveDebugOverlayTabLayout(panelLayout.innerWidth);
  let tabX = DEBUG_PANEL_CONTENT_X;
  for (const tabSpec of tabLayout) {
    const tabNode = createChild(panel, 'Rectangle');
    tabNode.id = `hs_hosannaDebugTab_${tabSpec.id}`;
    tabNode.width = tabSpec.width;
    tabNode.height = DEBUG_PANEL_TAB_HEIGHT;
    tabNode.translation = [tabX, DEBUG_PANEL_TAB_Y];
    tabNode.color = DEBUG_INACTIVE_COLOR;

    const tabLabel = createChild(panel, 'Label');
    tabLabel.id = `hs_hosannaDebugTabLabel_${tabSpec.id}`;
    tabLabel.width = tabSpec.width;
    tabLabel.height = DEBUG_PANEL_TAB_HEIGHT;
    tabLabel.translation = [tabX, DEBUG_PANEL_TAB_Y];
    tabLabel.text = tabSpec.renderedLabel;
    tabLabel.font = titleFont;
    tabLabel.color = DEBUG_ACTIVE_COLOR;
    tabLabel.horizAlign = 'center';
    tabLabel.vertAlign = 'center';
    tabLabel.maxLines = 1;
    tabs[tabSpec.id] = { tab: tabNode, label: tabLabel };
    tabX += tabSpec.width + DEBUG_PANEL_TAB_GAP;
  }

  const bodyFocusBackground = createChild(panel, 'Rectangle');
  bodyFocusBackground.id = 'hs_hosannaDebugBodyFocus';
  bodyFocusBackground.width = panelLayout.innerWidth + 4;
  bodyFocusBackground.height = panelLayout.bodyHeight + 4;
  bodyFocusBackground.translation = [DEBUG_PANEL_CONTENT_X - 2, DEBUG_PANEL_BODY_Y - 2];
  bodyFocusBackground.color = DEBUG_REMOTE_BODY_COLOR;
  bodyFocusBackground.visible = false;

  const bodyScrollContainer = createChild(panel, 'Group');
  bodyScrollContainer.id = 'hs_hosannaDebugBodyScrollContainer';
  setDebugGroupSize(bodyScrollContainer, panelLayout.innerWidth, panelLayout.bodyHeight);
  bodyScrollContainer.translation = [DEBUG_PANEL_CONTENT_X, DEBUG_PANEL_BODY_Y];
  bodyScrollContainer.clippingRect = [0, 0, panelLayout.innerWidth, panelLayout.bodyHeight];
  configureDebugBodyScrollContainer(bodyScrollContainer);

  const bodyContent = createChild(bodyScrollContainer, 'Group');
  bodyContent.id = 'hs_hosannaDebugBodyContent';
  setDebugGroupSize(bodyContent, panelLayout.innerWidth, panelLayout.bodyHeight);
  bodyContent.translation = [0, 0];

  const body = createChild(bodyContent, 'Label');
  body.id = 'hs_hosannaDebugPanelBody';
  body.width = panelLayout.innerWidth;
  body.height = panelLayout.bodyHeight;
  body.translation = [0, 0];
  body.text = '';
  body.font = bodyFont;
  body.color = '#d7f5ff';
  body.maxLines = 64;
  body.wrap = true;

  const codeButton = createChild(panel, 'Rectangle');
  codeButton.id = 'hs_hosannaDebugEnableHotReloadButton';
  codeButton.width = DEBUG_CODE_BUTTON_WIDTH;
  codeButton.height = DEBUG_CODE_BUTTON_HEIGHT;
  codeButton.translation = [DEBUG_PANEL_CONTENT_X, panelLayout.height - DEBUG_CODE_BUTTON_HEIGHT - DEBUG_PANEL_MARGIN];
  codeButton.color = DEBUG_ACTIVE_COLOR;
  codeButton.visible = false;

  const codeButtonLabel = createChild(panel, 'Label');
  codeButtonLabel.id = 'hs_hosannaDebugEnableHotReloadButtonLabel';
  codeButtonLabel.width = DEBUG_CODE_BUTTON_WIDTH;
  codeButtonLabel.height = DEBUG_CODE_BUTTON_HEIGHT;
  codeButtonLabel.translation = [DEBUG_PANEL_CONTENT_X, panelLayout.height - DEBUG_CODE_BUTTON_HEIGHT - DEBUG_PANEL_MARGIN];
  codeButtonLabel.text = 'Enable hot reload';
  codeButtonLabel.font = titleFont;
  codeButtonLabel.color = DEBUG_DARK_TEXT_COLOR;
  codeButtonLabel.horizAlign = 'center';
  codeButtonLabel.vertAlign = 'center';
  codeButtonLabel.maxLines = 1;
  codeButtonLabel.visible = false;

  const dockController = ensureDockController(overlay, panel, true);
  const runtime = createDebugOverlayRuntime({
    launchArgs,
    overlay,
    bubble,
    bubbleLabel,
    panel,
    panelLayout,
    bodyScrollContainer,
    bodyContent,
    bodyFocusBackground,
    body,
    title,
    panelBackground,
    codeButton,
    codeButtonLabel,
    tabs,
    dockController,
  });
  synchronizeDebugOverlaySystemInputCapture(false);
  activeDebugOverlayRuntime = runtime;

  refreshDebugOverlayRuntime(runtime);
  installWebHandleInteractions([bubble, bubbleLabel], dockController, toggleActiveDebugOverlayFromPointer);
  installWebTabInteractions(runtime);
  installWebHotReloadButtonInteractions(runtime);
  installRuntimeHooks();
  return overlay;
}

export function collectHosannaDebugOverlaySnapshot(
  launchArgs: DebugOverlayLaunchArgs = activeDebugOverlayRuntime?.launchArgs ?? {}
): HosannaDebugOverlaySnapshot {
  const aa = readGlobalAA();
  const device = readHosannaDevice();
  const deviceLayout = device?.layoutInfo;
  const capabilities = readPlatformCapabilities();
  const activeRuntime = activeDebugOverlayRuntime;
  return {
    launch: {
      raw: launchArgs,
      expanded: {
        ...launchArgs,
        platformId: launchArgs.platformId
          ?? capabilities.platformId
          ?? AppUtils.getPlatform(),
      },
    },
    device: {
      expression: aa?.__hs_expression ?? device?.expression,
      formFactor: aa?.__hs_form_factor ?? deviceLayout?.mode,
      orientation: aa?.__hs_device_orientation ?? device?.deviceLayoutOrientation,
      designWidth: aa?.__hs_design_width ?? deviceLayout?.designWidth ?? device?.resolutionInfo?.width,
      designHeight: aa?.__hs_design_height ?? deviceLayout?.designHeight ?? device?.resolutionInfo?.height,
      deviceDpi: aa?.__hs_device_dpi ?? device?.deviceDpi,
      screenInfo: aa?.__hs_screen_info ?? device?.screenInfo,
    },
    renderer: readRendererMetrics(),
    capabilities,
    emulation: readWebDeviceEmulationSnapshot(),
    assets: {
      recentImageFailures: readArrayGlobal('__hs_recent_image_failures'),
    },
    code: {
      hotReload: readHotReloadStatus(),
    },
    runtime: {
      logLevel: aa?.__hs_log_level ?? readGlobalFlag('__HS_LOG_LEVEL'),
      hotReloadStatus: readGlobalFlag('__HS_HOT_RELOAD_STATUS'),
      reloadAvailable: typeof readGlobalFlag('__hs_reload_bundle') === 'function'
        || typeof readGlobalFlag('__hs_reload_code') === 'function',
      overlayExpanded: activeRuntime?.isExpanded === true,
      overlayInputCaptured: activeRuntime?.hasInputCapture === true,
      overlayActiveTab: activeRuntime?.activeTab,
      overlayRemoteTarget: activeRuntime?.remoteTarget,
    },
  };
}

function formatSnapshot(snapshot: HosannaDebugOverlaySnapshot, selectedTab: HosannaDebugOverlayTab = 'device'): string {
  switch (selectedTab) {
    case 'display':
      return formatDisplaySnapshot(snapshot);
    case 'capabilities':
      return formatCapabilitiesSnapshot(snapshot);
    case 'code':
      return formatCodeSnapshot(snapshot);
    case 'device':
    default:
      return formatDeviceSnapshot(snapshot);
  }
}

function formatDeviceSnapshot(snapshot: HosannaDebugOverlaySnapshot): string {
  const launch = snapshot.launch.expanded;
  const emulation = snapshot.emulation;
  return [
    ...(emulation ? formatEmulatedDeviceSummary(emulation) : []),
    `Expression: ${formatUnknown(snapshot.device.expression)}`,
    `Detected device: ${formatUnknown(snapshot.device.formFactor)} ${formatUnknown(snapshot.device.orientation)}`,
    `Platform: ${formatUnknown(launch.platformId)}`,
    `App/config: ${formatLaunchArgs(launch)}`,
    `Args: ${compactJson(snapshot.launch.raw)}`,
  ].join('\n');
}

function formatDisplaySnapshot(snapshot: HosannaDebugOverlaySnapshot): string {
  const screen = snapshot.device.screenInfo as Partial<IHosannaScreenInfo> | undefined;
  const safe = screen?.safeAreaInsets;
  return [
    `Design: ${formatUnknown(snapshot.device.designWidth)}x${formatUnknown(snapshot.device.designHeight)}`,
    `Resolution: ${formatUnknown(screen?.viewportWidth)}x${formatUnknown(screen?.viewportHeight)}`,
    `Screen: ${formatUnknown(screen?.screenWidth)}x${formatUnknown(screen?.screenHeight)}`,
    `DPR/DPI: ${formatUnknown(screen?.devicePixelRatio)} / ${formatUnknown(snapshot.device.deviceDpi)}`,
    `Safe area: ${safe ? `t=${safe.top} r=${safe.right} b=${safe.bottom} l=${safe.left}` : 'none'}`,
    `Renderer: ${formatRenderer(snapshot.renderer)}`,
    `Assets: failures=${snapshot.assets.recentImageFailures.length}`,
  ].join('\n');
}

function formatCapabilitiesSnapshot(snapshot: HosannaDebugOverlaySnapshot): string {
  const capabilities = snapshot.capabilities;
  const input = readRecord(capabilities.input);
  return [
    ...(snapshot.emulation ? formatEmulatedCapabilitySummary(snapshot.emulation) : []),
    `Platform: ${formatUnknown(capabilities.platformId)}`,
    `Runtime: ${formatUnknown(capabilities.runtime)} os=${formatUnknown(capabilities.os)} form=${formatUnknown(capabilities.formFactor)}`,
    `Input: touch=${formatBool(input.touch)} mouse=${formatBool(input.mouse)} keyboard=${formatBool(input.keyboard)} remote=${formatBool(input.remote)}`,
    `Video: ${formatCapabilityGroup(capabilities.video)}`,
    `Storage: ${formatCapabilityGroup(capabilities.storage)}`,
    `Runtime support: reload=${snapshot.runtime.reloadAvailable ? 'yes' : 'no'} log=${formatUnknown(snapshot.runtime.logLevel)}`,
  ].join('\n');
}

function formatEmulatedDeviceSummary(emulation: Record<string, unknown>): string[] {
  const identity = readRecord(emulation.identity);
  const runtime = readRecord(emulation.runtime ?? emulation.state);
  const network = readRecord(runtime.network);
  const lifecycle = readRecord(runtime.lifecycle);
  const memory = readRecord(runtime.memory);
  const displayName = identity.displayName ?? identity.model ?? emulation.presetId;
  const manufacturer = identity.manufacturer;
  const model = identity.model;
  const identityText = formatEmulatedIdentity(manufacturer, model);
  const connectionType = network.connectionType ?? 'unknown';
  const connected = network.internetReachable ?? network.connected;
  return [
    `Emulated: ${formatUnknown(displayName)} (${formatUnknown(emulation.profileId)})`,
    `Identity: ${identityText || 'unknown'} os=${formatOsVersion(identity.osVersion)}`,
    `State: network=${String(connectionType)}/${formatBool(connected)} lifecycle=${formatUnknown(lifecycle.state)} locked=${formatBool(lifecycle.locked)} memory=${formatUnknown(memory.level)}`,
  ];
}

function formatEmulatedCapabilitySummary(emulation: Record<string, unknown>): string[] {
  const groups: readonly [string, readonly string[]][] = [
    ['Input', ['touch', 'mouse', 'keyboard', 'hardwareKeyboard', 'remote', 'gamepad']],
    ['Connectivity', ['wifi', 'ethernet']],
    ['Services', ['deepLinks']],
    ['Accessibility', ['screenReader', 'captions', 'reducedMotion']],
    ['System', ['memoryPressure']],
    ['Output', ['hdr', 'hdmi']],
  ];
  const lines = [
    `Emulated profile: ${formatUnknown(emulation.profileId)} preset=${formatUnknown(emulation.presetId)} rev=${formatUnknown(emulation.revision)}`,
  ];
  for (const [label, ids] of groups) {
    lines.push(...formatEmulatedCapabilityGroupLines(emulation, label, ids));
  }
  return lines;
}

function formatEmulatedIdentity(manufacturer: unknown, model: unknown): string {
  const manufacturerText = isPresent(manufacturer) ? String(manufacturer) : '';
  const modelText = isPresent(model) ? String(model) : '';
  if (!manufacturerText) {
    if (modelText) return modelText;
    return 'unknown';
  }
  if (!modelText) return manufacturerText;
  if (modelText.toLowerCase().startsWith(manufacturerText.toLowerCase())) return modelText;
  return `${manufacturerText} ${modelText}`;
}

function formatEmulatedCapabilityGroupLines(
  emulation: Record<string, unknown>,
  label: string,
  capabilityIds: readonly string[],
): string[] {
  const lines = [`${label}:`];
  let current = '  ';
  for (const id of capabilityIds) {
    const token = `${id}=${formatBool(readEmulatedCapability(emulation, id))}`;
    if (current.length > 2 && current.length + token.length + 1 > 42) {
      lines.push(current);
      current = '  ';
    }
    current += `${current.length > 2 ? ' ' : ''}${token}`;
  }
  if (current.length > 2) lines.push(current);
  return lines;
}

function readEmulatedCapability(emulation: Record<string, unknown>, id: string): unknown {
  const capabilities = readRecord(emulation.capabilities);
  const direct = capabilities[id];
  if (direct && typeof direct === 'object') {
    const status = readRecord(direct);
    return status.available ?? status.supported;
  }
  if (direct !== undefined) {
    return direct;
  }
  return readRecord(emulation.supported)[id];
}

function formatOsVersion(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  const version = readRecord(value);
  const parts = [version.major, version.minor, version.revision].filter(isPresent);
  return parts.length > 0 ? parts.join('.') : 'unknown';
}

function isPresent(value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  return typeof value !== 'string' || value.length > 0;
}

function formatCodeSnapshot(snapshot: HosannaDebugOverlaySnapshot): string {
  const status = snapshot.code.hotReload;
  return [
    `Hot reload: ${status.available ? 'available' : 'unavailable'}/${status.enabled ? 'on' : 'off'}`,
    `Version: ${formatUnknown(status.version)}`,
    `Reloads: ${formatUnknown(status.reloadCount)}`,
    `Last load: ${formatTime(status.lastLoadTimeMs)}`,
    `Last reload: ${formatTime(status.lastReloadTimeMs)}`,
    `URL: ${status.url || 'none'}`,
    `Message: ${status.message || 'ok'}`,
  ].join('\n');
}

function formatLaunchArgs(args: Record<string, unknown>): string {
  const parts = [
    formatKeyValue('app', args.app ?? args.appId),
    formatKeyValue('platform', args.platformId),
    formatKeyValue('expr', args.expression),
    formatKeyValue('config', args.appConfig),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : compactJson(args);
}

function formatRenderer(renderer: Record<string, unknown>): string {
  const surfaceWidth = renderer.surfaceWidth;
  const surfaceHeight = renderer.surfaceHeight;
  const designWidth = renderer.designWidth;
  const designHeight = renderer.designHeight;
  const scaleX = formatNumber(renderer.scaleX);
  const scaleY = formatNumber(renderer.scaleY);
  if (surfaceWidth || surfaceHeight || designWidth || designHeight || scaleX || scaleY) {
    return `surface=${String(surfaceWidth)}x${String(surfaceHeight)} design=${String(designWidth)}x${String(designHeight)} scale=${scaleX ?? '?'}x${scaleY ?? '?'}`;
  }
  return JSON.stringify(renderer);
}

function formatCapabilityGroup(value: unknown): string {
  const record = readRecord(value);
  const parts = Object.entries(record)
    .slice(0, 5)
    .map(([key, entry]) => `${key}=${formatBool(entry)}`);
  return parts.length > 0 ? parts.join(' ') : 'unknown';
}

function formatBool(value: unknown): string {
  if (typeof value === 'boolean') {
    return value ? 'yes' : 'no';
  }
  if (value == null) {
    return '?';
  }
  return String(value);
}

function formatUnknown(value: unknown): string {
  if (value === undefined || value === null || (typeof value === 'string' && value.length === 0)) {
    return 'unknown';
  }
  return String(value);
}

function formatTime(value: unknown): string {
  const millis = numberOr(value, -1);
  if (!Number.isFinite(millis) || millis <= 0) {
    return 'never';
  }
  return new Date(millis).toISOString().replace('T', ' ').slice(0, 19);
}

function compactJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function formatKeyValue(key: string, value: unknown): string | undefined {
  if (value === undefined || value === null || (typeof value === 'string' && value.length === 0)) {
    return undefined;
  }
  return `${key}=${String(value)}`;
}

function formatNumber(value: unknown): string | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined;
  }
  return value.toFixed(2) || '0.00';
}

function createDebugOverlayRuntime(options: {
  launchArgs: DebugOverlayLaunchArgs;
  overlay: DebugOverlayNode;
  bubble?: DebugOverlayNode;
  bubbleLabel?: DebugOverlayNode;
  panel?: DebugOverlayNode;
  panelLayout: DebugOverlayPanelLayout;
  bodyScrollContainer?: DebugOverlayNode;
  bodyContent?: DebugOverlayNode;
  bodyFocusBackground?: DebugOverlayNode;
  body?: DebugOverlayNode;
  title?: DebugOverlayNode;
  panelBackground?: DebugOverlayNode;
  codeButton?: DebugOverlayNode;
  codeButtonLabel?: DebugOverlayNode;
  tabs: DebugOverlayRuntime['tabs'];
  dockController: DebugOverlayDockController;
}): DebugOverlayRuntime {
  const runtime: DebugOverlayRuntime = {
    ...options,
    activeTab: 'device',
    isExpanded: false,
    hasInputCapture: false,
    remoteTarget: 'tabs',
    activationTriggered: false,
    swallowedKeyUntilRelease: Key.None,
    lastNavigationKey: Key.None,
    lastNavigationAt: 0,
    bodyScrollOffsetY: 0,
    bodyContentHeight: 0,
    isDisposed: false,
  };

  retainDebugOverlayRuntimeDisposer(runtime);
  return runtime;
}

function setDebugOverlayExpanded(runtime: DebugOverlayRuntime, expanded: boolean): void {
  runtime.isExpanded = expanded;
  applyDebugOverlayPresentationScale(runtime.overlay, runtime.launchArgs);
  const layout = runtime.panel
    ? applyDebugPanelLayout(
      runtime.panel,
      runtime.panelBackground,
      runtime.title,
      runtime.bodyScrollContainer,
      runtime.bodyContent,
      runtime.bodyFocusBackground,
      runtime.body,
      runtime.codeButton,
      runtime.codeButtonLabel
    )
    : readDebugPanelLayout();
  runtime.panelLayout = layout;
  applyDebugOverlayTabLayout(runtime.tabs, layout.innerWidth);
  runtime.dockController.setExpanded(expanded);
  setDebugGroupSize(
    runtime.overlay,
    expanded ? layout.width : DEBUG_HANDLE_SIZE,
    expanded ? DEBUG_PANEL_TOP + layout.height + DEBUG_PANEL_MARGIN : DEBUG_HANDLE_SIZE,
  );
  if (runtime.panel) {
    runtime.panel.visible = expanded;
  }
  if (!expanded) {
    if (runtime.hasInputCapture) {
      synchronizeDebugOverlaySystemInputCapture(false);
    }
    runtime.hasInputCapture = false;
    runtime.remoteTarget = 'tabs';
  }
  if (expanded) {
    refreshDebugOverlayRuntime(runtime);
  } else {
    applyDebugRemoteState(runtime);
  }
  renderNodes(...[
    runtime.overlay,
    runtime.panel,
    runtime.bodyScrollContainer,
    runtime.bodyContent,
    runtime.bodyFocusBackground,
    runtime.body,
    runtime.bubble,
    runtime.bubbleLabel,
    runtime.title,
  ].filter(Boolean) as DebugOverlayNode[]);
}

function selectDebugOverlayTab(runtime: DebugOverlayRuntime, selectedTab: HosannaDebugOverlayTab): string {
  runtime.activeTab = selectedTab;
  return refreshDebugOverlayRuntime(runtime);
}

function refreshDebugOverlayRuntime(runtime: DebugOverlayRuntime): string {
  applyDebugOverlayPresentationScale(runtime.overlay, runtime.launchArgs);
  const layout = runtime.panel
    ? applyDebugPanelLayout(
      runtime.panel,
      runtime.panelBackground,
      runtime.title,
      runtime.bodyScrollContainer,
      runtime.bodyContent,
      runtime.bodyFocusBackground,
      runtime.body,
      runtime.codeButton,
      runtime.codeButtonLabel,
    )
    : readDebugPanelLayout();
  runtime.panelLayout = layout;
  applyDebugOverlayTabLayout(runtime.tabs, layout.innerWidth);
  runtime.dockController.refreshLayout();
  if (runtime.isExpanded) {
    setDebugGroupSize(runtime.overlay, layout.width, DEBUG_PANEL_TOP + layout.height + DEBUG_PANEL_MARGIN);
  }
  const text = formatSnapshot(collectHosannaDebugOverlaySnapshot(runtime.launchArgs), runtime.activeTab);
  applyDebugBodyText(runtime, text);
  applyDebugRemoteState(runtime);
  const nodes = [
    runtime.bodyScrollContainer,
    runtime.bodyContent,
    runtime.bodyFocusBackground,
    runtime.body,
    runtime.bubble,
    runtime.bubbleLabel,
    runtime.title,
    runtime.codeButton,
    runtime.codeButtonLabel,
  ].filter(Boolean) as DebugOverlayNode[];
  appendDebugTabNodes(nodes, runtime.tabs);
  renderNodes(...nodes);
  return text;
}

function enableDebugOverlayHotReload(runtime: DebugOverlayRuntime): string {
  invokeHotReloadEnable();
  runtime.activeTab = 'code';
  return refreshDebugOverlayRuntime(runtime);
}

function disposeActiveDebugOverlayRuntime(): void {
  if (activeDebugOverlayRuntime) {
    disposeDebugOverlayRuntime(activeDebugOverlayRuntime);
  }
}

function disposeDebugOverlayRuntime(runtime: DebugOverlayRuntime): void {
  if (runtime.isDisposed) {
    return;
  }
  runtime.isDisposed = true;
  if (runtime.hasInputCapture) {
    synchronizeDebugOverlaySystemInputCapture(false);
  }
  runtime.hasInputCapture = false;
  runtime.activeTouch = undefined;
  resetDebugOverlayActivation(runtime);
  runtime.dockController.dispose();
  uninstallWebHandleInteractions(
    [runtime.bubble, runtime.bubbleLabel].filter(Boolean) as DebugOverlayNode[],
  );
  const actionNodes: DebugOverlayNode[] = [
    runtime.codeButton,
    runtime.codeButtonLabel,
  ].filter(Boolean) as DebugOverlayNode[];
  for (const tabSpec of DEBUG_OVERLAY_TABS) {
    const entry = runtime.tabs[tabSpec.id];
    if (entry) {
      actionNodes.push(entry.tab, entry.label);
    }
  }
  uninstallWebActionInteractions(actionNodes);
  clearRetainedDebugOverlayRuntimeDisposer(runtime);
  if (activeDebugOverlayRuntime?.overlay.isSameNode?.(runtime.overlay)) {
    activeDebugOverlayRuntime = undefined;
  }
}

function retainDebugOverlayRuntimeDisposer(runtime: DebugOverlayRuntime): void {
  if (__ROKU__) {
    return;
  }
  runtime.overlay.__hsDebugOverlayDispose = () => disposeDebugOverlayRuntime(runtime);
}

function disposeRetainedDebugOverlayRuntime(overlay: DebugOverlayNode): void {
  if (__ROKU__) {
    return;
  }
  overlay.__hsDebugOverlayDispose?.();
}

function clearRetainedDebugOverlayRuntimeDisposer(runtime: DebugOverlayRuntime): void {
  if (__ROKU__) {
    return;
  }
  runtime.overlay.__hsDebugOverlayDispose = undefined;
}

function applyDebugRemoteState(runtime: DebugOverlayRuntime): void {
  if (runtime.title) {
    runtime.title.text = runtime.hasInputCapture ? 'Hosanna Debug [REMOTE]' : 'Hosanna Debug';
    runtime.title.color = runtime.hasInputCapture ? DEBUG_REMOTE_ACCENT_COLOR : DEBUG_ACTIVE_COLOR;
  }
  if (runtime.bubble) {
    runtime.bubble.color = runtime.hasInputCapture ? DEBUG_REMOTE_ACCENT_COLOR : DEBUG_HANDLE_COLOR;
  }
  if (runtime.bubbleLabel) {
    runtime.bubbleLabel.color = '#000000';
  }
  for (const tabSpec of DEBUG_OVERLAY_TABS) {
    const entry = runtime.tabs[tabSpec.id];
    if (!entry) {
      continue;
    }
    const isActive = runtime.activeTab === tabSpec.id;
    const isRemoteFocused = runtime.hasInputCapture && runtime.remoteTarget === 'tabs' && isActive;
    entry.tab.color = isRemoteFocused
      ? DEBUG_REMOTE_ACCENT_COLOR
      : (isActive ? DEBUG_ACTIVE_COLOR : DEBUG_INACTIVE_COLOR);
    entry.label.color = isActive ? DEBUG_DARK_TEXT_COLOR : DEBUG_ACTIVE_COLOR;
  }
  const showCodeButton = runtime.activeTab === 'code';
  const isCodeActionFocused = showCodeButton && runtime.hasInputCapture && runtime.remoteTarget === 'action';
  if (runtime.bodyFocusBackground) {
    runtime.bodyFocusBackground.visible = runtime.hasInputCapture && runtime.remoteTarget === 'body';
  }
  if (runtime.codeButton) {
    runtime.codeButton.visible = showCodeButton;
    runtime.codeButton.color = isCodeActionFocused ? DEBUG_REMOTE_ACCENT_COLOR : DEBUG_ACTIVE_COLOR;
  }
  if (runtime.codeButtonLabel) {
    runtime.codeButtonLabel.visible = showCodeButton;
    runtime.codeButtonLabel.color = DEBUG_DARK_TEXT_COLOR;
  }
}

function appendDebugTabNodes(nodes: DebugOverlayNode[], tabs: DebugOverlayRuntime['tabs']): void {
  for (const tabSpec of DEBUG_OVERLAY_TABS) {
    const entry = tabs[tabSpec.id];
    if (entry) {
      nodes.push(entry.tab, entry.label);
    }
  }
}

function applyDebugBodyText(runtime: DebugOverlayRuntime, text: string): void {
  if (runtime.body) {
    runtime.body.text = text;
  }
  const viewportHeight = runtime.panelLayout.bodyHeight;
  const viewportWidth = runtime.panelLayout.innerWidth;
  const lineCount = estimateWrappedDebugBodyLines(text, viewportWidth);
  const contentHeight = Math.max(viewportHeight, lineCount * DEBUG_BODY_LINE_HEIGHT + 2);
  runtime.bodyContentHeight = contentHeight;
  runtime.bodyScrollOffsetY = clamp(runtime.bodyScrollOffsetY, 0, debugBodyMaxScrollOffset(runtime));

  if (runtime.bodyContent) {
    setDebugGroupSize(runtime.bodyContent, viewportWidth, contentHeight);
  }
  if (runtime.body) {
    runtime.body.width = viewportWidth;
    runtime.body.height = contentHeight;
    runtime.body.maxLines = lineCount + 2;
  }
  syncDebugBodyScrollPosition(runtime);
}

function estimateWrappedDebugBodyLines(text: string, viewportWidth: number): number {
  // SceneGraph/DOM labels wrap at slightly different glyph widths. Use a
  // conservative body-font estimate so the scroll range never undercounts
  // wrapped rows on compact preview surfaces.
  const estimatedCharacterWidth = Math.max(1, DEBUG_FONT_BODY_SIZE * 0.72);
  const charactersPerLine = Math.max(8, Math.floor(viewportWidth / estimatedCharacterWidth));
  let lineCount = 0;
  for (const line of text.split('\n')) {
    lineCount += Math.max(1, Math.ceil(line.length / charactersPerLine));
  }
  return Math.max(1, lineCount);
}

function setDebugBodyScrollOffset(runtime: DebugOverlayRuntime, offsetY: number): void {
  runtime.bodyScrollOffsetY = clamp(offsetY, 0, debugBodyMaxScrollOffset(runtime));
  syncDebugBodyScrollPosition(runtime);
}

function syncDebugBodyScrollPosition(runtime: DebugOverlayRuntime): void {
  if (runtime.bodyContent) {
    runtime.bodyContent.translation = [0, -runtime.bodyScrollOffsetY];
  }
  if (!__ROKU__) {
    const div = (runtime.bodyScrollContainer as { div?: DebugOverlayDomNode } | undefined)?.div;
    if (div && typeof div.scrollTop === 'number' && Math.abs(div.scrollTop - runtime.bodyScrollOffsetY) > 0.5) {
      div.scrollTop = runtime.bodyScrollOffsetY;
    }
  }
  renderNodes(...[runtime.bodyContent, runtime.body].filter(Boolean) as DebugOverlayNode[]);
}

function debugBodyMaxScrollOffset(runtime: DebugOverlayRuntime): number {
  return Math.max(0, runtime.bodyContentHeight - runtime.panelLayout.bodyHeight);
}

function configureDebugBodyScrollContainer(node: DebugOverlayNode): void {
  if (__ROKU__) {
    return;
  }
  const div = (node as { div?: DebugOverlayDomNode }).div;
  if (!div?.style) {
    return;
  }
  div.style.pointerEvents = 'auto';
  div.style.overflowY = 'auto';
  div.style.overflowX = 'hidden';
  div.style.touchAction = 'pan-y';
  div.style.overscrollBehavior = 'contain';
}

function installRuntimeHooks(): void {
  const target = readHostGlobal();
  if (!target) {
    return;
  }

  target.__hs_hosanna_debug_snapshot = collectActiveDebugOverlaySnapshot;
  target.__hs_hosanna_debug_dump = refreshActiveDebugOverlay;
  target.__hs_hosanna_debug_refresh = refreshActiveDebugOverlay;
  target.__hs_hosanna_debug_show = showActiveDebugOverlay;
  target.__hs_hosanna_debug_hide = hideActiveDebugOverlay;
  target.__hs_hosanna_debug_select_tab = selectActiveDebugOverlayTab;
  target.__hs_hosanna_debug_enable_hot_reload = enableActiveDebugOverlayHotReload;

  if (typeof target.__hs_hosanna_debug_reload !== 'function') {
    target.__hs_hosanna_debug_reload = invokeHostDebugReload;
  }
}

function invokeHostDebugReload(): void {
  const target = readHostGlobal();
  if (!target) {
    return;
  }
  const reloadBundle = target.__hs_reload_bundle;
  const reloadCode = target.__hs_reload_code;
  if (typeof reloadBundle === 'function') {
    reloadBundle();
  } else if (typeof reloadCode === 'function') {
    reloadCode();
  }
}

function collectActiveDebugOverlaySnapshot(): HosannaDebugOverlaySnapshot {
  return collectHosannaDebugOverlaySnapshot(activeDebugOverlayRuntime?.launchArgs);
}

function refreshActiveDebugOverlay(): string {
  return activeDebugOverlayRuntime ? refreshDebugOverlayRuntime(activeDebugOverlayRuntime) : '';
}

function showActiveDebugOverlay(): string {
  if (activeDebugOverlayRuntime) {
    setDebugOverlayExpanded(activeDebugOverlayRuntime, true);
  }
  return refreshActiveDebugOverlay();
}

function hideActiveDebugOverlay(): void {
  if (activeDebugOverlayRuntime) {
    setDebugOverlayExpanded(activeDebugOverlayRuntime, false);
  }
}

function selectActiveDebugOverlayTab(selectedTab: unknown): string {
  const runtime = activeDebugOverlayRuntime;
  if (!runtime) {
    return '';
  }
  if (!isDebugOverlayTab(selectedTab)) {
    return refreshDebugOverlayRuntime(runtime);
  }
  setDebugOverlayExpanded(runtime, true);
  return selectDebugOverlayTab(runtime, selectedTab);
}

function enableActiveDebugOverlayHotReload(): string {
  return activeDebugOverlayRuntime ? enableDebugOverlayHotReload(activeDebugOverlayRuntime) : '';
}

function toggleActiveDebugOverlayFromPointer(): void {
  const runtime = activeDebugOverlayRuntime;
  if (runtime) {
    setDebugOverlayExpanded(runtime, !runtime.isExpanded);
  }
}

class DebugOverlayDockController {
  private side: HorizontalDockSide = 'left';
  private isHandleVisible = false;
  private isExpanded = false;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private activePointerId: number | undefined;
  private dragStartClientX = 0;
  private dragStartClientY = 0;
  private dragStartTranslation: [number, number] = [0, DEBUG_HANDLE_INITIAL_Y];
  private dragScale = 1;
  private hasDragged = false;
  private swallowNextClick = false;
  private clickSuppressTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly overlay: DebugOverlayNode,
    private panel: DebugOverlayNode | undefined = undefined
  ) {
    this.syncFromTranslation();
  }

  initializeHidden(): void {
    const y = this.clampY(this.overlay.translation?.[1] ?? DEBUG_HANDLE_INITIAL_Y);
    this.side = 'left';
    this.isHandleVisible = false;
    this.setTranslation([this.hiddenX(), y]);
    this.updatePanelPlacement();
  }

  setPanel(panel: DebugOverlayNode | undefined): void {
    this.panel = panel;
    this.updatePanelPlacement();
  }

  dispose(): void {
    this.clearIdleTimer();
    this.clearClickSuppression();
    this.activePointerId = undefined;
  }

  refreshLayout(): void {
    const currentY = this.overlay.translation?.[1] ?? DEBUG_HANDLE_INITIAL_Y;
    const x = this.isHandleVisible ? this.visibleX() : this.hiddenX();
    this.setTranslation([x, this.clampY(currentY)]);
    this.updatePanelPlacement();
  }

  setExpanded(expanded: boolean): void {
    this.isExpanded = expanded;
    if (expanded) {
      this.reveal(false);
      this.clearIdleTimer();
    } else {
      this.updatePanelPlacement();
      this.scheduleIdleDock();
    }
  }

  handleClick(event: Event, onToggle: () => void): void {
    stopDebugEvent(event);

    if (this.hasDragged || this.swallowNextClick) {
      this.clearClickSuppression();
      return;
    }

    if (!this.isHandleVisible) {
      this.reveal(true);
      return;
    }

    this.clearIdleTimer();
    onToggle();
  }

  handlePointerDown(node: DebugOverlayNode, event: Event): void {
    const pointerEvent = event as PointerEvent;
    if (typeof pointerEvent.button === 'number' && pointerEvent.button !== 0) {
      return;
    }

    stopDebugEvent(event);
    this.clearIdleTimer();
    this.clearClickSuppressTimer();
    const wasHidden = !this.isHandleVisible;
    this.reveal(false);
    this.swallowNextClick = wasHidden;
    this.activePointerId = typeof pointerEvent.pointerId === 'number' ? pointerEvent.pointerId : 0;
    this.dragStartClientX = numberOr(pointerEvent.clientX, 0);
    this.dragStartClientY = numberOr(pointerEvent.clientY, 0);
    this.dragStartTranslation = this.overlay.translation ?? [this.visibleX(), DEBUG_HANDLE_INITIAL_Y];
    this.dragScale = getDebugExternalScale(node, this.overlay);
    this.hasDragged = false;

    const div = (node as { div?: DebugOverlayDomNode }).div;
    try {
      div?.setPointerCapture?.(this.activePointerId);
    } catch {
      // Pointer capture is a progressive enhancement for web dragging.
    }
  }

  handlePointerMove(event: Event): void {
    if (this.activePointerId === undefined) {
      return;
    }
    const pointerEvent = event as PointerEvent;
    if (typeof pointerEvent.pointerId === 'number' && pointerEvent.pointerId !== this.activePointerId) {
      return;
    }

    stopDebugEvent(event);
    const deltaX = (numberOr(pointerEvent.clientX, this.dragStartClientX) - this.dragStartClientX) / this.dragScale;
    const deltaY = (numberOr(pointerEvent.clientY, this.dragStartClientY) - this.dragStartClientY) / this.dragScale;
    if (Math.abs(deltaX) >= DEBUG_HANDLE_DRAG_THRESHOLD || Math.abs(deltaY) >= DEBUG_HANDLE_DRAG_THRESHOLD) {
      this.hasDragged = true;
      this.swallowNextClick = true;
    }

    const bounds = readDebugOverlayBounds();
    const visualHandleSize = readDebugVisualHandleSize(this.overlay);
    const x = clamp(this.dragStartTranslation[0] + deltaX, 0, bounds.width - visualHandleSize);
    const y = this.clampY(this.dragStartTranslation[1] + deltaY);
    this.setTranslation([Math.round(x), Math.round(y)]);
  }

  handlePointerUp(node: DebugOverlayNode, event: Event): void {
    if (this.activePointerId === undefined) {
      return;
    }
    const pointerEvent = event as PointerEvent;
    if (typeof pointerEvent.pointerId === 'number' && pointerEvent.pointerId !== this.activePointerId) {
      return;
    }

    stopDebugEvent(event);
    if (this.hasDragged) {
      this.snapVisibleToNearestHorizontalBorder();
    } else {
      this.reveal(!this.isExpanded);
    }

    const div = (node as { div?: DebugOverlayDomNode }).div;
    try {
      div?.releasePointerCapture?.(this.activePointerId);
    } catch {
      // Ignore browsers that do not support pointer capture release here.
    }

    this.activePointerId = undefined;
    if (this.swallowNextClick) {
      this.scheduleClickSuppressionClear();
    }
    this.scheduleIdleDock();
  }

  private reveal(scheduleIdle: boolean): void {
    const y = this.clampY(this.overlay.translation?.[1] ?? DEBUG_HANDLE_INITIAL_Y);
    this.isHandleVisible = true;
    this.setTranslation([this.visibleX(), y]);
    this.updatePanelPlacement();
    if (scheduleIdle && !this.isExpanded) {
      this.scheduleIdleDock();
    }
  }

  private snapVisibleToNearestHorizontalBorder(): void {
    const bounds = readDebugOverlayBounds();
    const current = this.overlay.translation ?? [0, DEBUG_HANDLE_INITIAL_Y];
    const centerX = current[0] + readDebugVisualHandleSize(this.overlay) / 2;
    this.side = centerX >= bounds.width / 2 ? 'right' : 'left';
    this.isHandleVisible = true;
    this.setTranslation([this.visibleX(), this.clampY(current[1])]);
    this.updatePanelPlacement();
  }

  private scheduleIdleDock(): void {
    this.clearIdleTimer();
    if (this.isExpanded || !this.isHandleVisible) {
      return;
    }
    this.idleTimer = setTimeout(() => this.dockHidden(), DEBUG_HANDLE_IDLE_DOCK_MS);
  }

  private dockHidden(): void {
    if (this.isExpanded || this.activePointerId !== undefined) {
      return;
    }
    const y = this.clampY(this.overlay.translation?.[1] ?? DEBUG_HANDLE_INITIAL_Y);
    this.isHandleVisible = false;
    this.setTranslation([this.hiddenX(), y]);
    this.updatePanelPlacement();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== undefined) {
      clearTimeout(this.idleTimer);
      this.idleTimer = undefined;
    }
  }

  private scheduleClickSuppressionClear(): void {
    this.clearClickSuppressTimer();
    this.clickSuppressTimer = setTimeout(() => this.clearClickSuppression(), 0);
  }

  private clearClickSuppression(): void {
    this.clearClickSuppressTimer();
    this.hasDragged = false;
    this.swallowNextClick = false;
  }

  private clearClickSuppressTimer(): void {
    if (this.clickSuppressTimer !== undefined) {
      clearTimeout(this.clickSuppressTimer);
      this.clickSuppressTimer = undefined;
    }
  }

  private syncFromTranslation(): void {
    const bounds = readDebugOverlayBounds();
    const visualHandleSize = readDebugVisualHandleSize(this.overlay);
    const x = this.overlay.translation?.[0] ?? -visualHandleSize / 2;
    this.side = x > bounds.width / 2 ? 'right' : 'left';
    this.isHandleVisible = x >= 0 && x <= bounds.width - visualHandleSize;
  }

  private setTranslation(translation: [number, number]): void {
    this.overlay.translation = translation;
    renderNode(this.overlay);
  }

  private visibleX(): number {
    const bounds = readDebugOverlayBounds();
    return this.side === 'right' ? bounds.width - readDebugVisualHandleSize(this.overlay) : 0;
  }

  private hiddenX(): number {
    const bounds = readDebugOverlayBounds();
    const visualHandleSize = readDebugVisualHandleSize(this.overlay);
    const hiddenOffset = readDebugHiddenHandleOffset(this.overlay);
    return this.side === 'right'
      ? bounds.width - (visualHandleSize - hiddenOffset)
      : -hiddenOffset;
  }

  private clampY(y: number): number {
    const bounds = readDebugOverlayBounds();
    const presentationScale = readDebugNodePresentationScale(this.overlay).y;
    const panelHeight = readDebugPanelLayout().height;
    const visualHeight = this.isExpanded
      ? Math.max(DEBUG_HANDLE_SIZE, DEBUG_PANEL_TOP + panelHeight) * presentationScale
      : DEBUG_HANDLE_SIZE * presentationScale;
    return Math.round(clamp(y, 0, Math.max(0, bounds.height - visualHeight)));
  }

  private updatePanelPlacement(): void {
    if (!this.panel) {
      return;
    }
    let panelWidth = readDebugPanelLayout().width;
    if (!__ROKU__) {
      panelWidth = numberOr(this.panel.width, panelWidth);
    }
    this.panel.translation = [
      this.side === 'right' ? DEBUG_HANDLE_SIZE - panelWidth : 0,
      DEBUG_PANEL_TOP,
    ];
    renderNode(this.panel);
  }
}

function ensureDockController(
  overlay: DebugOverlayNode,
  panel: DebugOverlayNode | undefined,
  initializeHidden = false
): DebugOverlayDockController {
  const dockController = new DebugOverlayDockController(overlay, panel);
  dockController.setPanel(panel);
  if (initializeHidden) {
    dockController.initializeHidden();
  }
  return dockController;
}

function installWebHandleInteractions(
  nodes: DebugOverlayNode[],
  dockController: DebugOverlayDockController,
  onToggle: () => void
): void {
  if (__ROKU__) {
    return;
  }
  for (const node of nodes) {
    const div = (node as { div?: DebugOverlayDomNode }).div;
    if (!div?.addEventListener) {
      continue;
    }
    div.__hsDebugHandleDispose?.();

    if (div.style) {
      div.style.pointerEvents = 'auto';
      div.style.cursor = 'grab';
      div.style.touchAction = 'none';
    }
    div.setAttribute?.('role', 'button');
    div.setAttribute?.('aria-label', 'Hosanna debug overlay');
    const onPointerDown = (event: Event): void => dockController.handlePointerDown(node, event);
    const onPointerMove = (event: Event): void => dockController.handlePointerMove(event);
    const onPointerUp = (event: Event): void => dockController.handlePointerUp(node, event);
    const onPointerCancel = (event: Event): void => dockController.handlePointerUp(node, event);
    const onClick = (event: Event): void => dockController.handleClick(event, onToggle);
    div.addEventListener('pointerdown', onPointerDown);
    div.addEventListener('pointermove', onPointerMove);
    div.addEventListener('pointerup', onPointerUp);
    div.addEventListener('pointercancel', onPointerCancel);
    div.addEventListener('touchstart', stopDebugEvent);
    div.addEventListener('click', onClick);
    const dispose = (): void => {
      div.removeEventListener?.('pointerdown', onPointerDown);
      div.removeEventListener?.('pointermove', onPointerMove);
      div.removeEventListener?.('pointerup', onPointerUp);
      div.removeEventListener?.('pointercancel', onPointerCancel);
      div.removeEventListener?.('touchstart', stopDebugEvent);
      div.removeEventListener?.('click', onClick);
      div.__hsDebugHandleDispose = undefined;
    };
    div.__hsDebugHandleDispose = dispose;
  }
}

function uninstallWebHandleInteractions(nodes: DebugOverlayNode[]): void {
  if (__ROKU__) {
    return;
  }
  for (const node of nodes) {
    const div = (node as { div?: DebugOverlayDomNode }).div;
    div?.__hsDebugHandleDispose?.();
  }
}

function installWebTabInteractions(runtime: DebugOverlayRuntime): void {
  if (__ROKU__) {
    return;
  }
  for (const tabSpec of DEBUG_OVERLAY_TABS) {
    const entry = runtime.tabs[tabSpec.id];
    if (!entry) {
      continue;
    }
    installWebClickAction([entry.tab, entry.label], `Hosanna debug ${tabSpec.label}`, () => {
      selectActiveDebugOverlayTab(tabSpec.id);
    });
  }
}

function installWebHotReloadButtonInteractions(runtime: DebugOverlayRuntime): void {
  if (__ROKU__) {
    return;
  }
  installWebClickAction(
    [runtime.codeButton, runtime.codeButtonLabel].filter(Boolean) as DebugOverlayNode[],
    'Enable Hosanna hot reload',
    enableActiveDebugOverlayHotReload
  );
}

function installWebClickAction(
  nodes: DebugOverlayNode[],
  ariaLabel: string,
  action: () => void
): void {
  if (__ROKU__) {
    return;
  }
  for (const node of nodes) {
    const div = (node as { div?: DebugOverlayDomNode }).div;
    if (!div?.addEventListener) {
      continue;
    }
    div.__hsDebugActionDispose?.();
    if (div.style) {
      div.style.pointerEvents = 'auto';
      div.style.cursor = 'pointer';
      div.style.touchAction = 'none';
    }
    div.setAttribute?.('role', 'button');
    div.setAttribute?.('aria-label', ariaLabel);
    const onPointerDown = (event: Event): void => {
      const pointerEvent = event as PointerEvent;
      if (typeof pointerEvent.button === 'number' && pointerEvent.button !== 0) {
        return;
      }
      stopDebugEvent(event);
      div.__hsDebugActivePointerId = typeof pointerEvent.pointerId === 'number' ? pointerEvent.pointerId : 0;
      div.__hsDebugSuppressClick = false;
    };
    const onPointerUp = (event: Event): void => {
      const pointerEvent = event as PointerEvent;
      const pointerId = typeof pointerEvent.pointerId === 'number' ? pointerEvent.pointerId : 0;
      if (div.__hsDebugActivePointerId !== pointerId) {
        return;
      }
      stopDebugEvent(event);
      div.__hsDebugActivePointerId = undefined;
      div.__hsDebugSuppressClick = true;
      action();
    };
    const onPointerCancel = (event: Event): void => {
      stopDebugEvent(event);
      div.__hsDebugActivePointerId = undefined;
    };
    const onClick = (event: Event): void => {
      stopDebugEvent(event);
      if (div.__hsDebugSuppressClick) {
        div.__hsDebugSuppressClick = false;
        return;
      }
      action();
    };
    div.addEventListener('pointerdown', onPointerDown);
    div.addEventListener('pointerup', onPointerUp);
    div.addEventListener('pointercancel', onPointerCancel);
    div.addEventListener('touchstart', stopDebugEvent);
    div.addEventListener('click', onClick);
    const dispose = (): void => {
      div.removeEventListener?.('pointerdown', onPointerDown);
      div.removeEventListener?.('pointerup', onPointerUp);
      div.removeEventListener?.('pointercancel', onPointerCancel);
      div.removeEventListener?.('touchstart', stopDebugEvent);
      div.removeEventListener?.('click', onClick);
      div.__hsDebugActivePointerId = undefined;
      div.__hsDebugSuppressClick = false;
      div.__hsDebugActionDispose = undefined;
    };
    div.__hsDebugActionDispose = dispose;
  }
}

function uninstallWebActionInteractions(nodes: DebugOverlayNode[]): void {
  if (__ROKU__) {
    return;
  }
  for (const node of nodes) {
    const div = (node as { div?: DebugOverlayDomNode }).div;
    div?.__hsDebugActionDispose?.();
  }
}

export function handleHosannaDebugOverlayTouch(event: HosannaDebugOverlayTouchEvent): boolean {
  const runtime = activeDebugOverlayRuntime;
  if (!runtime) {
    return false;
  }

  const pointerId = event.pointerId ?? 0;
  const point = normalizeDebugOverlayTouchPoint(runtime, event.sceneX, event.sceneY);
  if (event.phase === 'cancel') {
    if (runtime.activeTouch?.pointerId === pointerId) {
      runtime.activeTouch = undefined;
      return true;
    }
    return false;
  }

  if (event.phase === 'start') {
    const action = hitTestDebugOverlay(runtime, point.x, point.y);
    if (!action) {
      return false;
    }
    runtime.activeTouch = {
      pointerId,
      action,
      startSceneY: point.y,
      startBodyScrollOffsetY: runtime.bodyScrollOffsetY,
    };
    return true;
  }

  const activeTouch = runtime.activeTouch;
  if (!activeTouch || activeTouch.pointerId !== pointerId) {
    return false;
  }

  if (event.phase === 'move' && activeTouch.action.type === 'bodyScroll') {
    setDebugBodyScrollOffset(runtime, activeTouch.startBodyScrollOffsetY + activeTouch.startSceneY - point.y);
    return true;
  }

  if (event.phase === 'end') {
    const action = hitTestDebugOverlay(runtime, point.x, point.y);
    if (action && sameDebugTouchAction(activeTouch.action, action)) {
      performDebugTouchAction(runtime, activeTouch.action);
    }
    runtime.activeTouch = undefined;
  }

  return true;
}

function hitTestDebugOverlay(
  runtime: DebugOverlayRuntime,
  sceneX: number,
  sceneY: number
): DebugOverlayTouchAction | undefined {
  if (runtime.isExpanded && runtime.panel?.visible) {
    if (runtime.activeTab === 'code' && runtime.codeButton?.visible && pointInPanelNode(runtime, runtime.codeButton, sceneX, sceneY)) {
      return { type: 'hotReload' };
    }
    for (const tabSpec of DEBUG_OVERLAY_TABS) {
      const entry = runtime.tabs[tabSpec.id];
      if (entry && (pointInPanelNode(runtime, entry.tab, sceneX, sceneY) || pointInPanelNode(runtime, entry.label, sceneX, sceneY))) {
        return { type: 'tab', tab: tabSpec.id };
      }
    }
    if (runtime.bodyScrollContainer && pointInPanelNode(runtime, runtime.bodyScrollContainer, sceneX, sceneY)) {
      return { type: 'bodyScroll' };
    }
    if (pointInOverlayPanel(runtime, sceneX, sceneY)) {
      return { type: 'consume' };
    }
  }

  if (pointInOverlayNode(runtime.overlay, sceneX, sceneY, DEBUG_HANDLE_SIZE, DEBUG_HANDLE_SIZE)) {
    return { type: 'toggle' };
  }

  return undefined;
}

function normalizeDebugOverlayTouchPoint(
  runtime: DebugOverlayRuntime,
  sceneX: number,
  sceneY: number
): { x: number; y: number } {
  const renderedScale = readDebugNodeRenderedScale(runtime.overlay);
  const presentationScale = readDebugNodePresentationScale(runtime.overlay);
  const externalScale = {
    x: renderedScale.x / presentationScale.x,
    y: renderedScale.y / presentationScale.y,
  };
  if (Math.abs(externalScale.x - 1) < 0.01
    && Math.abs(externalScale.y - 1) < 0.01
    && Math.abs(presentationScale.x - 1) < 0.01
    && Math.abs(presentationScale.y - 1) < 0.01) {
    return { x: sceneX, y: sceneY };
  }
  const translation = runtime.overlay.translation ?? [0, 0];
  const designX = sceneX / externalScale.x;
  const designY = sceneY / externalScale.y;
  return {
    x: translation[0] + (designX - translation[0]) / presentationScale.x,
    y: translation[1] + (designY - translation[1]) / presentationScale.y,
  };
}

function performDebugTouchAction(runtime: DebugOverlayRuntime, action: DebugOverlayTouchAction): void {
  switch (action.type) {
    case 'tab':
      selectActiveDebugOverlayTab(action.tab);
      break;
    case 'hotReload':
      enableActiveDebugOverlayHotReload();
      break;
    case 'toggle':
      toggleActiveDebugOverlayFromPointer();
      break;
    case 'bodyScroll':
      break;
    default:
      break;
  }
}

function sameDebugTouchAction(left: DebugOverlayTouchAction, right: DebugOverlayTouchAction): boolean {
  if (left.type !== right.type) return false;
  if (left.type !== 'tab') return true;
  if (right.type !== 'tab') return false;
  return left.tab === right.tab;
}

interface DebugOverlayDomNode {
  style?: Partial<CSSStyleDeclaration>;
  scrollTop?: number;
  __hsDebugHandleDispose?: () => void;
  __hsDebugActionDispose?: () => void;
  __hsDebugActivePointerId?: number;
  __hsDebugSuppressClick?: boolean;
  addEventListener?: (eventName: string, listener: (event: Event) => void) => void;
  removeEventListener?: (eventName: string, listener: (event: Event) => void) => void;
  setAttribute?: (name: string, value: string) => void;
  setPointerCapture?: (pointerId: number) => void;
  releasePointerCapture?: (pointerId: number) => void;
  getBoundingClientRect?: () => { width: number; height: number };
}

function stopDebugEvent(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}

function renderNodes(...nodes: DebugOverlayNode[]): void {
  for (const node of nodes) {
    renderNode(node);
  }
}

function renderNode(node: DebugOverlayNode): void {
  if (__ROKU__) {
    return;
  }
  node.render?.();
}

function createChild(parent: DebugOverlayNode, nodeType: string): DebugOverlayNode {
  return parent.createChild(nodeType);
}

function createDebugFont(owner: DebugOverlayNode, id: string, size: number): DebugOverlayNode {
  // Roku resolves built-in font aliases through a Label's font field. Writing
  // the alias directly to a standalone Font node leaves rendered text blank.
  // Retain the resolver under the overlay because Roku can keep the returned
  // Font node coupled to the Label field that resolved it.
  const fontResolver = createChild(owner, 'Label');
  fontResolver.id = `${id}Resolver`;
  fontResolver.visible = false;
  fontResolver.font = 'font:SmallestSystemFont';
  const font = fontResolver.font as unknown as DebugOverlayNode;
  font.id = id;
  font.size = size;
  font.fallbackGlyph = '?';
  return font;
}

function setDebugGroupSize(node: DebugOverlayNode, width: number, height: number): void {
  // Roku Group nodes do not expose width/height fields. Web emulation does,
  // so only write the fields when the concrete node declares them.
  if (__ROKU__) {
    return;
  }
  if (node.width !== undefined) {
    node.width = width;
  }
  if (node.height !== undefined) {
    node.height = height;
  }
}

function findChildById(parent: DebugOverlayNode, id: string): DebugOverlayNode | undefined {
  const childCount = parent.getChildCount();
  for (let index = 0; index < childCount; index++) {
    const child = parent.getChild(index);
    if (!child) {
      continue;
    }
    if (child.id === id) {
      return child;
    }
    const nested = findChildById(child, id);
    if (nested) {
      return nested;
    }
  }
  return undefined;
}

function findDirectChildById(parent: DebugOverlayNode, id: string): DebugOverlayNode | undefined {
  const childCount = parent.getChildCount();
  for (let index = 0; index < childCount; index++) {
    const child = parent.getChild(index);
    if (child?.id === id) {
      return child;
    }
  }
  return undefined;
}

function bringDebugOverlayToFront(parent: DebugOverlayNode, overlay: DebugOverlayNode): void {
  const childCount = parent.getChildCount();
  let overlayIndex = -1;
  for (let index = 0; index < childCount; index++) {
    if (parent.getChild(index)?.id === overlay.id) {
      overlayIndex = index;
      break;
    }
  }
  if (overlayIndex < 0 || overlayIndex === childCount - 1) {
    return;
  }
  if (parent.removeChild?.(overlay)) {
    parent.appendChild?.(overlay);
  }
}

function updateExistingDebugOverlay(existing: DebugOverlayNode, launchArgs: DebugOverlayLaunchArgs): void {
  const activeRuntime = activeDebugOverlayRuntime;
  if (activeRuntime?.overlay.isSameNode?.(existing)) {
    activeRuntime.launchArgs = launchArgs;
    refreshDebugOverlayRuntime(activeRuntime);
    installWebHandleInteractions(
      [activeRuntime.bubble, activeRuntime.bubbleLabel].filter(Boolean) as DebugOverlayNode[],
      activeRuntime.dockController,
      toggleActiveDebugOverlayFromPointer,
    );
    installWebTabInteractions(activeRuntime);
    installWebHotReloadButtonInteractions(activeRuntime);
    installRuntimeHooks();
    return;
  }

  disposeActiveDebugOverlayRuntime();
  disposeRetainedDebugOverlayRuntime(existing);

  const panel = findChildById(existing, 'hs_hosannaDebugPanel');
  const panelBackground = findChildById(existing, 'hs_hosannaDebugPanelBackground');
  const title = findChildById(existing, 'hs_hosannaDebugPanelTitle');
  const bodyScrollContainer = findChildById(existing, 'hs_hosannaDebugBodyScrollContainer');
  const bodyContent = findChildById(existing, 'hs_hosannaDebugBodyContent');
  const existingBodyFocusBackground = findChildById(existing, 'hs_hosannaDebugBodyFocus');
  const body = findChildById(existing, 'hs_hosannaDebugPanelBody');
  const bubble = findChildById(existing, 'hs_hosannaDebugBubble');
  const bubbleLabel = findChildById(existing, 'hs_hosannaDebugBubbleLabel');
  const codeButton = findChildById(existing, 'hs_hosannaDebugEnableHotReloadButton');
  const codeButtonLabel = findChildById(existing, 'hs_hosannaDebugEnableHotReloadButtonLabel');
  const tabs: DebugOverlayRuntime['tabs'] = {};
  for (const tabSpec of DEBUG_OVERLAY_TABS) {
    const tabNode = findChildById(existing, `hs_hosannaDebugTab_${tabSpec.id}`);
    const label = findChildById(existing, `hs_hosannaDebugTabLabel_${tabSpec.id}`);
    if (tabNode && label) {
      tabs[tabSpec.id] = { tab: tabNode, label };
    }
  }
  const dockController = ensureDockController(existing, panel);
  const runtime = createDebugOverlayRuntime({
    launchArgs,
    overlay: existing,
    bubble,
    bubbleLabel,
    panel,
    panelLayout: readDebugPanelLayout(),
    bodyScrollContainer,
    bodyContent,
    bodyFocusBackground: existingBodyFocusBackground,
    body,
    title,
    panelBackground,
    codeButton,
    codeButtonLabel,
    tabs,
    dockController,
  });
  runtime.isExpanded = panel?.visible === true;
  dockController.setExpanded(runtime.isExpanded);
  synchronizeDebugOverlaySystemInputCapture(false);
  activeDebugOverlayRuntime = runtime;
  refreshDebugOverlayRuntime(runtime);

  installWebHandleInteractions(
    [bubble, bubbleLabel].filter(Boolean) as DebugOverlayNode[],
    dockController,
    toggleActiveDebugOverlayFromPointer,
  );
  installWebTabInteractions(runtime);
  installWebHotReloadButtonInteractions(runtime);
  installRuntimeHooks();
}

function readGlobalAA(): Record<string, unknown> | undefined {
  if (__ROKU__) {
    try {
      return GetGlobalAA() as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }

  const fn = (readHostGlobal() as { GetGlobalAA?: () => Record<string, unknown> } | undefined)?.GetGlobalAA;
  if (typeof fn !== 'function') return undefined;
  try {
    return fn();
  } catch {
    return undefined;
  }
}

function readDebugOverlayBounds(): { width: number; height: number } {
  const aa = readGlobalAA();
  const screen = aa?.__hs_screen_info as Partial<IHosannaScreenInfo> | undefined;
  return {
    width: numberOr(aa?.__hs_design_width, numberOr(screen?.viewportWidth, DEFAULT_DEBUG_OVERLAY_WIDTH)),
    height: numberOr(aa?.__hs_design_height, numberOr(screen?.viewportHeight, DEFAULT_DEBUG_OVERLAY_HEIGHT)),
  };
}

function applyDebugOverlayPresentationScale(
  overlay: DebugOverlayNode,
  launchArgs: DebugOverlayLaunchArgs,
): void {
  const presentationScale = readDebugOverlayPresentationScale(launchArgs);
  const currentScale = readDebugNodePresentationScale(overlay);
  if (currentScale.x === presentationScale && currentScale.y === presentationScale) {
    return;
  }
  overlay.scale = [presentationScale, presentationScale];
  renderNode(overlay);
}

function readDebugOverlayPresentationScale(launchArgs: DebugOverlayLaunchArgs): number {
  if (!isDebugOverlayTvSurface(launchArgs)) {
    return 1;
  }
  const bounds = readDebugOverlayBounds();
  const widthScale = bounds.width / DEBUG_PANEL_WIDTH;
  const heightScale = Math.max(0, bounds.height - DEBUG_HANDLE_INITIAL_Y)
    / (DEBUG_PANEL_TOP + DEBUG_PANEL_HEIGHT);
  return clamp(Math.min(widthScale, heightScale), 1, DEBUG_TV_PRESENTATION_SCALE);
}

function isDebugOverlayTvSurface(launchArgs: DebugOverlayLaunchArgs): boolean {
  if (__ROKU__) {
    return true;
  }
  const aa = readGlobalAA();
  if (isDebugTvValue(aa?.__hs_form_factor) || isDebugTvValue(aa?.__hs_expression)) {
    return true;
  }
  if (isDebugTvValue(launchArgs.formFactor) || isDebugTvValue(launchArgs.expression)) {
    return true;
  }
  const device = readHosannaDevice();
  if (isDebugTvValue(device?.layoutInfo?.mode) || isDebugTvValue(device?.expression)) {
    return true;
  }
  const capabilities = readPlatformCapabilities();
  return isDebugTvValue(capabilities.formFactor) || isDebugTvValue(capabilities.expression);
}

function isDebugTvValue(value: unknown): boolean {
  return typeof value === 'string' && value.toLowerCase() === 'tv';
}

function readDebugPanelLayout(): DebugOverlayPanelLayout {
  const bounds = readDebugOverlayBounds();
  const availableWidth = Math.max(DEBUG_HANDLE_SIZE, bounds.width - DEBUG_PANEL_MARGIN * 2);
  const availableHeight = Math.max(120, bounds.height - DEBUG_PANEL_TOP - DEBUG_PANEL_MARGIN);
  const width = Math.round(Math.min(DEBUG_PANEL_WIDTH, availableWidth));
  const height = Math.round(Math.min(DEBUG_PANEL_HEIGHT, availableHeight));
  return {
    width,
    height,
    innerWidth: Math.max(1, width - 24),
    bodyHeight: Math.max(1, height - DEBUG_PANEL_BODY_Y - DEBUG_CODE_BUTTON_HEIGHT - DEBUG_PANEL_MARGIN * 2),
  };
}

function resolveDebugOverlayTabLayout(innerWidth: number): DebugOverlayTabLayout[] {
  const gapWidth = DEBUG_PANEL_TAB_GAP * Math.max(0, DEBUG_OVERLAY_TABS.length - 1);
  let preferredWidth = gapWidth;
  for (const tabSpec of DEBUG_OVERLAY_TABS) {
    preferredWidth += tabSpec.width;
  }
  if (preferredWidth <= innerWidth) {
    return DEBUG_OVERLAY_TABS.map((tabSpec) => ({
      ...tabSpec,
      renderedLabel: tabSpec.label,
    }));
  }

  const availableWidth = Math.max(DEBUG_OVERLAY_TABS.length, Math.floor(innerWidth - gapWidth));
  const sharedWidth = Math.max(1, Math.floor(availableWidth / DEBUG_OVERLAY_TABS.length));
  const remainder = Math.max(0, availableWidth - sharedWidth * DEBUG_OVERLAY_TABS.length);
  return DEBUG_OVERLAY_TABS.map((tabSpec, index) => ({
    ...tabSpec,
    renderedLabel: tabSpec.compactLabel,
    width: sharedWidth + (index < remainder ? 1 : 0),
  }));
}

function applyDebugOverlayTabLayout(
  tabs: DebugOverlayRuntime['tabs'],
  innerWidth: number,
): void {
  let tabX = DEBUG_PANEL_CONTENT_X;
  for (const tabSpec of resolveDebugOverlayTabLayout(innerWidth)) {
    const entry = tabs[tabSpec.id];
    if (!entry) continue;
    entry.tab.width = tabSpec.width;
    entry.tab.translation = [tabX, DEBUG_PANEL_TAB_Y];
    entry.label.width = tabSpec.width;
    entry.label.translation = [tabX, DEBUG_PANEL_TAB_Y];
    entry.label.text = tabSpec.renderedLabel;
    tabX += tabSpec.width + DEBUG_PANEL_TAB_GAP;
  }
  const nodes: DebugOverlayNode[] = [];
  appendDebugTabNodes(nodes, tabs);
  renderNodes(...nodes);
}

function applyDebugPanelLayout(
  panel: DebugOverlayNode,
  panelBackground?: DebugOverlayNode,
  title?: DebugOverlayNode,
  bodyScrollContainer?: DebugOverlayNode,
  bodyContent?: DebugOverlayNode,
  bodyFocusBackground?: DebugOverlayNode,
  body?: DebugOverlayNode,
  codeButton?: DebugOverlayNode,
  codeButtonLabel?: DebugOverlayNode
): DebugOverlayPanelLayout {
  const layout = readDebugPanelLayout();
  setDebugGroupSize(panel, layout.width, layout.height);
  if (panelBackground) {
    panelBackground.width = layout.width;
    panelBackground.height = layout.height;
  }
  if (title) {
    title.width = layout.innerWidth;
  }
  if (bodyScrollContainer) {
    setDebugGroupSize(bodyScrollContainer, layout.innerWidth, layout.bodyHeight);
    bodyScrollContainer.translation = [DEBUG_PANEL_CONTENT_X, DEBUG_PANEL_BODY_Y];
    bodyScrollContainer.clippingRect = [0, 0, layout.innerWidth, layout.bodyHeight];
    configureDebugBodyScrollContainer(bodyScrollContainer);
  }
  if (bodyContent) {
    setDebugGroupSize(bodyContent, layout.innerWidth, numberOr(bodyContent.height, layout.bodyHeight));
  }
  if (bodyFocusBackground) {
    bodyFocusBackground.width = layout.innerWidth + 4;
    bodyFocusBackground.height = layout.bodyHeight + 4;
    bodyFocusBackground.translation = [DEBUG_PANEL_CONTENT_X - 2, DEBUG_PANEL_BODY_Y - 2];
  }
  if (body) {
    body.width = layout.innerWidth;
  }
  if (codeButton) {
    codeButton.translation = [
      DEBUG_PANEL_CONTENT_X,
      layout.height - DEBUG_CODE_BUTTON_HEIGHT - DEBUG_PANEL_MARGIN,
    ];
  }
  if (codeButtonLabel) {
    codeButtonLabel.translation = [
      DEBUG_PANEL_CONTENT_X,
      layout.height - DEBUG_CODE_BUTTON_HEIGHT - DEBUG_PANEL_MARGIN,
    ];
  }
  renderNodes(...[
    panel,
    panelBackground,
    title,
    bodyScrollContainer,
    bodyContent,
    bodyFocusBackground,
    body,
    codeButton,
    codeButtonLabel,
  ].filter(Boolean) as DebugOverlayNode[]);
  return layout;
}

function isDebugOverlayTab(value: unknown): value is HosannaDebugOverlayTab {
  return typeof value === 'string'
    && DEBUG_OVERLAY_TABS.some((tabSpec) => tabSpec.id === value);
}

function readPlatformCapabilities(): Record<string, unknown> {
  try {
    const capabilities = resolvePlatformCapabilitiesService();
    return capabilities && typeof capabilities === 'object'
      ? capabilities as unknown as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

function readHosannaDevice(): IHosannaDevice | undefined {
  try {
    return AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
  } catch {
    return undefined;
  }
}

function readWebDeviceEmulationSnapshot(): Record<string, unknown> | undefined {
  const reader = readGlobalFlag('__hs_web_device_emulation_snapshot');
  if (typeof reader !== 'function') {
    return undefined;
  }
  try {
    const snapshot = reader();
    return snapshot && typeof snapshot === 'object'
      ? snapshot as Record<string, unknown>
      : undefined;
  } catch {
    return undefined;
  }
}

function readHotReloadStatus(): DebugHotReloadStatus {
  const globalStatus = readGlobalFlag('__HS_HOT_RELOAD_STATUS');
  if (globalStatus && typeof globalStatus === 'object') {
    return normalizeHotReloadStatus({ ok: true, value: globalStatus });
  }

  const reloadAvailable = typeof readGlobalFlag('__hs_reload_bundle') === 'function'
    || typeof readGlobalFlag('__hs_reload_code') === 'function'
    || typeof readGlobalFlag('__hs_hosanna_debug_reload') === 'function';
  return {
    available: reloadAvailable,
    enabled: isTruthyFlag(readGlobalFlag('__HS_HOT_RELOAD_ENABLED')),
    message: reloadAvailable ? 'legacy reload helper available' : 'hot reload unavailable',
  };
}

function invokeHotReloadEnable(): DebugHotReloadStatus {
  const target = readHostGlobal();
  if (!target) {
    return {
      available: false,
      enabled: false,
      message: 'hot reload unavailable',
    };
  }

  const reloadBundle = target.__hs_reload_bundle;
  const reloadCode = target.__hs_reload_code;
  if (typeof reloadBundle === 'function') {
    reloadBundle();
    return normalizeHotReloadStatus({ ok: true, value: { available: true, enabled: true, message: 'legacy reload invoked' } });
  }
  if (typeof reloadCode === 'function') {
    reloadCode();
    return normalizeHotReloadStatus({ ok: true, value: { available: true, enabled: true, message: 'legacy reload invoked' } });
  }
  return {
    available: false,
    enabled: false,
    message: 'hot reload unavailable',
  };
}

function synchronizeDebugOverlaySystemInputCapture(captured: boolean): void {
  try {
    AppUtils.resolve<IInputAdapterManager>('inputAdapterManager', false)
      ?.setSystemKeyCaptureActive?.(captured);
  } catch {
    // The overlay can be inspected before BaseApp finishes registering input.
    return;
  }
}

function normalizeHotReloadStatus(response: unknown): DebugHotReloadStatus {
  const envelope = readRecord(response);
  const ok = envelope.ok !== false;
  const value = readRecord(envelope.value ?? envelope.result ?? response);
  const available = typeof value.available === 'boolean' ? value.available : ok;
  const enabled = typeof value.enabled === 'boolean'
    ? value.enabled
    : isTruthyFlag(value.enabled);
  return {
    available,
    enabled,
    url: typeof value.url === 'string' ? value.url : undefined,
    version: typeof value.version === 'number' || typeof value.version === 'string' ? value.version : undefined,
    reloadCount: typeof value.reloadCount === 'number' ? value.reloadCount : undefined,
    lastLoadTimeMs: typeof value.lastLoadTimeMs === 'number' ? value.lastLoadTimeMs : undefined,
    lastReloadTimeMs: typeof value.lastReloadTimeMs === 'number' ? value.lastReloadTimeMs : undefined,
    message: typeof value.message === 'string'
      ? value.message
      : (typeof envelope.reason === 'string' ? envelope.reason : (ok ? undefined : 'debug command failed')),
  };
}

function pointInPanelNode(
  runtime: DebugOverlayRuntime,
  node: DebugOverlayNode,
  sceneX: number,
  sceneY: number
): boolean {
  const overlayTranslation = runtime.overlay.translation ?? [0, 0];
  const panelTranslation = runtime.panel?.translation ?? [0, 0];
  const nodeTranslation = node.translation ?? [0, 0];
  return pointInRect(
    sceneX,
    sceneY,
    overlayTranslation[0] + panelTranslation[0] + nodeTranslation[0],
    overlayTranslation[1] + panelTranslation[1] + nodeTranslation[1],
    numberOr(node.width, 0),
    numberOr(node.height, 0)
  );
}

function pointInOverlayPanel(
  runtime: DebugOverlayRuntime,
  sceneX: number,
  sceneY: number
): boolean {
  if (!runtime.panel) {
    return false;
  }
  const overlayTranslation = runtime.overlay.translation ?? [0, 0];
  const panelTranslation = runtime.panel.translation ?? [0, 0];
  return pointInRect(
    sceneX,
    sceneY,
    overlayTranslation[0] + panelTranslation[0],
    overlayTranslation[1] + panelTranslation[1],
    runtime.panelLayout.width,
    runtime.panelLayout.height
  );
}

function pointInOverlayNode(
  node: DebugOverlayNode,
  sceneX: number,
  sceneY: number,
  widthFallback = 0,
  heightFallback = 0
): boolean {
  const translation = node.translation ?? [0, 0];
  return pointInRect(
    sceneX,
    sceneY,
    translation[0],
    translation[1],
    numberOr(node.width, widthFallback),
    numberOr(node.height, heightFallback)
  );
}

function pointInRect(
  x: number,
  y: number,
  rectX: number,
  rectY: number,
  rectWidth: number,
  rectHeight: number
): boolean {
  return rectWidth > 0
    && rectHeight > 0
    && x >= rectX
    && x <= rectX + rectWidth
    && y >= rectY
    && y <= rectY + rectHeight;
}

function getDebugExternalScale(node: DebugOverlayNode, overlay: DebugOverlayNode): number {
  const renderedScale = readDebugNodeRenderedScale(node).x;
  const presentationScale = readDebugNodePresentationScale(overlay).x;
  const externalScale = renderedScale / presentationScale;
  return externalScale > 0 ? externalScale : 1;
}

function readDebugNodeRenderedScale(node: DebugOverlayNode): { x: number; y: number } {
  const presentationScale = readDebugNodePresentationScale(node);
  const div = (node as { div?: DebugOverlayDomNode }).div;
  const rect = div?.getBoundingClientRect?.();
  if (!rect) {
    return presentationScale;
  }
  const x = node.width && node.width > 0 && rect.width > 0
    ? rect.width / node.width
    : presentationScale.x;
  const y = node.height && node.height > 0 && rect.height > 0
    ? rect.height / node.height
    : x;
  return {
    x: x > 0 ? x : 1,
    y: y > 0 ? y : 1,
  };
}

function readDebugNodePresentationScale(node: DebugOverlayNode): { x: number; y: number } {
  const scale = node.scale;
  const x = scale ? numberOr(scale[0], 1) : 1;
  const y = scale ? numberOr(scale[1], x) : x;
  return {
    x: x > 0 ? x : 1,
    y: y > 0 ? y : 1,
  };
}

function readDebugVisualHandleSize(overlay: DebugOverlayNode): number {
  return DEBUG_HANDLE_SIZE * readDebugNodePresentationScale(overlay).x;
}

function readDebugHiddenHandleOffset(overlay: DebugOverlayNode): number {
  const presentationScale = readDebugNodePresentationScale(overlay).x;
  const hiddenFraction = presentationScale > 1 ? 0.25 : 0.5;
  return readDebugVisualHandleSize(overlay) * hiddenFraction;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function readRendererMetrics(): Record<string, unknown> {
  const target = readHostGlobal() as {
    getRendererMetrics?: () => string | Record<string, unknown> | undefined;
  } | undefined;
  if (!target) {
    return {};
  }

  const raw = target.getRendererMetrics?.();
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return { raw };
    }
  }
  return raw && typeof raw === 'object' ? raw : {};
}

function readArrayGlobal(key: string): unknown[] {
  const value = readGlobalFlag(key);
  return Array.isArray(value) ? value : [];
}

function readGlobalFlag(key: string): unknown {
  const aaValue = readGlobalAA()?.[key];
  if (aaValue !== undefined) {
    return aaValue;
  }
  return readHostGlobal()?.[key];
}

function readEnvironmentFlag(key: string): unknown {
  const processLike = (readHostGlobal() as { process?: { env?: Record<string, string | undefined> } } | undefined)?.process;
  return processLike?.env?.[key];
}

function readHostGlobal(): Record<string, unknown> | undefined {
  if (AppUtils.getPlatform() === PlatformType.Roku) {
    try {
      return GetGlobalAA() as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }
  return globalThis as Record<string, unknown>;
}

function readBuildConfigFlag(path: string): unknown {
  try {
    return AppUtils.resolve<IBuildConfig>('buildConfig', false)?.getConfig(path);
  } catch {
    return undefined;
  }
}

function isTruthyFlag(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on';
}
