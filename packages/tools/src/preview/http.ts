import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ScriptScope } from './diagnostics';
import { handlePreviewSessionHttp, type PreviewSession } from './session';

export interface PreviewResponse {
  routes: Map<string, [string, string | Uint8Array]>;
  previewId?: string;
  scopes?: Map<string, ScriptScope[]>;
  channel?: { sha256: string };
  session?: PreviewSession;
}

// The Vite host mounts a snapshot below a build-specific prefix. Resolve
// diagnostics against that exact script, just as the standalone server does.
export function respondToPreview(
  req: IncomingMessage,
  res: ServerResponse,
  preview: PreviewResponse,
  prefix = ''
) {
  const url = req.url?.slice(prefix.length) ?? '';
  if (preview.session && (url === '/__hst' || url.startsWith('/__hst/'))) {
    return handlePreviewSessionHttp(req, res, preview.session, preview.previewId, url);
  }
  if (url === '/diagnostics' && preview.previewId && req.headers['x-preview'] === preview.previewId) {
    const map = preview.routes.get('/app.js.map')?.[1];
    return import('./diagnostics-server.js').then(({ reportError }) =>
      reportError(req, res, typeof map === 'string' ? map : undefined, preview.scopes ?? new Map(), prefix)
    );
  }
  const route = preview.routes.get(url.split('?')[0]);
  if (!route) {
    res.writeHead(404).end();
    return;
  }
  if (preview.channel) res.setHeader('X-HST-Channel-SHA256', preview.channel.sha256);
  res.writeHead(200, {
    'Content-Type': route[0],
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' blob: data:; media-src blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  });
  res.end(route[1]);
}
