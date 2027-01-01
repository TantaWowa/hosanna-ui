import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { resolvePreviewInput } from './input';
import { listenPreview, previewFiles } from './server';

interface DebugRequest {
  workspace: string;
  input: string;
  launch: Record<string, string>;
  previous?: string;
  port?: number;
}

// One editor request owns one immutable snapshot. A matching live snapshot
// needs no second listener. Never discover/reuse a server by probing a port.
export async function startDebugPreview(request: DebugRequest) {
  const { workspace, input, launch, previous, port = 0 } = request;
  const path = relative(workspace, input);
  if (
    !isAbsolute(input) ||
    isAbsolute(path) ||
    path === '..' ||
    path.startsWith('..' + sep) ||
    realpathSync(input) !== join(realpathSync(workspace), path)
  )
    throw Error('Choose a file or folder inside the trusted workspace without symbolic links.');
  if (resolvePreviewInput(input).kind === 'JavaScript')
    throw Error('Choose a BrightScript file, ZIP or staged Roku channel for debugging.');

  const preview = await previewFiles(input, undefined, true);
  const query = new URLSearchParams(launch).toString();
  const hash = createHash('sha256').update(JSON.stringify([workspace, input, query, port]));
  for (const [route, [type, bytes]] of preview.routes) {
    // The per-server diagnostics nonce is deliberately different on every build.
    const body = route === '/' ? String(bytes).replace(preview.previewId, '') : bytes;
    hash.update(JSON.stringify([route, type, body.length])).update(body);
  }
  const identity = hash.digest('hex');
  if (identity === previous) return { identity };

  const server = await listenPreview(preview, port);
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw Error('Expected a local debug server.');
  }
  const url = 'http://127.0.0.1:' + address.port + '/' + (query ? '?' + query : '');
  return { identity, url, files: preview.workspaceFiles, server };
}

// IPC ties the server lifetime to the editor, even if its extension host
// crashes or goes away in the middle of a build. Never parse console output.
if (require.main === module && process.send) {
  process.once('disconnect', () => process.exit());
  process.once('message', async (request: DebugRequest) => {
    try {
      const { identity, url, files } = await startDebugPreview(request);
      process.send({ identity, url, files });
    } catch (error) {
      process.send({ error: error instanceof Error ? error.message : String(error) });
    }
  });
}
