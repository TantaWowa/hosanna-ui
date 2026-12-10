import { WebSocketMessageEnum } from '../../types';
import type { WebSocketMessage } from '../../types';
import type { CVSnapshot, CVSnapshotRow, CVSnapshotCell, CVRecorderConfig, CVAnimFrame, CVAnimVerdict } from '../../types/store';
import { sendMessageToServer, subscribers } from '../../utils/socketUtils';
import { useCVRecorderStore } from '../../store/cv-recorder-store';
import { cvBatchManager } from './CVBatchManager';
import { getSelectedAppIdentity } from '../../utils/appIdentity';

interface GetRowsSliceResponse {
  cv_hid?: string;
  focusedRowIndex?: number;
  focusedItemIndex?: number;
  totalRowCount?: number;
  virtualY?: number;
  targetVirtualY?: number;
  cvIsAnimating?: boolean;
  firstVisibleRow?: number;
  lastVisibleRow?: number;
  viewportHeight?: number;
  rows?: Array<{
    index: number;
    _hid?: string;
    translation?: number[];
    rowLabel?: string;
    isOnScreen?: boolean;
    isHidden?: boolean;
    isSticky?: boolean;
    parentTabGroupName?: string;
    tabGroupSelector?: boolean;
    tabGroupName?: string;
    renderedCellCount?: number;
    numberOfItems?: number;
    height?: number;
    isAnimating?: boolean;
    focusedIndex?: number;
    virtualPosition?: number;
    startIndex?: number;
    targetIndex?: number;
    direction?: number;
    renderedListPosition?: number;
    rowState?: number;
    cellSize?: [number, number];
    viewportWidth?: number;
    cells?: Array<{
      index: number;
      translation?: number[];
      viewStatus?: number;
      cellTitle?: string;
      cellContentId?: string;
    }>;
  }>;
}

type PendingResolve = (data: GetRowsSliceResponse) => void;

let pendingSliceResolve: PendingResolve | null = null;
let sliceRequestChain: Promise<unknown> = Promise.resolve();
let subscriberCleanup: (() => void) | null = null;
let stepCounter = 0;
let captureQueue: string[] = [];
let captureQueueActive = false;
let captureGeneration = 0;

const DEVICE_SETTLE_TIME_MS = 225;
const DEVICE_CAPTURE_COOLDOWN_MS = 50;
const MAX_QUEUED_KEY_CAPTURES = 100;
const DEVICE_HORIZONTAL_CELL_WINDOW = 6;

function parseSliceFromMessage(msg: WebSocketMessage): GetRowsSliceResponse | null {
  if (msg.command !== WebSocketMessageEnum.GetRowsSlice) return null;
  try {
    const parsed = typeof msg.message === 'string' ? JSON.parse(msg.message) : msg.message;
    return parsed as GetRowsSliceResponse;
  } catch {
    return null;
  }
}

function handleWsMessage(msg: WebSocketMessage): void {
  if (msg.command === WebSocketMessageEnum.GetRowsSlice && pendingSliceResolve) {
    const data = parseSliceFromMessage(msg);
    if (data) {
      const resolve = pendingSliceResolve;
      pendingSliceResolve = null;
      resolve(data);
    }
    return;
  }

  // Note: GetCVBatch is handled by the persistent handleBatchRequest handler

  if (msg.command === WebSocketMessageEnum.SendKeyEvent || msg.command === WebSocketMessageEnum.NotifyKeyEvent) {
    const store = useCVRecorderStore.getState();
    if (store.state !== 'recording') return;
    try {
      const payload = typeof msg.message === 'string' ? JSON.parse(msg.message) : msg.message;
      const keyName = (payload as { key?: string })?.key ?? 'unknown';
      onKeyEvent(keyName);
    } catch {
      onKeyEvent('unknown');
    }
  }
}

function isSelectedDeviceApp(): boolean {
  return getSelectedAppIdentity()?.appType === 'device';
}

function effectiveSettleTime(config: CVRecorderConfig): number {
  return isSelectedDeviceApp()
    ? Math.max(config.settleTimeMs, DEVICE_SETTLE_TIME_MS)
    : config.settleTimeMs;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isHorizontalKey(keyName: string): boolean {
  const normalized = keyName.toLowerCase();
  return normalized === 'left' || normalized === 'right';
}

function requestRowsSliceOnce(
  rowIndices: number[],
  options: {
    includeCells?: boolean;
    maxCellsPerRow?: number;
    includeCellIdentity?: boolean;
    includeCellTranslation?: boolean;
  } = {},
): Promise<GetRowsSliceResponse> {
  return new Promise((resolve) => {
    pendingSliceResolve = resolve;
    sendMessageToServer(WebSocketMessageEnum.GetRowsSlice, {
      row_indices: rowIndices,
      ...(isSelectedDeviceApp()
        ? {
            include_cells: options.includeCells ?? false,
            max_cells_per_row: options.maxCellsPerRow ?? 0,
            include_cell_identity: options.includeCellIdentity ?? false,
            include_cell_translation: options.includeCellTranslation ?? true,
          }
        : {}),
    });
    setTimeout(() => {
      if (pendingSliceResolve === resolve) {
        pendingSliceResolve = null;
        resolve({ rows: [] });
      }
    }, 5000);
  });
}

function requestRowsSlice(
  rowIndices: number[],
  options: {
    includeCells?: boolean;
    maxCellsPerRow?: number;
    includeCellIdentity?: boolean;
    includeCellTranslation?: boolean;
  } = {},
): Promise<GetRowsSliceResponse> {
  const request = sliceRequestChain
    .catch(() => undefined)
    .then(() => requestRowsSliceOnce(rowIndices, options));
  sliceRequestChain = request;
  return request;
}

function getRowIndices(config: CVRecorderConfig, lastFocusedRow?: number, totalRows?: number, prevIndices?: number[]): number[] {
  if (config.rowMode === 'manual' && config.manualRowIndices.length > 0) {
    return config.manualRowIndices;
  }
  const focused = lastFocusedRow ?? 0;
  const max = totalRows ?? focused + 10;
  const radius = isSelectedDeviceApp() ? 0 : 3;
  const indices = Array.from({ length: radius * 2 + 1 }, (_, i) => focused - radius + i).filter(
    (r) => r >= 0 && r < max
  );
  if (prevIndices) {
    for (const pi of prevIndices) {
      if (!indices.includes(pi) && pi >= 0) indices.push(pi);
    }
  }
  return indices.sort((a, b) => a - b);
}

function buildSnapshot(data: GetRowsSliceResponse, trigger: string): CVSnapshot {
  const config = useCVRecorderStore.getState().config;
  const rf = new Set(config.rowFields);
  const cf = new Set(config.cellFields);

  const rows: CVSnapshotRow[] = (data.rows ?? []).map((r) => {
    const cells: CVSnapshotCell[] = config.watchCells
      ? (r.cells ?? []).slice(0, 8).map((c) => ({
          index: c.index,
          translation: Array.isArray(c.translation)
            ? [c.translation[0] ?? 0, c.translation[1] ?? 0] as [number, number]
            : [0, 0],
          ...(cf.has('viewStatus') && c.viewStatus != null ? { viewStatus: c.viewStatus } : {}),
          ...(cf.has('cellTitle') && c.cellTitle ? { cellTitle: c.cellTitle } : {}),
          ...(cf.has('cellContentId') && c.cellContentId ? { cellContentId: c.cellContentId } : {}),
        }))
      : [];

    return {
      index: r.index,
      label: r.rowLabel ?? `Row ${r.index}`,
      translation: Array.isArray(r.translation)
        ? [r.translation[0] ?? 0, r.translation[1] ?? 0] as [number, number]
        : [0, 0],
      isOnScreen: r.isOnScreen ?? false,
      renderedCellCount: r.renderedCellCount ?? 0,
      numberOfItems: r.numberOfItems ?? 0,
      ...(rf.has('height') && r.height != null ? { height: r.height } : {}),
      ...(rf.has('isHidden') && r.isHidden != null ? { isHidden: r.isHidden } : {}),
      ...(rf.has('isSticky') && r.isSticky != null ? { isSticky: r.isSticky } : {}),
      ...(rf.has('parentTabGroupName') && r.parentTabGroupName != null ? { parentTabGroupName: r.parentTabGroupName } : {}),
      ...(rf.has('tabGroupSelector') && r.tabGroupSelector != null ? { tabGroupSelector: r.tabGroupSelector } : {}),
      ...(rf.has('tabGroupName') && r.tabGroupName != null ? { tabGroupName: r.tabGroupName } : {}),
      ...(rf.has('isAnimating') && r.isAnimating != null ? { isAnimating: r.isAnimating } : {}),
      ...(rf.has('focusedIndex') && r.focusedIndex != null ? { focusedIndex: r.focusedIndex } : {}),
      ...(rf.has('virtualPosition') ? { virtualPosition: r.virtualPosition } : {}),
      ...(rf.has('startIndex') && r.startIndex != null ? { startIndex: r.startIndex } : {}),
      ...(rf.has('targetIndex') && r.targetIndex != null ? { targetIndex: r.targetIndex } : {}),
      ...(rf.has('direction') && r.direction != null ? { direction: r.direction } : {}),
      ...(rf.has('renderedListPosition') && r.renderedListPosition != null ? { renderedListPosition: r.renderedListPosition } : {}),
      ...(rf.has('rowState') && r.rowState != null ? { rowState: r.rowState } : {}),
      ...(rf.has('cellSize') && r.cellSize ? { cellSize: r.cellSize } : {}),
      ...(rf.has('viewportWidth') && r.viewportWidth != null ? { viewportWidth: r.viewportWidth } : {}),
      cells,
    };
  });

  return {
    step: stepCounter++,
    timestamp: Date.now(),
    trigger,
    focusedRowIndex: data.focusedRowIndex ?? -1,
    focusedItemIndex: data.focusedItemIndex ?? -1,
    virtualY: data.virtualY ?? 0,
    targetVirtualY: data.targetVirtualY ?? 0,
    firstVisibleRow: data.firstVisibleRow ?? 0,
    lastVisibleRow: data.lastVisibleRow ?? 0,
    viewportHeight: data.viewportHeight ?? 1080,
    cvIsAnimating: data.cvIsAnimating ?? false,
    rows,
  };
}

let settleTimer: ReturnType<typeof setTimeout> | null = null;
let animPollingActive = false;

function computeAnimVerdict(frames: CVAnimFrame[]): CVAnimVerdict {
  if (frames.length < 2) return 'no_change';

  let framesWithChanges = 0;
  for (let i = 1; i < frames.length; i++) {
    const prev = frames[i - 1];
    const curr = frames[i];
    let changed = false;
    for (const cr of curr.rows) {
      const pr = prev.rows.find((r) => r.index === cr.index);
      if (pr && Math.abs(cr.y - pr.y) > 0.5) { changed = true; break; }
    }
    if (changed) framesWithChanges++;
  }

  if (framesWithChanges === 0) return 'no_change';
  if (framesWithChanges === 1) return 'jump';

  const finalFrame = frames[frames.length - 1];
  for (const row of finalFrame.rows) {
    const yHistory = frames.map((f) => f.rows.find((r) => r.index === row.index)?.y).filter((y): y is number => y != null);
    if (yHistory.length < 3) continue;
    const finalY = yHistory[yHistory.length - 1];
    const startY = yHistory[0];
    const movingDown = finalY < startY;
    for (let i = 1; i < yHistory.length - 1; i++) {
      if (movingDown && yHistory[i] < finalY - 2) return 'overshoot';
      if (!movingDown && yHistory[i] > finalY + 2) return 'overshoot';
    }
  }

  return 'smooth';
}

async function captureAfterKey(keyName: string): Promise<void> {
  const store = useCVRecorderStore.getState();
  if (store.state !== 'recording') return;

  const lastSnapshot = store.snapshots[store.snapshots.length - 1];
  const indices = getRowIndices(store.config, lastSnapshot?.focusedRowIndex, undefined);
  const shouldCaptureFrames = store.config.captureAnimationFrames;
  const animFrames: CVAnimFrame[] = [];

  if (shouldCaptureFrames) {
    const FRAME_INTERVAL = 30;
    const captureStart = Date.now();
    animPollingActive = true;

    const pollFrames = async () => {
      while (animPollingActive && Date.now() - captureStart < effectiveSettleTime(store.config)) {
        try {
          const frameData = await requestRowsSlice(indices);
          animFrames.push({
            timestamp_ms: Date.now() - captureStart,
            rows: (frameData.rows ?? []).map((r) => ({
              index: r.index,
              y: r.translation?.[1] ?? 0,
            })),
          });
        } catch { /* ignore frame errors */ }
        await new Promise((r) => setTimeout(r, FRAME_INTERVAL));
      }
    };

    const framePollPromise = pollFrames();

    await delay(effectiveSettleTime(store.config));
    animPollingActive = false;
    await framePollPromise;

    const currentStore = useCVRecorderStore.getState();
    if (currentStore.state !== 'recording') return;

    const lastSnap = currentStore.snapshots[currentStore.snapshots.length - 1];
    const prevRowIndices = lastSnap?.rows.map((r) => r.index);
    const probeIndices = getRowIndices(currentStore.config, lastSnap?.focusedRowIndex, undefined, prevRowIndices);
    const probeData = await requestRowsSlice(probeIndices);
    const newFocusedRow = probeData.focusedRowIndex ?? lastSnap?.focusedRowIndex ?? 0;

    let data = probeData;
    if (newFocusedRow !== lastSnap?.focusedRowIndex) {
      const expandedIndices = getRowIndices(currentStore.config, newFocusedRow, probeData.totalRowCount, prevRowIndices);
      if (JSON.stringify(expandedIndices) !== JSON.stringify(probeIndices)) {
        data = await requestRowsSlice(expandedIndices);
      }
    }

    const snapshot = buildSnapshot(data, keyName);
    snapshot.animFrames = animFrames.length > 1 ? animFrames : undefined;
    snapshot.animVerdict = animFrames.length > 1 ? computeAnimVerdict(animFrames) : undefined;
    addSnapshotWithMcpStreaming(snapshot);
  } else {
    await delay(effectiveSettleTime(store.config));

    const currentStore = useCVRecorderStore.getState();
    if (currentStore.state !== 'recording') return;

    const lastSnap = currentStore.snapshots[currentStore.snapshots.length - 1];
    const prevRowIndices = isSelectedDeviceApp() ? undefined : lastSnap?.rows.map((r) => r.index);

    // First fetch with no rows on device: it returns focus/global CV state without row/cell serialization.
    const probeIndices = isSelectedDeviceApp()
      ? []
      : getRowIndices(currentStore.config, lastSnap?.focusedRowIndex, undefined, prevRowIndices);
    const probeData = await requestRowsSlice(probeIndices);
    const newFocusedRow = probeData.focusedRowIndex ?? lastSnap?.focusedRowIndex ?? 0;

    // Re-fetch rows centered on the current focus. On device this is just the focused row.
    const expandedIndices = getRowIndices(currentStore.config, newFocusedRow, probeData.totalRowCount, prevRowIndices);
    let data = probeData;
    if (expandedIndices.length > 0 && JSON.stringify(expandedIndices) !== JSON.stringify(probeIndices)) {
      data = await requestRowsSlice(expandedIndices, isSelectedDeviceApp()
        ? {
            includeCells: isHorizontalKey(keyName),
            maxCellsPerRow: isHorizontalKey(keyName) ? DEVICE_HORIZONTAL_CELL_WINDOW : 0,
            includeCellIdentity: false,
            includeCellTranslation: true,
          }
        : {});
    }

    const snapshot = buildSnapshot(data, keyName);
    addSnapshotWithMcpStreaming(snapshot);
  }
}

async function processCaptureQueue(generation: number): Promise<void> {
  if (captureQueueActive) return;
  captureQueueActive = true;

  try {
    while (generation === captureGeneration) {
      const store = useCVRecorderStore.getState();
      if (store.state !== 'recording') break;

      const keyName = captureQueue.shift();
      if (!keyName) break;

      if (generation !== captureGeneration || useCVRecorderStore.getState().state !== 'recording') break;

      try {
        await captureAfterKey(keyName);
      } catch (error) {
        console.warn('[CVRecorder] Failed to capture key snapshot:', error);
      }

      if (isSelectedDeviceApp()) {
        await delay(DEVICE_CAPTURE_COOLDOWN_MS);
      }
    }
  } finally {
    captureQueueActive = false;
    if (generation === captureGeneration && captureQueue.length > 0 && useCVRecorderStore.getState().state === 'recording') {
      void processCaptureQueue(generation);
    }
  }
}

function onKeyEvent(keyName: string): void {
  const store = useCVRecorderStore.getState();
  if (store.state !== 'recording') return;

  captureQueue.push(keyName);
  if (captureQueue.length > MAX_QUEUED_KEY_CAPTURES) {
    captureQueue = captureQueue.slice(-MAX_QUEUED_KEY_CAPTURES);
  }

  void processCaptureQueue(captureGeneration);
}

export function startCVRecording(): void {
  const store = useCVRecorderStore.getState();
  stepCounter = 0;
  captureQueue = [];
  captureQueueActive = false;
  captureGeneration++;
  animPollingActive = false;
  pendingSliceResolve = null;
  sliceRequestChain = Promise.resolve();
  store.startRecording();

  // Start MCP streaming session if enabled
  if (store.config.streamToMcp) {
    cvBatchManager.startSession();
  }

  if (!subscriberCleanup) {
    subscribers.add(handleWsMessage);
    subscriberCleanup = () => {
      subscribers.delete(handleWsMessage);
      subscriberCleanup = null;
    };
  }

  sendMessageToServer(WebSocketMessageEnum.SetKeyEventNotifications, { enabled: true });

  const config = store.config;
  const indices = isSelectedDeviceApp() ? [] : getRowIndices(config, undefined, undefined);
  requestRowsSlice(indices).then((data) => {
    const newFocused = data.focusedRowIndex ?? 0;
    const expandedIndices = getRowIndices(config, newFocused, data.totalRowCount);
    if (JSON.stringify(expandedIndices) !== JSON.stringify(indices)) {
      requestRowsSlice(expandedIndices).then((data2) => {
        const snapshot = buildSnapshot(data2, 'initial');
        addSnapshotWithMcpStreaming(snapshot);
      });
    } else {
      const snapshot = buildSnapshot(data, 'initial');
      addSnapshotWithMcpStreaming(snapshot);
    }
  });
}

/**
 * Helper to add snapshot to both the local store and MCP batch manager.
 */
function addSnapshotWithMcpStreaming(snapshot: CVSnapshot): void {
  const store = useCVRecorderStore.getState();
  store.addSnapshot(snapshot);

  // Also add to batch manager if MCP streaming is active
  if (store.config.streamToMcp && cvBatchManager.isActive()) {
    cvBatchManager.addSnapshot(snapshot);
  }
}

export function stopCVRecording(): void {
  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
  animPollingActive = false;
  captureGeneration++;
  captureQueue = [];
  sendMessageToServer(WebSocketMessageEnum.SetKeyEventNotifications, { enabled: false });

  // End MCP streaming session (flushes any remaining snapshots)
  if (cvBatchManager.isActive()) {
    cvBatchManager.endSession();
  }

  useCVRecorderStore.getState().stopRecording();
  if (subscriberCleanup) subscriberCleanup();
}

export function resetCVRecording(): void {
  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
  if (subscriberCleanup) subscriberCleanup();
  animPollingActive = false;
  captureGeneration++;
  captureQueue = [];
  captureQueueActive = false;
  pendingSliceResolve = null;
  sliceRequestChain = Promise.resolve();
  stepCounter = 0;
  useCVRecorderStore.getState().reset();
}

// Persistent handler for GetCVBatch (works even after recording stops)
let batchHandlerInitialized = false;

function handleBatchRequest(msg: WebSocketMessage): void {
  if (msg.command !== WebSocketMessageEnum.GetCVBatch) return;

  try {
    const payload = typeof msg.message === 'string' ? JSON.parse(msg.message) : msg.message;
    const batchId = (payload as { batchId?: string })?.batchId;
    if (batchId) {
      const batch = cvBatchManager.handleGetCVBatch(batchId);
      if (batch) {
        sendMessageToServer(WebSocketMessageEnum.GetCVBatch, batch);
      }
    }
  } catch (e) {
    console.error('[CVRecorder] Failed to handle GetCVBatch:', e);
  }
}

/**
 * Initialize the CV batch handler for MCP requests.
 * Should be called once during app startup.
 */
export function initCVBatchHandler(): void {
  if (batchHandlerInitialized) return;
  subscribers.add(handleBatchRequest);
  batchHandlerInitialized = true;
}

/** Export batch manager for external access if needed */
export { cvBatchManager };
