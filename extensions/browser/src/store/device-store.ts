import { create } from 'zustand';
import type { IGetDeviceInfoResponse } from '../types/websocketResponses';
import { sendDeviceInfoRequestWhenOpenOrNow } from '../utils/socketUtils';

interface DeviceState {
  deviceInfo: IGetDeviceInfoResponse | null;
  isLoading: boolean;
  error: string | null;
  lastUpdatedAt: number | null;
  setDeviceInfo: (deviceInfo: IGetDeviceInfoResponse) => void;
  setLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
  clear: () => void;
}

let requestTimeout: ReturnType<typeof setTimeout> | null = null;

function clearRequestTimeout(): void {
  if (requestTimeout) {
    clearTimeout(requestTimeout);
    requestTimeout = null;
  }
}

export const useDeviceStore = create<DeviceState>((set) => ({
  deviceInfo: null,
  isLoading: false,
  error: null,
  lastUpdatedAt: null,
  setDeviceInfo: (deviceInfo) => {
    clearRequestTimeout();
    set({ deviceInfo, isLoading: false, error: null, lastUpdatedAt: Date.now() });
  },
  setLoading: (isLoading) => set({ isLoading }),
  setError: (error) => {
    clearRequestTimeout();
    set({ error, isLoading: false });
  },
  clear: () => {
    clearRequestTimeout();
    set({ deviceInfo: null, isLoading: false, error: null, lastUpdatedAt: null });
  },
}));

export function fetchDeviceInfo(force = false): void {
  const { isLoading } = useDeviceStore.getState();
  if (isLoading && !force) return;

  clearRequestTimeout();
  useDeviceStore.getState().setLoading(true);
  useDeviceStore.getState().setError(null);
  sendDeviceInfoRequestWhenOpenOrNow();
  requestTimeout = setTimeout(() => {
    useDeviceStore.getState().setError('Timed out waiting for GetDeviceInfo response. Check that the running app includes the latest hosanna-ui2 debugger command.');
  }, 5000);
}
