import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { HosannaDebuggerClient, RemoteDebugCommand } from './debugger-client.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((argument) => {
  const [key, ...value] = argument.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const fixture = args.fixture;
const variant = args.variant;
const strategy = args.strategy;
const journey = args.journey;
const collectionViewId = args['collection-view-id'] || 'collectionView';
const entryKeyCount = Number(args['entry-key-count'] || 0);
const focusIndicatorSource = args['focus-indicator-source'] || 'cell';
const includeTrajectory = args['include-trajectory'] !== 'false';
const includeFocusSlotTrajectory = args['include-focus-slot-trajectory'] === 'true';
const onlyRow = args.row === undefined ? undefined : Number(args.row);
const outputPath = resolve(args.out || '/tmp/collection-view-contract-capture.json');
if (!fixture || !variant || !journey) {
  throw new Error('Usage: --fixture=<id> --variant=<id> --strategy=<id> --journey=<registered-journey> [--collection-view-id=<id>] [--out=<file>]');
}

const parseMessage = (response) => {
  const message = typeof response?.message === 'string' ? response.message : response;
  return typeof message === 'string' ? JSON.parse(message) : message;
};
const delay = (milliseconds) => new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
const round = (value) => typeof value === 'number' ? Math.round(value) : value;
const roundPair = (value, fallback = [0, 0]) => Array.isArray(value)
  ? [round(value[0]), round(value[1])]
  : fallback;
const client = new HosannaDebuggerClient(
  Number(process.env.HOSANNA_MANAGEMENT_PORT || 59150),
  'localhost',
);

const focusSlot = (collectionView) => collectionView.focusedSupplementary
  ? {
    kind: collectionView.focusedSupplementary.kind,
    rowIndex: collectionView.focusedSupplementary.rowIndex,
  }
  : {
    kind: 'cell',
    rowIndex: collectionView.focusedRowIndex,
    itemIndex: collectionView.focusedItemIndex,
  };
const focusSlotKey = (slot) => slot.kind === 'cell'
  ? `${slot.kind}:${slot.rowIndex}:${slot.itemIndex}`
  : `${slot.kind}:${slot.rowIndex}`;
const appendFocusSlot = (trajectory, slot) => {
  if (!includeFocusSlotTrajectory) return;
  if (trajectory.length === 0 || focusSlotKey(trajectory.at(-1)) !== focusSlotKey(slot)) {
    trajectory.push(slot);
  }
};
const canonicalRapidFocusTrajectory = (trajectory, finalSlot) => {
  if (!includeFocusSlotTrajectory) return [];
  const canonical = [];
  for (let index = 0; index < trajectory.length; index++) {
    const slot = trajectory[index];
    const previous = trajectory[index - 1];
    if (index === 0 || slot.kind !== 'cell' || previous?.kind !== 'cell') {
      appendFocusSlot(canonical, slot);
    }
  }
  appendFocusSlot(canonical, finalSlot);
  return canonical;
};

let apps = [];
const appDeadline = Date.now() + 20_000;
while (Date.now() < appDeadline) {
  apps = (await client.getConnectedApps()).filter((app) => app.connected);
  if (apps.length > 0) break;
  await delay(250);
}
let app = [...apps].reverse().find((candidate) => candidate.appType === 'web') || apps.at(-1);
if (!app) throw new Error('No Hosanna app is connected to the debug proxy');

const refreshApp = async () => {
  const connectedApps = (await client.getConnectedApps()).filter((candidate) => candidate.connected);
  app = [...connectedApps].reverse().find((candidate) => candidate.appType === 'web') || connectedApps.at(-1) || app;
  return app;
};

const getCollectionView = async () => {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    await refreshApp();
    const wire = await client.executeCommand(app.appId, RemoteDebugCommand.GetCollectionView, undefined, 30_000);
    const collectionView = parseMessage(wire).find((candidate) => candidate.id === collectionViewId);
    if (collectionView) return collectionView;
    await delay(250);
  }
  throw new Error(`${collectionViewId} not found in GetCollectionView response`);
};

const sendRawKey = async (key, pressed) => {
  await refreshApp();
  return client.executeCommand(app.appId, RemoteDebugCommand.SendKeyEvent, { key, pressed });
};
const press = async (key, settleMilliseconds = 500) => {
  await sendRawKey(key, true);
  await delay(80);
  await sendRawKey(key, false);
  await delay(settleMilliseconds);
};

const snapshot = async (scenario, extra = {}) => {
  const collectionView = await getCollectionView();
  const rowIndices = collectionView.rows.map((row) => row.index);
  const rowsWire = await client.executeCommand(
    app.appId,
    RemoteDebugCommand.GetRowsSlice,
    { row_indices: rowIndices },
    30_000,
  );
  const state = parseMessage(rowsWire);
  if (typeof state?.virtualY !== 'number') {
    throw new Error('CollectionView runtime fields not found in GetRowsSlice response');
  }
  const focusedRow = collectionView.rows.find((row) => row.index === collectionView.focusedRowIndex);
  const focusedCell = focusedRow?.cells?.find((cell) => cell.index === collectionView.focusedItemIndex);
  const visibleRange = [state.firstVisibleRow, state.lastVisibleRow];
  const stickyRowIndices = (state.rows ?? []).filter((row) => row.isSticky).map((row) => row.index);
  const activeRowIndices = rowIndices.filter((rowIndex) =>
    (rowIndex >= visibleRange[0] && rowIndex <= visibleRange[1]) ||
    stickyRowIndices.includes(rowIndex) ||
    rowIndex === collectionView.focusedRowIndex
  );
  const posterFocusIndicator = focusIndicatorSource === 'poster' ? collectionView.focusIndicator : undefined;
  return {
    fixture,
    variant,
    strategy,
    scenario,
    ...extra,
    focusedIndices: [collectionView.focusedRowIndex, collectionView.focusedItemIndex],
    targetIndices: [collectionView.targetRowIndex ?? collectionView.focusedRowIndex, collectionView.targetItemIndex ?? collectionView.focusedItemIndex],
    virtualY: round(state.virtualY),
    targetVirtualY: round(state.targetVirtualY),
    isAnimating: state.cvIsAnimating,
    visibleRange,
    stickyRowIndices,
    focusSlot: focusSlot(collectionView),
    ...(posterFocusIndicator ? {
      focusIndicator: {
        translation: roundPair(posterFocusIndicator.translation),
        size: roundPair(posterFocusIndicator.size),
        visible: posterFocusIndicator.visible === true,
      },
    } : focusedCell ? {
      focusIndicator: {
        translation: [round(focusedCell.translation[0] + 4), round(focusedCell.translation[1] + 4)],
        size: [round(focusedCell.cellSize[0] - 8), round(focusedCell.cellSize[1] - 8)],
        visible: true,
      },
    } : {}),
    rows: activeRowIndices.map((rowIndex) => {
      const row = collectionView.rows.find((candidate) => candidate.index === rowIndex);
      const rowState = state.rows?.find((candidate) => candidate.index === rowIndex);
      return {
        rowIndex,
        rowLabel: row?.rowLabel,
        rowType: row?.constructor ?? row?.dataSourceRowType,
        isHidden: row?.isHidden ?? rowState?.isHidden ?? false,
        isSticky: rowState?.isSticky ?? false,
        translation: roundPair(rowState?.translation),
        virtualX: round(row?.virtualX ?? row?.virtualPosition ?? 0),
        targetVirtualX: round(row?.targetVirtualX ?? row?.targetPosition ?? row?.virtualX ?? row?.virtualPosition ?? 0),
        cells: (row?.cells ?? []).map((cell) => ({
          cellIndex: cell.index,
          translation: roundPair(cell.translation),
          size: roundPair(cell.cellSize),
        })),
      };
    }),
  };
};

const compactTraversalCheckpoint = (checkpoint) => ({
  ...checkpoint,
  rows: checkpoint.rows.map((row) => row.rowIndex === checkpoint.focusedIndices[0]
    ? row
    : { ...row, cells: [] }),
});
const trajectoryExtra = (trajectory) => includeTrajectory ? { trajectory } : {};

const captureAnimation = async (key) => {
  if (!includeTrajectory) {
    await press(key, 750);
    return [];
  }
  const frames = [];
  await sendRawKey(key, true);
  await delay(80);
  await sendRawKey(key, false);
  for (let elapsed = 0; elapsed <= 2_000; elapsed += 50) {
    await delay(elapsed === 0 ? 0 : 50);
    const frame = await snapshot(`frame-${String(elapsed).padStart(4, '0')}`);
    const focusedRowIndex = frame.focusedIndices[0];
    frames.push({
      elapsed,
      focusedIndices: frame.focusedIndices,
      targetIndices: frame.targetIndices,
      virtualY: frame.virtualY,
      targetVirtualY: frame.targetVirtualY,
      isAnimating: frame.isAnimating,
      stickyRowIndices: frame.stickyRowIndices,
      focusIndicator: frame.focusIndicator,
      focusSlot: frame.focusSlot,
      rows: frame.rows.map((row) => ({
        rowIndex: row.rowIndex,
        rowLabel: row.rowLabel,
        isHidden: row.isHidden,
        isSticky: row.isSticky,
        translation: row.translation,
        virtualX: row.virtualX,
        targetVirtualX: row.targetVirtualX,
        ...(row.rowIndex === focusedRowIndex ? { cells: row.cells } : { cells: [] }),
      })),
    });
    if (elapsed > 0 && !frame.isAnimating) break;
  }
  return frames;
};

const enterCollectionView = async () => {
  for (let index = 0; index < entryKeyCount; index++) await press('Down');
};

const waitForSettledSnapshot = async (scenario, supplementaryFocusTrajectory, extra = {}) => {
  const deadline = Date.now() + 10_000;
  let previousSettledFingerprint;
  let stableSettledSamples = 0;
  while (Date.now() < deadline) {
    const state = await snapshot(scenario, extra);
    appendFocusSlot(supplementaryFocusTrajectory, state.focusSlot);
    if (!state.isAnimating && state.virtualY === state.targetVirtualY) {
      const settledFingerprint = JSON.stringify(state);
      stableSettledSamples = settledFingerprint === previousSettledFingerprint
        ? stableSettledSamples + 1
        : 1;
      previousSettledFingerprint = settledFingerprint;
      if (stableSettledSamples >= 3) {
        return {
          ...state,
          ...(includeFocusSlotTrajectory ? { supplementaryFocusTrajectory } : {}),
        };
      }
    } else {
      previousSettledFingerprint = undefined;
      stableSettledSamples = 0;
    }
    await delay(50);
  }
  throw new Error(`${scenario} did not settle before capture timeout`);
};

const navigateToCell = async (rowIndex) => {
  for (let step = 0; step < 100; step++) {
    const current = await getCollectionView();
    const slot = focusSlot(current);
    if (slot.kind === 'cell' && slot.rowIndex === rowIndex) return;
    if (current.focusedRowIndex > rowIndex) {
      throw new Error(`Cannot navigate backwards to row ${rowIndex}`);
    }
    await press('Down', 750);
  }
  throw new Error(`Could not navigate to cell row ${rowIndex}`);
};

const navigateToBottomCell = async () => {
  const collectionView = await getCollectionView();
  const lastRowIndex = Math.max(...collectionView.rows.map((row) => row.index));
  await navigateToCell(lastRowIndex);
};

const captureLongPress = async (key, scenario, requireMovement = false) => {
  const trajectory = [];
  const supplementaryFocusTrajectory = [];
  const initial = await snapshot(`${scenario}-initial`);
  appendFocusSlot(supplementaryFocusTrajectory, initial.focusSlot);
  await sendRawKey(key, true);
  try {
    if (includeTrajectory) {
      for (let elapsed = 0; elapsed <= 3_000; elapsed += 100) {
        if (elapsed > 0) await delay(100);
        const frame = await snapshot(`${scenario}-frame-${String(elapsed).padStart(4, '0')}`);
        appendFocusSlot(supplementaryFocusTrajectory, frame.focusSlot);
        const focusedRowIndex = frame.focusedIndices[0];
        trajectory.push({
          elapsed,
          focusedIndices: frame.focusedIndices,
          targetIndices: frame.targetIndices,
          virtualY: frame.virtualY,
          targetVirtualY: frame.targetVirtualY,
          isAnimating: frame.isAnimating,
          stickyRowIndices: frame.stickyRowIndices,
          focusIndicator: frame.focusIndicator,
          focusSlot: frame.focusSlot,
          rows: frame.rows.map((row) => ({
            rowIndex: row.rowIndex,
            rowLabel: row.rowLabel,
            isHidden: row.isHidden,
            isSticky: row.isSticky,
            translation: row.translation,
            virtualX: row.virtualX,
            targetVirtualX: row.targetVirtualX,
            ...(row.rowIndex === focusedRowIndex ? { cells: row.cells } : { cells: [] }),
          })),
        });
      }
    } else {
      for (let elapsed = 0; elapsed <= 3_000; elapsed += 20) {
        if (elapsed > 0) await delay(20);
        appendFocusSlot(supplementaryFocusTrajectory, focusSlot(await getCollectionView()));
      }
    }
  } finally {
    await sendRawKey(key, false);
  }
  const settled = await waitForSettledSnapshot(
    scenario,
    supplementaryFocusTrajectory,
    trajectoryExtra(trajectory),
  );
  const moved = focusSlotKey(settled.focusSlot) !== focusSlotKey(initial.focusSlot) ||
    settled.virtualY !== initial.virtualY;
  if (requireMovement && !moved) {
    throw new Error(`${scenario} did not move from ${focusSlotKey(initial.focusSlot)}`);
  }
  return settled;
};

const trajectoryBehaviorSignature = (scenario) => {
  const frames = scenario.trajectory ?? [];
  const focusedRows = [];
  const itemIndices = [];
  let animationStarted = false;
  let indicatorAlwaysVisible = true;
  let stickyRowsStable = true;
  let previousStickyRows;
  for (const frame of frames) {
    const rowIndex = frame.focusedIndices[0];
    if (focusedRows.at(-1) !== rowIndex) focusedRows.push(rowIndex);
    itemIndices.push(frame.focusedIndices[1]);
    animationStarted ||= frame.isAnimating;
    indicatorAlwaysVisible &&= frame.focusIndicator?.visible === true;
    const stickyRows = JSON.stringify(frame.stickyRowIndices);
    if (previousStickyRows !== undefined && previousStickyRows !== stickyRows) {
      stickyRowsStable = false;
    }
    previousStickyRows = stickyRows;
  }
  return {
    start: frames[0]?.focusedIndices,
    end: frames.at(-1)?.focusedIndices,
    focusedRows,
    stickyRowIndices: frames[0]?.stickyRowIndices,
    minItemIndex: itemIndices.length > 0 ? Math.min(...itemIndices) : undefined,
    maxItemIndex: itemIndices.length > 0 ? Math.max(...itemIndices) : undefined,
    animationStarted,
    indicatorAlwaysVisible,
    stickyRowsStable,
  };
};

const assertSettledFocus = (scenario, expectedIndices) => {
  if (JSON.stringify(scenario.focusedIndices) !== JSON.stringify(expectedIndices) ||
    JSON.stringify(scenario.targetIndices) !== JSON.stringify(expectedIndices)) {
    throw new Error(
      `${scenario.scenario} settled at ${JSON.stringify(scenario.focusedIndices)} ` +
      `targeting ${JSON.stringify(scenario.targetIndices)} instead of ${JSON.stringify(expectedIndices)}`,
    );
  }
  if (scenario.isAnimating || scenario.virtualY !== scenario.targetVirtualY) {
    throw new Error(`${scenario.scenario} did not finish in a settled geometry state`);
  }
  if (scenario.focusIndicator?.visible !== true) {
    throw new Error(`${scenario.scenario} finished without a visible CollectionView focus indicator`);
  }
};

const captureInteriorStop = async (key, scenario, releaseSlot, expectedSettledSlot) => {
  const supplementaryFocusTrajectory = [];
  appendFocusSlot(supplementaryFocusTrajectory, focusSlot(await getCollectionView()));
  let reachedTarget = false;
  await sendRawKey(key, true);
  try {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const current = await getCollectionView();
      const currentSlot = focusSlot(current);
      appendFocusSlot(supplementaryFocusTrajectory, currentSlot);
      if (focusSlotKey(currentSlot) === focusSlotKey(releaseSlot)) {
        reachedTarget = true;
        break;
      }
      await delay(20);
    }
  } finally {
    await sendRawKey(key, false);
  }
  if (!reachedTarget) {
    throw new Error(`${scenario} did not reach ${focusSlotKey(releaseSlot)} before release`);
  }
  const settled = await waitForSettledSnapshot(scenario, supplementaryFocusTrajectory);
  if (focusSlotKey(settled.focusSlot) !== focusSlotKey(expectedSettledSlot)) {
    throw new Error(
      `${scenario} settled at ${focusSlotKey(settled.focusSlot)} instead of ${focusSlotKey(expectedSettledSlot)}`,
    );
  }
  return settled;
};

const captureRapidPresses = async (key, scenario, targetSlot) => {
  const supplementaryFocusTrajectory = [];
  appendFocusSlot(supplementaryFocusTrajectory, focusSlot(await getCollectionView()));
  for (let pressIndex = 0; pressIndex < 4; pressIndex++) {
    await sendRawKey(key, true);
    await delay(10);
    await sendRawKey(key, false);
    // Web debugger key-up injection is deferred by two animation frames. Give
    // that release time to reach NativeKeyInputSequencer before the next key-down
    // while remaining comfortably inside CollectionView's 300 ms rapid-tap window.
    await delay(50);
    appendFocusSlot(supplementaryFocusTrajectory, focusSlot(await getCollectionView()));
  }
  const settled = await waitForSettledSnapshot(scenario, supplementaryFocusTrajectory);
  if (focusSlotKey(settled.focusSlot) !== focusSlotKey(targetSlot)) {
    throw new Error(
      `${scenario} settled at ${focusSlotKey(settled.focusSlot)} instead of ${focusSlotKey(targetSlot)}`,
    );
  }
  return includeFocusSlotTrajectory
    ? {
      ...settled,
      supplementaryFocusTrajectory: canonicalRapidFocusTrajectory(
        settled.supplementaryFocusTrajectory,
        settled.focusSlot,
      ),
    }
    : settled;
};

const captureInteriorUpBoundary = async (
  rowIndex,
  interiorItemIndex,
  expectedRowType,
  scenarioPrefix,
) => {
  await navigateToCell(rowIndex);
  const rowBeforeInteriorMove = (await getCollectionView()).rows.find((row) => row.index === rowIndex);
  if (rowBeforeInteriorMove?.constructor !== expectedRowType) {
    throw new Error(
      `${scenarioPrefix} row ${rowIndex} is ${rowBeforeInteriorMove?.constructor ?? 'unknown'} ` +
      `instead of ${expectedRowType}`,
    );
  }
  await press('Down', 750);
  const interiorSlot = focusSlot(await getCollectionView());
  const expectedInteriorSlot = { kind: 'cell', rowIndex, itemIndex: interiorItemIndex };
  if (focusSlotKey(interiorSlot) !== focusSlotKey(expectedInteriorSlot)) {
    throw new Error(
      `${scenarioPrefix} started at ${focusSlotKey(interiorSlot)} instead of ${focusSlotKey(expectedInteriorSlot)}`,
    );
  }

  const cellTrajectory = [interiorSlot];
  await press('Up', 750);
  const previousCell = await waitForSettledSnapshot(
    `${scenarioPrefix}-previous-cell`,
    cellTrajectory,
  );
  const expectedPreviousCell = { kind: 'cell', rowIndex, itemIndex: 0 };
  if (focusSlotKey(previousCell.focusSlot) !== focusSlotKey(expectedPreviousCell)) {
    throw new Error(
      `${scenarioPrefix} first Up settled at ${focusSlotKey(previousCell.focusSlot)} ` +
      `instead of ${focusSlotKey(expectedPreviousCell)}`,
    );
  }

  const headerTrajectory = [previousCell.focusSlot];
  await press('Up', 750);
  const header = await waitForSettledSnapshot(`${scenarioPrefix}-header`, headerTrajectory);
  const expectedHeader = { kind: 'header', rowIndex };
  if (focusSlotKey(header.focusSlot) !== focusSlotKey(expectedHeader)) {
    throw new Error(
      `${scenarioPrefix} second Up settled at ${focusSlotKey(header.focusSlot)} ` +
      `instead of ${focusSlotKey(expectedHeader)}`,
    );
  }
  return [previousCell, header];
};

const scenarios = [];
try {
  await getCollectionView();
  if (journey === 'initial') {
    scenarios.push(await snapshot('initial'));
  } else if (journey === 'single-down') {
    await enterCollectionView();
    const trajectory = await captureAnimation('Down');
    scenarios.push(await snapshot('single-down', trajectoryExtra(trajectory)));
  } else if (journey === 'long-press-down') {
    await enterCollectionView();
    scenarios.push(await captureLongPress('Down', 'long-press-down'));
  } else if (journey === 'long-press-up') {
    await enterCollectionView();
    await navigateToBottomCell();
    scenarios.push(await captureLongPress('Up', 'long-press-up'));
  } else if (journey === 'repeat-long-press-composed') {
    await enterCollectionView();
    const firstDown = await captureLongPress('Down', 'composed-down-first', true);
    assertSettledFocus(firstDown, [1, 48]);

    const reset = await captureLongPress('Up', 'composed-up-reset', true);
    assertSettledFocus(reset, [0, 0]);

    const secondDown = await captureLongPress('Down', 'composed-down-second', true);
    assertSettledFocus(secondDown, [1, 48]);
    const firstSignature = trajectoryBehaviorSignature(firstDown);
    const secondSignature = trajectoryBehaviorSignature(secondDown);
    if (JSON.stringify(firstSignature) !== JSON.stringify(secondSignature)) {
      throw new Error(
        `Repeated held Down changed behavior: ${JSON.stringify(firstSignature)} != ` +
        JSON.stringify(secondSignature),
      );
    }
    const expectedSignature = {
      start: [0, 0],
      end: [1, 48],
      focusedRows: [0, 1],
      stickyRowIndices: [0],
      minItemIndex: 0,
      maxItemIndex: 48,
      animationStarted: true,
      indicatorAlwaysVisible: true,
      stickyRowsStable: true,
    };
    if (JSON.stringify(firstSignature) !== JSON.stringify(expectedSignature)) {
      throw new Error(
        `Held Down missed trajectory, sticky, or focus-indicator behavior: ` +
        `${JSON.stringify(firstSignature)} != ${JSON.stringify(expectedSignature)}`,
      );
    }

    const rightTrajectory = await captureAnimation('Right');
    const right = await snapshot('composed-right', trajectoryExtra(rightTrajectory));
    assertSettledFocus(right, [1, 49]);

    const upTrajectory = await captureAnimation('Up');
    const up = await snapshot('composed-up', trajectoryExtra(upTrajectory));
    assertSettledFocus(up, [1, 45]);
    scenarios.push(firstDown, reset, secondDown, right, up);
  } else if (journey === 'long-press-down-interior-stop') {
    await enterCollectionView();
    scenarios.push(await captureInteriorStop(
      'Down',
      'long-press-down-interior-stop',
      { kind: 'cell', rowIndex: 2, itemIndex: 0 },
      { kind: 'cell', rowIndex: 2, itemIndex: 1 },
    ));
  } else if (journey === 'long-press-up-interior-stop') {
    await enterCollectionView();
    await navigateToBottomCell();
    scenarios.push(await captureInteriorStop(
      'Up',
      'long-press-up-interior-stop',
      { kind: 'cell', rowIndex: 5, itemIndex: 2 },
      { kind: 'cell', rowIndex: 5, itemIndex: 1 },
    ));
  } else if (journey === 'long-press-down-from-header') {
    await enterCollectionView();
    await press('Up', 750);
    const start = focusSlot(await getCollectionView());
    if (start.kind !== 'header' || start.rowIndex !== 0) {
      throw new Error(`Expected row 0 header before held Down, received ${focusSlotKey(start)}`);
    }
    scenarios.push(await captureLongPress('Down', 'long-press-down-from-header'));
  } else if (journey === 'grid-interior-up') {
    await enterCollectionView();
    scenarios.push(...await captureInteriorUpBoundary(1, 4, 'GridRow', 'grid-interior-up'));
  } else if (journey === 'list-interior-up') {
    await enterCollectionView();
    scenarios.push(...await captureInteriorUpBoundary(2, 1, 'ListRow', 'list-interior-up'));
  } else if (journey === 'rapid-down') {
    await enterCollectionView();
    await navigateToCell(1);
    scenarios.push(await captureRapidPresses(
      'Down',
      'rapid-down',
      { kind: 'cell', rowIndex: 2, itemIndex: 1 },
    ));
  } else if (journey === 'rapid-up') {
    await enterCollectionView();
    await navigateToCell(4);
    scenarios.push(await captureRapidPresses(
      'Up',
      'rapid-up',
      { kind: 'cell', rowIndex: 2, itemIndex: 2 },
    ));
  } else if (journey === 'vertical-traversal') {
    await enterCollectionView();
    const start = await getCollectionView();
    const startIndices = [start.focusedRowIndex, start.focusedItemIndex];
    const lastRowIndex = Math.max(...start.rows.map((row) => row.index));
    for (let step = 1; step <= 200; step++) {
      const before = await getCollectionView();
      const trajectory = await captureAnimation('Down');
      const after = await getCollectionView();
      if (focusSlotKey(focusSlot(after)) === focusSlotKey(focusSlot(before))) break;
      scenarios.push(compactTraversalCheckpoint(
        await snapshot(`single-down-${String(step).padStart(2, '0')}`, trajectoryExtra(trajectory)),
      ));
      if (focusSlot(after).kind === 'cell' && after.focusedRowIndex === lastRowIndex) break;
    }
    for (let step = 1; step <= 200; step++) {
      const before = await getCollectionView();
      const trajectory = await captureAnimation('Up');
      const after = await getCollectionView();
      if (focusSlotKey(focusSlot(after)) === focusSlotKey(focusSlot(before))) break;
      scenarios.push(compactTraversalCheckpoint(
        await snapshot(`single-up-${String(step).padStart(2, '0')}`, trajectoryExtra(trajectory)),
      ));
      if (
        (after.focusedRowIndex === startIndices[0] &&
          after.focusedItemIndex === startIndices[1] &&
          focusSlot(after).kind === 'cell') ||
        (focusSlot(after).kind === 'header' && after.focusedRowIndex === startIndices[0])
      ) break;
    }
  } else if (journey === 'horizontal-traversal') {
    await enterCollectionView();
    if (onlyRow !== undefined) {
      for (let step = 0; step < 200; step++) {
        const current = await getCollectionView();
        if (current.focusedRowIndex === onlyRow) break;
        if (current.focusedRowIndex > onlyRow) {
          throw new Error(`Cannot navigate backwards to requested row ${onlyRow}`);
        }
        await press('Down');
      }
      const current = await getCollectionView();
      if (current.focusedRowIndex !== onlyRow) {
        throw new Error(`Could not focus requested row ${onlyRow}`);
      }
    }
    const visitedRows = new Set();
    for (let rowStep = 0; rowStep < 200; rowStep++) {
      let current = await getCollectionView();
      const row = current.rows.find((candidate) => candidate.index === current.focusedRowIndex);
      const rowId = row?.rowLabel || row?.id || `row-${current.focusedRowIndex}`;
      if (!visitedRows.has(rowId)) {
        visitedRows.add(rowId);
        const startIndex = current.focusedItemIndex;
        let rightSteps = 0;
        let crossedIntoAnotherRow = false;
        for (let step = 1; step <= 200; step++) {
          const before = await getCollectionView();
          const trajectory = await captureAnimation('Right');
          const after = await getCollectionView();
          if (after.focusedRowIndex !== before.focusedRowIndex) {
            crossedIntoAnotherRow = true;
            scenarios.push(compactTraversalCheckpoint(await snapshot(`horizontal-${rowId}-right-row-transition`, {
              horizontalTraversal: { rowId, direction: 'right', step },
              ...trajectoryExtra(trajectory),
            })));
            break;
          }
          if (after.focusedItemIndex === before.focusedItemIndex) break;
          rightSteps++;
          scenarios.push(compactTraversalCheckpoint(await snapshot(`horizontal-${rowId}-right-${String(step).padStart(2, '0')}`, {
            horizontalTraversal: { rowId, direction: 'right', step },
            ...trajectoryExtra(trajectory),
          })));
        }
        if (crossedIntoAnotherRow) continue;
        if (rightSteps === 0) {
          scenarios.push(compactTraversalCheckpoint(await snapshot(`horizontal-${rowId}-no-move`, {
            horizontalTraversal: { rowId, direction: 'right', step: 0 },
          })));
        }
        for (let step = 1; step <= rightSteps; step++) {
          const trajectory = await captureAnimation('Left');
          current = await getCollectionView();
          scenarios.push(compactTraversalCheckpoint(await snapshot(`horizontal-${rowId}-left-${String(step).padStart(2, '0')}`, {
            horizontalTraversal: { rowId, direction: 'left', step },
            ...trajectoryExtra(trajectory),
          })));
          if (current.focusedItemIndex === startIndex) break;
        }
        const beforeExit = await getCollectionView();
        const exitTrajectory = await captureAnimation('Left');
        const afterExit = await getCollectionView();
        if (afterExit.focusedRowIndex !== beforeExit.focusedRowIndex) {
          scenarios.push(compactTraversalCheckpoint(await snapshot(`horizontal-${rowId}-left-row-transition`, {
            horizontalTraversal: { rowId, direction: 'left', step: rightSteps + 1 },
            ...trajectoryExtra(exitTrajectory),
          })));
          continue;
        }
      }
      if (onlyRow !== undefined) break;
      const before = await getCollectionView();
      await press('Down');
      const after = await getCollectionView();
      if (after.focusedRowIndex === before.focusedRowIndex && after.focusedItemIndex === before.focusedItemIndex) break;
    }
  } else if (journey === 'programmatic') {
    await enterCollectionView();
    for (let step = 1; step <= Number(args.steps || 8); step++) {
      const trajectory = await captureAnimation('Select');
      scenarios.push(await snapshot(`programmatic-${String(step).padStart(2, '0')}`, {
        programmaticStep: step,
        ...trajectoryExtra(trajectory),
      }));
    }
  } else {
    throw new Error(`Unknown journey: ${journey}`);
  }

  let artifact = { schemaVersion: 4, fixture, scenarios: [] };
  try {
    artifact = JSON.parse(await readFile(outputPath, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  if (artifact.fixture !== fixture) throw new Error(`Artifact fixture ${artifact.fixture} does not match ${fixture}`);
  artifact.schemaVersion = Math.max(artifact.schemaVersion ?? 1, 4);
  const newKeys = new Set(scenarios.map((scenario) => `${scenario.variant}:${scenario.strategy}:${scenario.scenario}`));
  artifact.scenarios = artifact.scenarios.filter((scenario) =>
    !newKeys.has(`${scenario.variant}:${scenario.strategy}:${scenario.scenario}`)
  );
  artifact.scenarios.push(...scenarios);
  artifact.scenarios.sort((left, right) =>
    `${left.variant}:${left.strategy}:${left.scenario}`.localeCompare(
      `${right.variant}:${right.strategy}:${right.scenario}`,
    )
  );
  await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
  console.log(`Captured ${scenarios.length} ${fixture}/${variant}/${strategy}/${journey} scenarios: ${outputPath}`);
} finally {
  client.close();
}
