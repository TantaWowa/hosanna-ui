import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { HosannaDebuggerClient, RemoteDebugCommand } from './debugger-client.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const strategy = args.strategy;
const outputPath = resolve(args.out || '/tmp/cv-contract-capture.json');
if (!['floating', 'fixed', 'hybrid'].includes(strategy)) {
  throw new Error('Usage: --strategy=floating|fixed|hybrid [--out=/absolute/file.json]');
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

const snapshot = async (scenario) => {
  const cv = await getCollectionView();
  // GetCollectionView does not expose the visible-range fields returned by
  // GetRowsSlice. Request every deterministic fixture row, then retain all
  // returned translations so each checkpoint can detect visibility/layout
  // regressions without guessing the range in advance.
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
    focusedIndices: [cv.focusedRowIndex, cv.focusedItemIndex],
    virtualY: viewData.virtualY,
    targetVirtualY: viewData.targetVirtualY,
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
        isSticky: rowState?.isSticky ?? false,
        translation: rowState?.translation ?? [0, 0],
        cells: (row?.cells ?? []).map((cell) => ({ cellIndex: cell.index, translation: cell.translation })),
      };
      }),
  };
};

try {
  // The first Down transfers page focus into the CollectionView. Traversal
  // checkpoints begin with the next Down, matching the existing single-down.
  await getCollectionView();
  await press('Down');
  const scenarios = [];
  const start = await getCollectionView();
  const startIndices = [start.focusedRowIndex, start.focusedItemIndex];

  for (let step = 1; step <= 100; step++) {
    const before = await getCollectionView();
    await press('Down');
    const after = await getCollectionView();
    if (after.focusedRowIndex === before.focusedRowIndex && after.focusedItemIndex === before.focusedItemIndex) break;
    scenarios.push(await snapshot(`single-down-${String(step).padStart(2, '0')}`));
  }

  for (let step = 1; step <= 100; step++) {
    const before = await getCollectionView();
    await press('Up');
    const after = await getCollectionView();
    if (after.focusedRowIndex === before.focusedRowIndex && after.focusedItemIndex === before.focusedItemIndex) break;
    scenarios.push(await snapshot(`single-up-${String(step).padStart(2, '0')}`));
    if (after.focusedRowIndex === startIndices[0] && after.focusedItemIndex === startIndices[1]) break;
  }

  let artifact = { schemaVersion: 1, fixture: 'sticky-mixed', scenarios: [] };
  try {
    artifact = JSON.parse(await readFile(outputPath, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  artifact.scenarios = artifact.scenarios.filter((entry) =>
    entry.strategy !== strategy || !/^single-(down|up)-\d+$/.test(entry.scenario)
  );
  artifact.scenarios.push(...scenarios);
  await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
  console.log(`Captured ${scenarios.length} ${strategy} traversal checkpoints: ${outputPath}`);
} finally {
  client.close();
}
