import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { HosannaDebuggerClient, RemoteDebugCommand } from './debugger-client.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const strategy = args.strategy;
const tabId = args.tab;
const targetRowId = args.row;
const outputPath = resolve(args.out || '/tmp/cv-contract-capture.json');
const tabs = ['supplements', 'collections', 'categories', 'related'];
const tabIndex = tabId === undefined ? -1 : tabs.indexOf(tabId);
if (!['floating', 'fixed', 'hybrid'].includes(strategy) || (tabId !== undefined && tabIndex === -1)) {
  throw new Error('Usage: --strategy=floating|fixed|hybrid [--tab=supplements|collections|categories|related] [--out=/absolute/file.json]');
}

const parseMessage = (response) => {
  const message = typeof response?.message === 'string' ? response.message : response;
  return typeof message === 'string' ? JSON.parse(message) : message;
};
const delay = (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
const client = new HosannaDebuggerClient(
  Number(process.env.HOSANNA_MANAGEMENT_PORT ?? 59150),
  'localhost',
);

const appDeadline = Date.now() + 20_000;
let apps = [];
while (Date.now() < appDeadline) {
  apps = (await client.getConnectedApps()).filter((app) => app.connected);
  if (apps.length > 0) break;
  await delay(250);
}
const app = apps.find((candidate) => candidate.appType === 'web') || apps[0];
if (!app) throw new Error('No Hosanna app is connected to the debug proxy');

const getCollectionView = async () => {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const wire = await client.executeCommand(app.appId, RemoteDebugCommand.GetCollectionView, undefined, 30_000);
    const cv = parseMessage(wire).find((candidate) => candidate.id === 'collectionView');
    if (cv) return cv;
    await delay(250);
  }
  throw new Error('collectionView not found in GetCollectionView response');
};

const press = async (key) => {
  await client.executeCommand(app.appId, RemoteDebugCommand.SendKeyEvent, { key, pressed: true });
  await delay(80);
  await client.executeCommand(app.appId, RemoteDebugCommand.SendKeyEvent, { key, pressed: false });
  await delay(500);
};

const snapshot = async (scenario, rowId, direction, step) => {
  const cv = await getCollectionView();
  const rowIndices = cv.rows.map((row) => row.index);
  const rowsWire = await client.executeCommand(
    app.appId,
    RemoteDebugCommand.GetRowsSlice,
    { row_indices: rowIndices },
    30_000,
  );
  const viewData = parseMessage(rowsWire);
  const focusedRow = cv.rows.find((row) => row.index === cv.focusedRowIndex);
  const focusedCell = focusedRow?.cells?.find((cell) => cell.index === cv.focusedItemIndex);
  return {
    strategy,
    scenario,
    horizontalTraversal: { rowId, direction, step },
    ...(tabId ? { selectedTab: tabId } : {}),
    focusedIndices: [cv.focusedRowIndex, cv.focusedItemIndex],
    virtualY: viewData.virtualY,
    targetVirtualY: viewData.targetVirtualY,
    virtualX: focusedRow?.virtualX ?? focusedRow?.virtualPosition ?? 0,
    isAnimating: viewData.cvIsAnimating,
    visibleRange: [viewData.firstVisibleRow, viewData.lastVisibleRow],
    stickyRowIndices: (viewData.rows ?? []).filter((row) => row.isSticky).map((row) => row.index),
    ...(focusedCell ? {
      focusIndicator: {
        translation: [focusedCell.translation[0] + 4, focusedCell.translation[1] + 4],
        size: [focusedCell.cellSize[0] - 8, focusedCell.cellSize[1] - 8],
        visible: true,
      },
    } : {}),
    rows: rowIndices
      .filter((rowIndex) => rowIndex >= viewData.firstVisibleRow && rowIndex <= viewData.lastVisibleRow)
      .map((rowIndex) => {
        const row = cv.rows.find((candidate) => candidate.index === rowIndex);
        const rowState = viewData.rows?.find((candidate) => candidate.index === rowIndex);
        return {
          rowIndex,
          rowLabel: row?.rowLabel,
          isHidden: row?.isHidden ?? rowState?.isHidden ?? false,
          isSticky: rowState?.isSticky ?? false,
          translation: rowState?.translation ?? [0, 0],
          cells: (row?.cells ?? []).map((cell) => ({ cellIndex: cell.index, translation: cell.translation })),
        };
      }),
  };
};

const traverseFocusedRow = async (scenarios, visitedRows) => {
  const initial = await getCollectionView();
  const row = initial.rows.find((candidate) => candidate.index === initial.focusedRowIndex);
  const rowId = row?.rowLabel || row?.id || `row-${initial.focusedRowIndex}`;
  if (visitedRows.has(rowId)) return;
  visitedRows.add(rowId);
  const startItemIndex = initial.focusedItemIndex;
  const scenarioRowId = tabId ? `tab-${tabId}-${rowId}` : rowId;
  let rightSteps = 0;
  for (let step = 1; step <= 100; step++) {
    const before = await getCollectionView();
    await press('Right');
    const after = await getCollectionView();
    if (after.focusedRowIndex !== before.focusedRowIndex || after.focusedItemIndex === before.focusedItemIndex) break;
    rightSteps++;
    scenarios.push(await snapshot(`horizontal-${scenarioRowId}-right-${String(step).padStart(2, '0')}`, rowId, 'right', step));
  }
  if (rightSteps === 0) {
    scenarios.push(await snapshot(`horizontal-${scenarioRowId}-no-move`, rowId, 'right', 0));
  }
  for (let step = 1; step <= rightSteps; step++) {
    const before = await getCollectionView();
    await press('Left');
    const after = await getCollectionView();
    if (after.focusedRowIndex !== before.focusedRowIndex || after.focusedItemIndex === before.focusedItemIndex) break;
    scenarios.push(await snapshot(`horizontal-${scenarioRowId}-left-${String(step).padStart(2, '0')}`, rowId, 'left', step));
    if (after.focusedItemIndex === startItemIndex) break;
  }
};

try {
  await getCollectionView();
  const scenarios = [];
  const visitedRows = new Set();

  if (tabId) {
    // Focus the selector, select the requested content row, then enter it.
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await getCollectionView();
      if (current.focusedRowIndex === 1) break;
      await press('Down');
    }
    let current = await getCollectionView();
    if (current.focusedRowIndex !== 1) throw new Error(`Could not focus tab selector; received row ${current.focusedRowIndex}`);
    while (current.focusedItemIndex < tabIndex) {
      await press('Right');
      current = await getCollectionView();
    }
    const selectedRowIndex = 2 + tabIndex;
    for (let attempt = 0; attempt < 6; attempt++) {
      current = await getCollectionView();
      if (current.focusedRowIndex === selectedRowIndex) break;
      await press('Down');
    }
    current = await getCollectionView();
    if (current.focusedRowIndex !== selectedRowIndex) {
      throw new Error(`Could not enter selected tab row ${selectedRowIndex}; received row ${current.focusedRowIndex}`);
    }
    await traverseFocusedRow(scenarios, visitedRows);
  } else {
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await getCollectionView();
      if (current.focusedRowIndex === 1) break;
      await press('Down');
    }
    // Visit every focusable row. Grid/List rows may consume Down internally;
    // the set guarantees one horizontal traversal per CollectionView row.
    for (let step = 0; step < 100; step++) {
      const current = await getCollectionView();
      const currentRow = current.rows.find((candidate) => candidate.index === current.focusedRowIndex);
      const currentRowId = currentRow?.rowLabel || currentRow?.id || `row-${current.focusedRowIndex}`;
      if (!targetRowId || currentRowId === targetRowId) {
        await traverseFocusedRow(scenarios, visitedRows);
      }
      const before = await getCollectionView();
      await press('Down');
      const after = await getCollectionView();
      if (after.focusedRowIndex === before.focusedRowIndex && after.focusedItemIndex === before.focusedItemIndex) break;
      if (targetRowId && visitedRows.has(targetRowId)) break;
    }
  }

  let artifact = { schemaVersion: 3, fixture: 'sticky-mixed', scenarios: [] };
  try {
    artifact = JSON.parse(await readFile(outputPath, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  artifact.schemaVersion = Math.max(artifact.schemaVersion ?? 1, 3);
  const capturedRowIds = new Set(scenarios.map((entry) => entry.horizontalTraversal.rowId));
  artifact.scenarios = artifact.scenarios.filter((entry) =>
    entry.strategy !== strategy ||
    !entry.scenario.startsWith('horizontal-') ||
    !capturedRowIds.has(entry.horizontalTraversal?.rowId) ||
    (entry.selectedTab ?? undefined) !== tabId
  );
  artifact.scenarios.push(...scenarios);
  await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
  console.log(`Captured ${scenarios.length} ${strategy} horizontal checkpoints${tabId ? ` for ${tabId}` : ''}: ${outputPath}`);
} finally {
  client.close();
}
