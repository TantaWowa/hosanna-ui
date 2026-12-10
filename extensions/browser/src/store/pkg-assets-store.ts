import { create } from 'zustand';
import type { PkgAssetsManifestWire } from '../utils/pkgAssetsManifest';
import { getPkgAssetsManifestUrl } from '../utils/pkgAssetsManifest';

type PkgAssetsState = {
  cachedOrigin: string | null;
  manifest: PkgAssetsManifestWire | null;
  isLoading: boolean;
  pollGeneration: number;
  setManifest: (origin: string, m: PkgAssetsManifestWire) => void;
  setLoading: (loading: boolean) => void;
  beginFetch: (origin: string) => void;
  clearCache: () => void;
};

export const usePkgAssetsStore = create<PkgAssetsState>((set, get) => ({
  cachedOrigin: null,
  manifest: null,
  isLoading: false,
  pollGeneration: 0,
  setManifest: (origin, m) =>
    set({
      cachedOrigin: origin,
      manifest: m,
      isLoading: !m.ready,
    }),
  setLoading: (loading) => set({ isLoading: loading }),
  beginFetch: (origin) =>
    set({
      cachedOrigin: origin,
      manifest: null,
      isLoading: true,
      pollGeneration: get().pollGeneration + 1,
    }),
  clearCache: () =>
    set({
      cachedOrigin: null,
      manifest: null,
      isLoading: false,
      pollGeneration: get().pollGeneration + 1,
    }),
}));

const POLL_INTERVAL_MS = 350;
const MAX_POLL_ATTEMPTS = 80;

export function clearPkgAssetsCache(): void {
  usePkgAssetsStore.getState().clearCache();
}

/**
 * Fetches pkg asset manifest from the Vite dev server (when available).
 * Polls until `ready` is true or max attempts.
 */
export function fetchPkgAssetsIfNeeded(origin: string | null): void {
  if (!origin) return;

  const st = usePkgAssetsStore.getState();

  if (st.cachedOrigin === origin && st.manifest?.ready) {
    return;
  }
  if (st.cachedOrigin === origin && st.isLoading) {
    return;
  }

  st.beginFetch(origin);
  const gen = usePkgAssetsStore.getState().pollGeneration;

  const pollOnce = async (attempt: number): Promise<void> => {
    const cur = usePkgAssetsStore.getState();
    if (cur.pollGeneration !== gen || cur.cachedOrigin !== origin) {
      return;
    }

    try {
      const url = getPkgAssetsManifestUrl(origin);
      const res = await fetch(url, { credentials: 'omit' });
      if (!res.ok) {
        usePkgAssetsStore.getState().setManifest(origin, { ready: true, paths: [] });
        return;
      }
      const data = (await res.json()) as PkgAssetsManifestWire;
      const paths = Array.isArray(data.paths) ? data.paths : [];
      const ready = Boolean(data.ready);

      usePkgAssetsStore.getState().setManifest(origin, { ready, paths });

      const after = usePkgAssetsStore.getState();
      if (after.pollGeneration !== gen || after.cachedOrigin !== origin) {
        return;
      }

      if (!ready && attempt < MAX_POLL_ATTEMPTS) {
        window.setTimeout(() => void pollOnce(attempt + 1), POLL_INTERVAL_MS);
      } else if (!ready && attempt >= MAX_POLL_ATTEMPTS) {
        usePkgAssetsStore.getState().setManifest(origin, { ready: true, paths });
      }
    } catch {
      usePkgAssetsStore.getState().setManifest(origin, { ready: true, paths: [] });
    }
  };

  void pollOnce(0);
}
