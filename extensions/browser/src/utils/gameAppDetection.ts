import type { AppInfo } from './appDiscovery';

const GAME_APP_IDS = new Set(['hosanna-game']);
const GAME_APP_NAMES = new Set(['hosanna game', 'hosanna game runtime']);

function normalize(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export function isHosannaGameApp(app: AppInfo | null | undefined): boolean {
  if (!app) return false;
  if (GAME_APP_IDS.has(normalize(app.appId))) return true;
  return GAME_APP_NAMES.has(normalize(app.metadata?.name));
}
