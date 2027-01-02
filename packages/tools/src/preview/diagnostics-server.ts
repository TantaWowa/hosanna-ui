import type { IncomingMessage, ServerResponse } from 'node:http';
import { runtimeDiagnostic, type ScriptScope } from './diagnostics';

export async function reportError(
  request: IncomingMessage,
  response: ServerResponse,
  map: string | undefined,
  scopes: Map<string, ScriptScope[]>,
  prefix = ''
) {
  const origin = 'http://' + request.headers.host;
  if (
    request.method !== 'POST' ||
    request.headers.origin !== origin ||
    request.headers['content-type'] !== 'application/json'
  ) {
    response.writeHead(403).end();
    return;
  }
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 32 * 1024) {
        response.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }
    const { message, stack } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof message !== 'string' || typeof stack !== 'string') {
      response.writeHead(400).end();
      return;
    }
    const text = await runtimeDiagnostic(message, stack, origin + prefix + '/app.js', map, scopes);
    console.error(text);
    response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end(text);
  } catch {
    response.writeHead(400).end();
  }
}
