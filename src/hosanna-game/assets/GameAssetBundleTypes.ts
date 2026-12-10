export interface GameAssetBundleState {
  bundleId: string;
  manifestUrl: string;
  state: 'not-loaded' | 'loading' | 'ready' | 'failed';
  manifest?: unknown;
  error?: string;
}
