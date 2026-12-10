import { create } from 'zustand';

interface ConnectionState {
  /** True when WebSocket to the debug proxy is open */
  proxyConnected: boolean;
  /** True when proxy returned "client not connected" (app not attached) */
  appNotConnected: boolean;
  setProxyConnected: (connected: boolean) => void;
  setAppNotConnected: (value: boolean) => void;
}

export const useConnectionStore = create<ConnectionState>((set) => ({
  proxyConnected: false,
  appNotConnected: false,
  setProxyConnected: (connected) =>
    set((s) => {
      if (s.proxyConnected === connected) return s;
      return {
        proxyConnected: connected,
        ...(connected ? {} : { appNotConnected: false }),
      };
    }),
  setAppNotConnected: (value) => set({ appNotConnected: value }),
}));
