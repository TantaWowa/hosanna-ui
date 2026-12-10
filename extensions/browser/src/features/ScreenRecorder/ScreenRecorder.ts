import { WebSocketMessageEnum } from '../../types';
import type { WebSocketMessage } from '../../types';
import type { ScreenRecorderConfig, ScreenSnapshot, ScreenSnapshotFocus, ScreenSnapshotNav, ScreenSnapshotCV, ScreenHandlerEvent, ScreenRenderTrace } from '../../types/store';
import { sendMessageToServer, subscribers } from '../../utils/socketUtils';
import { useScreenRecorderStore } from '../../store/screen-recorder-store';
import { getSelectedAppIdentity } from '../../utils/appIdentity';

type Resolver<T> = (data: T) => void;

/**
 * Hosanna requires non-empty watch_hids for handler/render tracing.
 * Explicit watch list wins; otherwise merge focus into the session set (accumulates every focused _hid during the recording).
 * Exported for tests.
 */
export function buildTracingWatchHids(
  watchViewHids: string[],
  focusHid: string,
  sessionAccum: readonly string[],
): { hids: string[]; nextSession: string[] } {
  const trimmed = watchViewHids.map((h) => h.trim()).filter(Boolean);
  if (trimmed.length > 0) {
    return { hids: [...new Set(trimmed)], nextSession: [...sessionAccum] };
  }
  const next = new Set(sessionAccum);
  if (focusHid) next.add(focusHid);
  const arr = [...next];
  return { hids: arr, nextSession: arr };
}

/** Single-step effective hids (no session); used by tests and simple call sites. */
export function getEffectiveWatchHidsForTracing(watchViewHids: string[], focusHid: string): string[] {
  return buildTracingWatchHids(watchViewHids, focusHid, []).hids;
}

let tracingSession: { handler: boolean; render: boolean } = { handler: false, render: false };
let autoTracingSessionHids: string[] = [];
let lastArmedHandlerHidsKey = '';
let lastArmedRenderHidsKey = '';

let pendingFocus: Resolver<ScreenSnapshotFocus> | null = null;
let pendingContext: Resolver<ScreenSnapshotNav | null> | null = null;
let pendingSlice: Resolver<ScreenSnapshotCV | null> | null = null;
let pendingHandlerTrace: Resolver<ScreenHandlerEvent[]> | null = null;
let pendingRenderTrace: Resolver<ScreenRenderTrace | null> | null = null;
const pendingViews: Map<string, Resolver<Record<string, unknown>>> = new Map();
const pendingSGNodes: Map<string, Resolver<Record<string, unknown>>> = new Map();

let subscriberCleanup: (() => void) | null = null;
let stepCounter = 0;
let settleTimer: ReturnType<typeof setTimeout> | null = null;
let pollingInterval: ReturnType<typeof setInterval> | null = null;

const TIMEOUT = 3000;

function safeParse(msg: WebSocketMessage): Record<string, unknown> | null {
  try {
    return typeof msg.message === 'string' ? JSON.parse(msg.message) : (msg.message as Record<string, unknown>);
  } catch { return null; }
}

function handleWsMessage(msg: WebSocketMessage): void {
  const parsed = safeParse(msg);
  if (!parsed) return;

  if (msg.command === WebSocketMessageEnum.GetFocusedView && pendingFocus) {
    const r = pendingFocus; pendingFocus = null;
    r({ _hid: (parsed._hid as string) ?? '', id: (parsed.id as string) ?? '', name: (parsed.name as string) ?? '' });
    return;
  }

  if (msg.command === WebSocketMessageEnum.GetDebugContext && pendingContext) {
    const r = pendingContext; pendingContext = null;
    const root = (parsed.data as Record<string, unknown> | undefined) ?? parsed;
    const nav = root.navigation as Record<string, unknown> | undefined;
    r(nav ? {
      selectedTabId: (nav.selectedTabId as string) ?? '',
      activeScreenId: (nav.activeTabNavCurrentScreenId as string) ?? '',
      stackDepth: (nav.activeTabNavStackDepth as number) ?? 0,
      dialogOpen: (nav.dialogOpen as boolean) ?? false,
    } : null);
    return;
  }

  if (msg.command === WebSocketMessageEnum.GetRowsSlice && pendingSlice) {
    const r = pendingSlice; pendingSlice = null;
    const data = parsed as Record<string, unknown>;
    const rows = (data.rows as Array<Record<string, unknown>>) ?? [];
    r({
      _hid: (data.cv_hid as string) ?? '',
      focusedRowIndex: (data.focusedRowIndex as number) ?? -1,
      focusedItemIndex: (data.focusedItemIndex as number) ?? -1,
      virtualY: (data.virtualY as number) ?? 0,
      firstVisibleRow: (data.firstVisibleRow as number) ?? 0,
      lastVisibleRow: (data.lastVisibleRow as number) ?? 0,
      rows: rows.map((r) => ({
        index: (r.index as number) ?? 0,
        label: (r.rowLabel as string) ?? `Row ${r.index}`,
        y: Array.isArray(r.translation) ? (r.translation[1] as number) ?? 0 : 0,
        isOnScreen: (r.isOnScreen as boolean) ?? false,
        renderedCellCount: (r.renderedCellCount as number) ?? 0,
        numberOfItems: (r.numberOfItems as number) ?? 0,
      })),
    });
    return;
  }

  if (msg.command === WebSocketMessageEnum.GetHandlerTrace && pendingHandlerTrace) {
    const r = pendingHandlerTrace; pendingHandlerTrace = null;
    const events = (parsed.events as Array<Record<string, unknown>>) ?? [];
    r(events.map((e) => {
      const ed = (e.eventData as Record<string, unknown>) ?? {};
      const ft = ed.focusTarget as Record<string, unknown> | undefined;
      const legacyPw = (e.propertyWrites as Array<Record<string, unknown>>) ?? [];
      const changes = (e.propertyChanges as Array<Record<string, unknown>>) ?? legacyPw;
      return {
        handler: ((e.handlerName ?? e.handler) as string) ?? '',
        viewHid: (e.viewHid as string) ?? '',
        viewId: (e.viewId as string) ?? '',
        eventData: {
          key: ed.key as string | undefined,
          focusTarget: (ft?.id as string) ?? undefined,
        },
        propertyWrites: changes.map((p) => ({
          field: ((p.property ?? p.field) as string) ?? '',
          value: p.newValue !== undefined ? p.newValue : p.value,
        })),
      };
    }));
    return;
  }

  if (msg.command === WebSocketMessageEnum.GetRenderTrace && pendingRenderTrace) {
    const r = pendingRenderTrace; pendingRenderTrace = null;
    const mutations = (parsed.mutations as Array<Record<string, unknown>>) ?? [];
    const rebuilds = (parsed.rebuilds as Array<Record<string, unknown>>) ?? [];
    r({
      mutationCount: mutations.length,
      rebuildCount: rebuilds.length,
      mutations: mutations.map((m) => ({
        viewId: (m.viewId as string) ?? '',
        fields: (m.property != null ? [String(m.property)] : (m.changedFields as string[])) ?? [],
      })),
    });
    return;
  }

  if (msg.command === WebSocketMessageEnum.GetHsViewByHid) {
    const hid = (parsed._hid as string) ?? (parsed.data as Record<string, unknown>)?._hid as string;
    if (hid && pendingViews.has(hid)) {
      const r = pendingViews.get(hid)!; pendingViews.delete(hid);
      const data = (parsed.data as Record<string, unknown>) ?? parsed;
      r(data);
    }
    return;
  }

  if (msg.command === WebSocketMessageEnum.GetSGViewById) {
    const id = (parsed.id as string) ?? (parsed.data as Record<string, unknown>)?.id as string;
    if (id && pendingSGNodes.has(id)) {
      const r = pendingSGNodes.get(id)!; pendingSGNodes.delete(id);
      const data = (parsed.data as Record<string, unknown>) ?? parsed;
      r(data);
    }
    return;
  }

  if (msg.command === WebSocketMessageEnum.SendKeyEvent || msg.command === WebSocketMessageEnum.NotifyKeyEvent) {
    const store = useScreenRecorderStore.getState();
    if (store.state !== 'recording') return;
    const keyName = (parsed.key as string) ?? 'unknown';
    onKeyEvent(keyName);
  }
}

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((r) => setTimeout(() => r(fallback), TIMEOUT))]);
}

function requestFocus(): Promise<ScreenSnapshotFocus> {
  return withTimeout(new Promise((r) => { pendingFocus = r; sendMessageToServer(WebSocketMessageEnum.GetFocusedView); }), { _hid: '', id: '', name: '' });
}

function requestContext(): Promise<ScreenSnapshotNav | null> {
  return withTimeout(new Promise((r) => { pendingContext = r; sendMessageToServer(WebSocketMessageEnum.GetDebugContext); }), null);
}

function requestCV(focusedRow: number): Promise<ScreenSnapshotCV | null> {
  if (getSelectedAppIdentity()?.appType === 'device') {
    return withTimeout(
      (async () => {
        pendingSlice = null;
        const probe = await withTimeout(
          new Promise<ScreenSnapshotCV | null>((r) => {
            pendingSlice = r;
            sendMessageToServer(WebSocketMessageEnum.GetRowsSlice, {
              row_indices: [],
              include_cells: false,
              max_cells_per_row: 0,
              include_cell_identity: false,
              include_cell_translation: false,
            });
          }),
          null,
        );
        const rowIndex = probe?.focusedRowIndex ?? focusedRow;
        if (rowIndex < 0) return probe;

        return await withTimeout(
          new Promise<ScreenSnapshotCV | null>((r) => {
            pendingSlice = r;
            sendMessageToServer(WebSocketMessageEnum.GetRowsSlice, {
              row_indices: [rowIndex],
              include_cells: false,
              max_cells_per_row: 0,
              include_cell_identity: false,
              include_cell_translation: false,
            });
          }),
          probe,
        );
      })(),
      null,
    );
  }

  const indices = [focusedRow - 2, focusedRow - 1, focusedRow, focusedRow + 1, focusedRow + 2].filter((r) => r >= 0);
  return withTimeout(new Promise((r) => { pendingSlice = r; sendMessageToServer(WebSocketMessageEnum.GetRowsSlice, { row_indices: indices }); }), null);
}

function requestHandlerTrace(): Promise<ScreenHandlerEvent[]> {
  return withTimeout(
    new Promise((r) => {
      pendingHandlerTrace = r;
      sendMessageToServer(WebSocketMessageEnum.GetHandlerTrace, { clear: true });
    }),
    [],
  );
}

function requestRenderTrace(): Promise<ScreenRenderTrace | null> {
  return withTimeout(new Promise((r) => { pendingRenderTrace = r; sendMessageToServer(WebSocketMessageEnum.GetRenderTrace); }), null);
}

function requestViewProps(hid: string): Promise<Record<string, unknown>> {
  return withTimeout(new Promise((r) => { pendingViews.set(hid, r); sendMessageToServer(WebSocketMessageEnum.GetHsViewByHid, { _hid: hid, path: '', isFullObject: true }); }), {});
}

function requestSGNode(id: string): Promise<Record<string, unknown>> {
  return withTimeout(new Promise((r) => { pendingSGNodes.set(id, r); sendMessageToServer(WebSocketMessageEnum.GetSGViewById, { id, _hid: id, path: '', isFullObject: true }); }), {});
}

function syncTracingWatchHids(focus: ScreenSnapshotFocus, config: ScreenRecorderConfig): void {
  const { hids, nextSession } = buildTracingWatchHids(config.watchViewHids, focus._hid, autoTracingSessionHids);
  autoTracingSessionHids = nextSession;
  if (hids.length === 0) return;

  const key = [...hids].sort().join('\0');
  if (config.enableHandlerTracing && key !== lastArmedHandlerHidsKey) {
    sendMessageToServer(WebSocketMessageEnum.SetHandlerTracing, { enabled: true, watch_hids: hids });
    tracingSession.handler = true;
    lastArmedHandlerHidsKey = key;
  }
  if (config.enableRenderTracing && key !== lastArmedRenderHidsKey) {
    sendMessageToServer(WebSocketMessageEnum.SetRenderTracing, { enabled: true, watch_hids: hids });
    tracingSession.render = true;
    lastArmedRenderHidsKey = key;
  }
}

async function captureSnapshot(trigger: string): Promise<void> {
  const store = useScreenRecorderStore.getState();
  if (store.state !== 'recording') return;
  const config = store.config;

  const focus = await requestFocus();
  syncTracingWatchHids(focus, config);

  const navigation = await requestContext();

  let cv: ScreenSnapshotCV | null = null;
  if (config.cvMode === 'always') {
    const lastSnap = store.snapshots[store.snapshots.length - 1];
    cv = await requestCV(lastSnap?.cv?.focusedRowIndex ?? 0);
  } else if (config.cvMode === 'auto') {
    // Only include the CV slice when focus is actually inside a CollectionView.
    // We still issue the request (the device tells us where focus is via focusedItemIndex),
    // but drop the result when focus is elsewhere so 'auto' diverges from 'always'.
    const lastSnap = store.snapshots[store.snapshots.length - 1];
    const candidate = await requestCV(lastSnap?.cv?.focusedRowIndex ?? 0);
    if (candidate && candidate.focusedItemIndex >= 0) {
      cv = candidate;
    }
  }

  let watchedViews: Record<string, Record<string, unknown>> | undefined;
  if (config.watchViewHids.length > 0) {
    watchedViews = {};
    for (const hid of config.watchViewHids) {
      const props = await requestViewProps(hid);
      const filtered: Record<string, unknown> = {};
      for (const key of config.watchProperties) {
        if (key in props) filtered[key] = props[key];
      }
      if (config.includeStateFields && props.state) {
        filtered.__state = props.state;
      }
      watchedViews[hid] = Object.keys(filtered).length > 0 ? filtered : props;
    }
  }

  let watchedSGNodes: Record<string, Record<string, unknown>> | undefined;
  if (config.watchSGNodeIds.length > 0) {
    watchedSGNodes = {};
    for (const id of config.watchSGNodeIds) {
      watchedSGNodes[id] = await requestSGNode(id);
    }
  }

  let handlerEvents: ScreenHandlerEvent[] | undefined;
  if (config.enableHandlerTracing && trigger !== 'initial') {
    handlerEvents = await requestHandlerTrace();
    if (handlerEvents.length === 0) handlerEvents = undefined;
  }

  let renderTrace: ScreenRenderTrace | undefined;
  if (config.enableRenderTracing && trigger !== 'initial') {
    const rt = await requestRenderTrace();
    renderTrace = rt ?? undefined;
  }

  const snapshot: ScreenSnapshot = {
    ...(() => {
      const identity = getSelectedAppIdentity();
      return identity
        ? { appId: identity.appId, appType: identity.appType }
        : {};
    })(),
    step: stepCounter++,
    timestamp: Date.now(),
    trigger,
    focus,
    navigation: navigation ?? undefined,
    cv: cv ?? undefined,
    watchedViews,
    watchedSGNodes,
    handlerEvents,
    renderTrace,
  };

  useScreenRecorderStore.getState().addSnapshot(snapshot);
}

function onKeyEvent(keyName: string): void {
  const store = useScreenRecorderStore.getState();
  if (store.state !== 'recording') return;
  if (settleTimer) clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    settleTimer = null;
    captureSnapshot(keyName);
  }, store.config.settleTimeMs);
}

export async function startScreenRecording(): Promise<void> {
  const store = useScreenRecorderStore.getState();
  const config = store.config;
  stepCounter = 0;
  tracingSession = { handler: false, render: false };
  autoTracingSessionHids = [];
  lastArmedHandlerHidsKey = '';
  lastArmedRenderHidsKey = '';
  store.startRecording();

  if (!subscriberCleanup) {
    subscribers.add(handleWsMessage);
    subscriberCleanup = () => { subscribers.delete(handleWsMessage); subscriberCleanup = null; };
  }

  await captureSnapshot('initial');

  if (config.triggerMode === 'polling') {
    pollingInterval = setInterval(() => void captureSnapshot('poll'), config.pollingIntervalMs);
  } else {
    sendMessageToServer(WebSocketMessageEnum.SetKeyEventNotifications, { enabled: true });
  }
}

export function stopScreenRecording(): void {
  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
  if (pollingInterval) { clearInterval(pollingInterval); pollingInterval = null; }

  sendMessageToServer(WebSocketMessageEnum.SetKeyEventNotifications, { enabled: false });

  const config = useScreenRecorderStore.getState().config;
  if (config.enableHandlerTracing) {
    sendMessageToServer(WebSocketMessageEnum.SetHandlerTracing, { enabled: false });
  }
  if (config.enableRenderTracing) {
    sendMessageToServer(WebSocketMessageEnum.SetRenderTracing, { enabled: false });
  }

  useScreenRecorderStore.getState().stopRecording();
  if (subscriberCleanup) subscriberCleanup();
}

export function resetScreenRecording(): void {
  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
  if (pollingInterval) { clearInterval(pollingInterval); pollingInterval = null; }
  if (subscriberCleanup) subscriberCleanup();
  pendingFocus = null; pendingContext = null; pendingSlice = null;
  pendingHandlerTrace = null; pendingRenderTrace = null;
  pendingViews.clear(); pendingSGNodes.clear();
  stepCounter = 0;
  tracingSession = { handler: false, render: false };
  autoTracingSessionHids = [];
  lastArmedHandlerHidsKey = '';
  lastArmedRenderHidsKey = '';
  useScreenRecorderStore.getState().reset();
}
