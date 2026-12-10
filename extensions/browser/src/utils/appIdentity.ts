import { useSettingsStore } from '../store/settings-store';

export interface SelectedAppIdentity {
  appId: string;
  appType: 'web' | 'device';
}

export function getSelectedAppIdentity(): SelectedAppIdentity | null {
  const { selectedAppId, availableApps } = useSettingsStore.getState();
  const apps = Array.isArray(availableApps) ? availableApps : [];
  const selected = selectedAppId ? apps.find((app) => app.appId === selectedAppId) : undefined;
  const fallback = apps.find((app) => app.connected) ?? apps[0];
  const app = selected ?? fallback;
  if (!app) return null;

  return {
    appId: app.appId,
    appType: app.appType,
  };
}

export function getSelectedAppId(fallback = 'web-app'): string {
  return getSelectedAppIdentity()?.appId ?? fallback;
}

export function isSelectedDeviceApp(): boolean {
  return getSelectedAppIdentity()?.appType === 'device';
}
