import { HosannaDebuggerClient, RemoteDebugCommand } from './debugger-client.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((argument) => {
  const [key, ...value] = argument.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const down = Number(args.down ?? 0);
const right = Number(args.right ?? 0);
const delay = (milliseconds) => new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
const client = new HosannaDebuggerClient(
  Number(process.env.HOSANNA_MANAGEMENT_PORT ?? 59150),
  'localhost',
);
const apps = (await client.getConnectedApps()).filter((app) => app.connected);
const app = [...apps].reverse().find((candidate) => candidate.appType === 'web') || apps[apps.length - 1];
if (!app) throw new Error('No Hosanna app is connected to the debug proxy');

const press = async (key) => {
  await client.executeCommand(app.appId, RemoteDebugCommand.SendKeyEvent, { key, pressed: true });
  await delay(80);
  await client.executeCommand(app.appId, RemoteDebugCommand.SendKeyEvent, { key, pressed: false });
  await delay(500);
};

try {
  for (let index = 0; index < down; index++) await press('Down');
  for (let index = 0; index < right; index++) await press('Right');
  await press('Select');
} finally {
  client.close();
}
