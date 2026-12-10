import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { HosannaDebuggerClient, RemoteDebugCommand } from './debugger-client.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const strategy = args.strategy;
const tabId = args.tab;
const outputPath = resolve(args.out || '/tmp/cv-contract-capture.json');
const tabs = ['supplements', 'collections', 'categories', 'related'];
const tabIndex = tabs.indexOf(tabId);
if (!['floating', 'fixed', 'hybrid'].includes(strategy) || tabIndex === -1) {
  throw new Error('Usage: --strategy=floating|fixed|hybrid --tab=supplements|collections|categories|related [--out=/absolute/file.json]');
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

const snapshot = async () => {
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
    scenario: `tab-${tabId}`,
    selectedTab: tabId,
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
    rows: rowIndices.map((rowIndex) => {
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

try {
  // Enter the CollectionView and move from the hero row to the tab selector.
  await getCollectionView();
  await press('Down');
  await press('Down');
  for (let index = 0; index < tabIndex; index++) await press('Right');

  const selected = await getCollectionView();
  if (selected.focusedRowIndex !== 1 || selected.focusedItemIndex !== tabIndex) {
    throw new Error(`Tab selector did not settle on [1, ${tabIndex}]; received [${selected.focusedRowIndex}, ${selected.focusedItemIndex}]`);
  }
  const scenarioCapture = await snapshot();

  let artifact = { schemaVersion: 2, fixture: 'sticky-mixed', scenarios: [] };
  try {
    artifact = JSON.parse(await readFile(outputPath, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  artifact.schemaVersion = Math.max(artifact.schemaVersion ?? 1, 2);
  artifact.scenarios = artifact.scenarios.filter((entry) =>
    !(entry.strategy === strategy && entry.scenario === `tab-${tabId}`)
  );
  artifact.scenarios.push(scenarioCapture);
  await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
  console.log(`Captured ${strategy}:${tabId} tab layout: ${outputPath}`);
} finally {
  client.close();
}
