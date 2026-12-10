/**
 * Dev-only Vite plugin: serves GET /__hosanna-pkg-assets.json with pkg:/ paths for debugger autocompletion.
 * Scan runs asynchronously after server start (non-blocking). CORS * on this route so the DevTools extension panel can fetch.
 */
import type { Plugin } from 'vite';
import fs from 'fs/promises';
import path from 'path';

const MANIFEST_PATH = '/__hosanna-pkg-assets.json';

export type PkgAssetsManifest = {
  ready: boolean;
  paths: string[];
};

/** Roots relative to project root; each file becomes pkg:/assets/... (forward slashes). */
const SCAN_ROOTS: Array<{ relativeDir: string; pkgBase: string }> = [
  { relativeDir: 'assets', pkgBase: 'pkg:/assets' },
  { relativeDir: 'public/assets', pkgBase: 'pkg:/assets' },
];

async function walkFiles(dir: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      await walkFiles(full, out);
    } else if (e.isFile()) {
      out.push(full);
    }
  }
}

function toPkgPath(absFile: string, absRoot: string, pkgBase: string): string {
  const rel = path.relative(absRoot, absFile);
  const posix = rel.split(path.sep).join('/');
  return `${pkgBase}/${posix}`;
}

async function scanProjectAssets(projectRoot: string): Promise<string[]> {
  const set = new Set<string>();
  for (const { relativeDir, pkgBase } of SCAN_ROOTS) {
    const absRoot = path.resolve(projectRoot, relativeDir);
    const files: string[] = [];
    await walkFiles(absRoot, files);
    for (const f of files) {
      set.add(toPkgPath(f, absRoot, pkgBase));
    }
  }
  return [...set].sort();
}

type ConnectServer = {
  middlewares: { use: (fn: (req: unknown, res: unknown, next: () => void) => void) => void };
};

function attachManifestMiddleware(server: ConnectServer, manifest: PkgAssetsManifest): void {
  server.middlewares.use((req, res, next) => {
    const r = req as { url?: string; method?: string };
    const url = r.url?.split('?')[0] ?? '';
    if (url !== MANIFEST_PATH) {
      next();
      return;
    }
    if (r.method === 'OPTIONS') {
      const out = res as {
        setHeader: (k: string, v: string) => void;
        statusCode: number;
        end: () => void;
      };
      out.setHeader('Access-Control-Allow-Origin', '*');
      out.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      out.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      out.statusCode = 204;
      out.end();
      return;
    }
    if (r.method !== 'GET') {
      next();
      return;
    }
    const out = res as {
      setHeader: (k: string, v: string) => void;
      end: (b: string) => void;
    };
    out.setHeader('Content-Type', 'application/json; charset=utf-8');
    out.setHeader('Access-Control-Allow-Origin', '*');
    out.end(JSON.stringify(manifest));
  });
}

export function pkgAssetsManifestPlugin(): Plugin {
  const manifest: PkgAssetsManifest = { ready: false, paths: [] };
  let projectRoot = process.cwd();

  return {
    name: 'hosanna-pkg-assets-manifest',
    configResolved(config) {
      projectRoot = config.root;
    },
    configureServer(server) {
      attachManifestMiddleware(server, manifest);

      setImmediate(() => {
        void scanProjectAssets(projectRoot)
          .then((paths) => {
            manifest.paths = paths;
            manifest.ready = true;
            console.info(`[hosanna-pkg-assets-manifest] indexed ${paths.length} pkg paths`);
          })
          .catch((err) => {
            console.error('[hosanna-pkg-assets-manifest] scan failed', err);
            manifest.ready = true;
            manifest.paths = [];
          });
      });
    },
    configurePreviewServer(server) {
      attachManifestMiddleware(server, manifest);
      setImmediate(() => {
        void scanProjectAssets(projectRoot)
          .then((paths) => {
            manifest.paths = paths;
            manifest.ready = true;
          })
          .catch(() => {
            manifest.ready = true;
            manifest.paths = [];
          });
      });
    },
  };
}
