/** Vite dev manifest: same path as [vite-pkg-assets-manifest.ts](../../../../hosanna-ui/platforms/web/lib/vite-pkg-assets-manifest.ts) */
export const PKG_ASSETS_MANIFEST_PATH = '/__hosanna-pkg-assets.json';

export type PkgAssetsManifestWire = {
  ready: boolean;
  paths: string[];
};

export function getPkgAssetsManifestUrl(origin: string): string {
  const base = origin.replace(/\/$/, '');
  return `${base}${PKG_ASSETS_MANIFEST_PATH}`;
}
