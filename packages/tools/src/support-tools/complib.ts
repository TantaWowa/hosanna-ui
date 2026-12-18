import AdmZip from 'adm-zip';
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { rokuFrameworkNotices } from '../lib/roku-framework-notices.js';

/**
 * Packaging and dev-serving for Roku component libraries built with
 * `hsc` libraryMode: 'standalone'. The built package root must contain a
 * `manifest` and a `components/` tree (everything self-contained — pkg:/
 * URIs inside a component library resolve to the library's own root).
 */

export interface PackageComplibOptions {
  /** Built package root (the folder containing manifest and components/). */
  src: string;
  /** Output zip path. Defaults to <src>/../<folderName>.zip */
  out?: string;
}

export function packageComponentLibrary(options: PackageComplibOptions): string {
  const src = path.resolve(options.src);
  const manifestPath = path.join(src, 'manifest');
  const componentsPath = path.join(src, 'components');

  if (!fs.existsSync(manifestPath)) {
    throw new Error(`No manifest found at ${manifestPath} — build with libraryMode "standalone" first.`);
  }
  if (!fs.existsSync(componentsPath) || !fs.statSync(componentsPath).isDirectory()) {
    throw new Error(`No components/ folder found at ${componentsPath}.`);
  }

  const out = path.resolve(options.out ?? path.join(src, '..', `${path.basename(src)}.zip`));
  fs.mkdirSync(path.dirname(out), { recursive: true });

  // source maps and build caches are dev-loop artifacts, not package content
  const filter = (filename: string) => !filename.endsWith('.map') && !filename.endsWith('.hosanna-build-cache');
  // adm-zip supports (localPath, zipPath, filter) at runtime; @types lags behind
  type AddLocalFolderWithFilter = (localPath: string, zipPath: string, filter: (filename: string) => boolean) => void;

  const zip = new AdmZip();
  const addFolder = zip.addLocalFolder.bind(zip) as AddLocalFolderWithFilter;
  zip.addLocalFile(manifestPath);
  addFolder(componentsPath, 'components', filter);
  // optional extra trees a library may carry (fonts, images, locale)
  for (const extra of ['source', 'images', 'fonts', 'locale', 'assets/licenses']) {
    const extraPath = path.join(src, extra);
    if (fs.existsSync(extraPath) && fs.statSync(extraPath).isDirectory()) {
      addFolder(extraPath, extra, filter);
    }
  }
  for (const { src: notice, dest } of rokuFrameworkNotices(process.cwd())) {
    zip.addFile(dest, fs.readFileSync(notice));
  }
  zip.writeZip(out);
  return out;
}

export interface ServeComplibOptions {
  /** Directory containing the library zip(s) to serve. */
  dir: string;
  port?: number;
}

/**
 * Serve library zips over plain HTTP for the dev loop: a consumer channel's
 * ComponentLibrary.uri points at http://<dev-machine>:<port>/<lib>.zip.
 * (HTTP is fine for sideloaded consumers; published channels need HTTPS or a
 * signed library.)
 */
export function serveComponentLibrary(options: ServeComplibOptions): http.Server {
  const dir = path.resolve(options.dir);
  const port = options.port ?? 8061;

  const server = http.createServer((req, res) => {
    const requested = path.normalize(decodeURIComponent((req.url ?? '/').split('?')[0]));
    const filePath = path.join(dir, requested);
    if (!filePath.startsWith(dir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/zip' });
    fs.createReadStream(filePath).pipe(res);
    console.info(`complib serve: ${req.socket.remoteAddress} ← ${requested}`);
  });

  server.listen(port, () => {
    console.info(`Serving component libraries from ${dir} on http://0.0.0.0:${port}/`);
  });
  return server;
}
