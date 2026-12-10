import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'http';

const WEB_FILE_SYSTEM_PREFIX = '/__hosanna-files/';

type StoredWebFile = {
  body: Buffer;
  contentType: string;
};

type ConnectServer = {
  middlewares: {
    use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
  };
};

const files = new Map<string, StoredWebFile>();

export function toWebFileSystemHttpPath(path: string): string | undefined {
  const normalizedPath = normalizeWebFileSystemPath(path);
  if (!normalizedPath) return undefined;
  const volumeIndex = normalizedPath.indexOf(':/');
  const volume = normalizedPath.substring(0, volumeIndex);
  const filePath = normalizedPath.substring(volumeIndex + 2).split('/').map(encodeURIComponent).join('/');
  return WEB_FILE_SYSTEM_PREFIX + volume + '/' + filePath;
}

export function attachWebFileSystemMiddleware(server: ConnectServer): void {
  server.middlewares.use((req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(WEB_FILE_SYSTEM_PREFIX)) {
      next();
      return;
    }

    setCorsHeaders(res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const path = pathFromHttpPath(url.pathname);
    if (!path) {
      res.statusCode = 400;
      res.end('Invalid Hosanna filesystem path');
      return;
    }

    if (req.method === 'PUT') {
      readRequestBody(req).then((body) => {
        files.set(path, {
          body,
          contentType: getContentType(path, url.searchParams.get('contentType') ?? undefined),
        });
        res.statusCode = 204;
        res.end();
      }).catch(() => {
        res.statusCode = 500;
        res.end('Failed to read request body');
      });
      return;
    }

    if (req.method === 'DELETE') {
      deletePath(path);
      res.statusCode = 204;
      res.end();
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      const file = files.get(path);
      if (!file) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Cache-Control', 'no-store');
      res.statusCode = 200;
      res.end(req.method === 'HEAD' ? undefined : file.body);
      return;
    }

    next();
  });
}

export function webFileSystemServerPlugin(): Plugin {
  return {
    name: 'hosanna-web-file-system-server',
    apply: 'serve',
    configureServer(server) {
      attachWebFileSystemMiddleware(server);
    },
  };
}

function normalizeWebFileSystemPath(path: string): string | undefined {
  if (path.startsWith('/tmp/')) return 'tmp:/' + path.substring('/tmp/'.length);
  if (path.startsWith('/cachefs/')) return 'cachefs:/' + path.substring('/cachefs/'.length);
  if (path.startsWith('/common/')) return 'common:/' + path.substring('/common/'.length);
  if (path.startsWith('tmp:/') || path.startsWith('cachefs:/') || path.startsWith('common:/')) return path;
  return undefined;
}

function pathFromHttpPath(pathname: string): string | undefined {
  const rest = pathname.substring(WEB_FILE_SYSTEM_PREFIX.length);
  const slashIndex = rest.indexOf('/');
  if (slashIndex <= 0) return undefined;
  const volume = rest.substring(0, slashIndex);
  const hasExplicitVolume = volume === 'tmp' || volume === 'cachefs' || volume === 'common';
  const filePath = (hasExplicitVolume ? rest.substring(slashIndex + 1) : rest)
    .split('/')
    .map(decodeURIComponent)
    .join('/');
  if (!filePath || filePath.includes('\0') || filePath.split('/').includes('..')) return undefined;
  return (hasExplicitVolume ? volume : 'tmp') + ':/' + filePath;
}

function readRequestBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function deletePath(path: string): void {
  files.delete(path);
  const directoryPrefix = path.endsWith('/') ? path : path + '/';
  for (const filePath of [...files.keys()]) {
    if (filePath.startsWith(directoryPrefix)) {
      files.delete(filePath);
    }
  }
}

function getContentType(path: string, contentType?: string): string {
  if (path.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl';
  if (contentType) return contentType;
  return 'application/octet-stream';
}

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}
