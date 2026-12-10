import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { HosannaDebuggerClient, RemoteDebugCommand } from './debugger-client.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const strategy = args.strategy;
const scenario = args.scenario;
const outputPath = resolve(args.out || '/tmp/collection-view-contract-capture.json');
if (!['floating', 'fixed', 'hybrid'].includes(strategy) || !['initial', 'single-down', 'long-press-down'].includes(scenario)) {
  throw new Error('Usage: --strategy=floating|fixed|hybrid --scenario=initial|single-down|long-press-down [--out=/absolute/file.json]');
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
let apps = [];
const appDeadline = Date.now() + 20_000;
while (Date.now() < appDeadline) {
  apps = (await client.getConnectedApps()).filter((app) => app.connected);
  if (apps.length > 0) break;
  await delay(250);
}
const app = apps.find((candidate) => candidate.appType === 'web') || apps[0];
if (!app) throw new Error('No Hosanna app is connected to the debug proxy');

const sendRawKey = async (key, pressed) => {
  await client.executeCommand(app.appId, RemoteDebugCommand.SendKeyEvent, { key, pressed });
};
const press = async (key) => {
  await sendRawKey(key, true);
  await delay(80);
  await sendRawKey(key, false);
  await delay(400);
};

if (scenario !== 'initial') await press('Down');
let stickyLifecycle;
if (scenario === 'single-down') {
  await press('Down');
} else if (scenario === 'long-press-down') {
  const beforeWire = await client.executeCommand(app.appId, RemoteDebugCommand.GetCollectionView, undefined, 30000);
  const beforeCv = parseMessage(beforeWire).find((candidate) => candidate.id === 'collectionView');
  const rowIndices = beforeCv?.rows?.map((row) => row.index) ?? [];
  stickyLifecycle = [];
  const sampleStickyStack = async () => {
    const wire = await client.executeCommand(
      app.appId,
      RemoteDebugCommand.GetRowsSlice,
      { row_indices: rowIndices, include_cells: false },
      30000,
    );
    const stack = (parseMessage(wire).rows ?? []).filter((row) => row.isSticky).map((row) => row.index);
    if (JSON.stringify(stickyLifecycle[stickyLifecycle.length - 1]) !== JSON.stringify(stack)) {
      stickyLifecycle.push(stack);
    }
  };
  await sampleStickyStack();
  await sendRawKey('Down', true);
  const holdDeadline = Date.now() + 3000;
  while (Date.now() < holdDeadline) {
    await delay(100);
    await sampleStickyStack();
  }
  await sendRawKey('Down', false);
  await delay(500);
  await sampleStickyStack();
}

let cv;
const collectionViewDeadline = Date.now() + 5_000;
while (Date.now() < collectionViewDeadline) {
  const cvWire = await client.executeCommand(app.appId, RemoteDebugCommand.GetCollectionView, undefined, 30000);
  const collectionViews = parseMessage(cvWire);
  cv = collectionViews.find((candidate) => candidate.id === 'collectionView');
  if (cv) break;
  await delay(250);
}
if (!cv) throw new Error('collectionView not found in GetCollectionView response');
const capturedRowIndices = scenario === 'initial'
  ? [0, 1]
  : scenario === 'single-down'
    ? [cv.focusedRowIndex, cv.focusedRowIndex + 1]
    : [cv.focusedRowIndex];
const rowsWire = await client.executeCommand(
  app.appId,
  RemoteDebugCommand.GetRowsSlice,
  { row_indices: cv.rows.map((row) => row.index) },
  30000
);
const viewData = parseMessage(rowsWire);
if (args.debug === 'true') console.log(JSON.stringify(viewData, null, 2));
if (typeof viewData?.virtualY !== 'number') throw new Error('CollectionView runtime fields not found in GetRowsSlice response');
const focusedRow = cv.rows.find((row) => row.index === cv.focusedRowIndex);
const focusedCell = focusedRow?.cells?.find((cell) => cell.index === cv.focusedItemIndex);
const focusOffset = [4, 4];
const scenarioCapture = {
  strategy,
  scenario,
  focusedIndices: [cv.focusedRowIndex, cv.focusedItemIndex],
  virtualY: viewData.virtualY,
  targetVirtualY: viewData.targetVirtualY,
  isAnimating: viewData.cvIsAnimating,
  visibleRange: [viewData.firstVisibleRow, viewData.lastVisibleRow],
  stickyRowIndices: (viewData.rows ?? []).filter((row) => row.isSticky).map((row) => row.index),
  ...(stickyLifecycle ? { stickyLifecycle } : {}),
  focusIndicator: scenario !== 'initial' && focusedCell ? {
    translation: [focusedCell.translation[0] + focusOffset[0], focusedCell.translation[1] + focusOffset[1]],
    size: [focusedCell.cellSize[0] - 8, focusedCell.cellSize[1] - 8],
    visible: true,
  } : undefined,
  rows: capturedRowIndices.map((rowIndex) => {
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

let artifact = { schemaVersion: 1, fixture: 'sticky-mixed', scenarios: [] };
try {
  artifact = JSON.parse(await readFile(outputPath, 'utf8'));
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}
artifact.scenarios = artifact.scenarios.filter((entry) => !(entry.strategy === strategy && entry.scenario === scenario));
artifact.scenarios.push(scenarioCapture);
await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
console.log(outputPath);
client.close();
