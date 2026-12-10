import { HosannaDebuggerClient, RemoteDebugCommand } from './debugger-client.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((argument) => {
  const [key, ...value] = argument.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const mainTabs = ['films', 'seasons', 'related', 'categories'];
const secondaryTabs = ['season-1', 'season-2', 'season-3'];
const mainIndex = mainTabs.indexOf(args.main);
const secondaryIndex = args.secondary === undefined ? -1 : secondaryTabs.indexOf(args.secondary);
if (mainIndex === -1 || (args.secondary !== undefined && (args.main !== 'seasons' || secondaryIndex === -1))) {
  throw new Error('Usage: --main=films|seasons|related|categories [--secondary=season-1|season-2|season-3]');
}

const parseMessage = (response) => {
  const message = typeof response?.message === 'string' ? response.message : response;
  return typeof message === 'string' ? JSON.parse(message) : message;
};
const delay = (milliseconds) => new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
const client = new HosannaDebuggerClient(
  Number(process.env.HOSANNA_MANAGEMENT_PORT ?? 59150),
  'localhost',
);

let apps = [];
const deadline = Date.now() + 20_000;
while (Date.now() < deadline) {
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
  const collectionViewDeadline = Date.now() + 30_000;
  while (Date.now() < collectionViewDeadline) {
    await refreshApp();
    try {
      const wire = await client.executeCommand(app.appId, RemoteDebugCommand.GetCollectionView, undefined, 5_000);
      const collectionView = parseMessage(wire).find((candidate) => candidate.id === 'collectionView');
      if (collectionView) return collectionView;
    } catch {}
    await delay(250);
  }
  throw new Error('collectionView not found in GetCollectionView response');
};
const press = async (key) => {
  await refreshApp();
  await client.executeCommand(app.appId, RemoteDebugCommand.SendKeyEvent, { key, pressed: true });
  await delay(80);
  await client.executeCommand(app.appId, RemoteDebugCommand.SendKeyEvent, { key, pressed: false });
  await delay(600);
};
try {
  for (let attempt = 0; attempt < 12; attempt++) {
    const collectionView = await getCollectionView();
    if (collectionView.focusedRowIndex === 2) break;
    await press('Down');
  }
  let collectionView = await getCollectionView();
  if (collectionView.focusedRowIndex !== 2) {
    throw new Error(`Could not focus row-tabs at row 2; focused row ${collectionView.focusedRowIndex}`);
  }
  while (collectionView.focusedItemIndex < mainIndex) {
    await press('Right');
    collectionView = await getCollectionView();
  }
  await press('Select');

  if (secondaryIndex >= 0) {
    for (let attempt = 0; attempt < 12; attempt++) {
      collectionView = await getCollectionView();
      if (collectionView.focusedRowIndex === 4) break;
      if (collectionView.focusedRowIndex >= 7 && collectionView.focusedRowIndex <= 9) {
        await press('Left');
      } else {
        await press('Down');
      }
    }
    collectionView = await getCollectionView();
    if (collectionView.focusedRowIndex !== 4) {
      throw new Error(`Could not focus row-seasons at row 4; focused row ${collectionView.focusedRowIndex}`);
    }
    while (collectionView.focusedItemIndex < secondaryIndex) {
      await press('Down');
      collectionView = await getCollectionView();
      if (collectionView.focusedRowIndex !== 4) {
        throw new Error(`Secondary selection left row-seasons at item ${collectionView.focusedItemIndex}`);
      }
    }
    await press('Select');
  }

  collectionView = await getCollectionView();
  console.log(`Prepared SeasonList ${args.main}${args.secondary ? `/${args.secondary}` : ''} at [${collectionView.focusedRowIndex}, ${collectionView.focusedItemIndex}]`);
} finally {
  client.close();
}
