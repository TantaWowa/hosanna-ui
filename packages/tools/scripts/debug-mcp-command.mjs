#!/usr/bin/env node
/**
 * Manual probe: send a single RemoteDebug command over the same WebSocket path as hosanna-mcp.
 *
 * Usage:
 *   node scripts/debug-mcp-command.mjs GetSGViewById '{"id":"_sg_530","path":"","isFullObject":true}' example
 *   node scripts/debug-mcp-command.mjs GetCollectionView '{}' example
 *
 * Env:
 *   HOSANNA_EXTENSION_PORT (default 59153)
 *   DEBUG_CMD_TIMEOUT_MS (default 5000)
 *
 * Requires: debug proxy + extension, and a connected app (e.g. web example).
 */

import WebSocket from 'ws';

const EXT_PORT = parseInt(process.env.HOSANNA_EXTENSION_PORT || '59153', 10);
const TIMEOUT_MS = parseInt(process.env.DEBUG_CMD_TIMEOUT_MS || '5000', 10);

const command = process.argv[2];
const messageJson = process.argv[3] || '{}';
const appId = process.argv[4] || 'example';

if (!command) {
  console.error('Usage: node scripts/debug-mcp-command.mjs <RemoteDebugCommand> [messageJson] [appId]');
  process.exit(1);
}

let message;
try {
  message = JSON.parse(messageJson);
} catch (e) {
  console.error('Invalid JSON for message:', messageJson, e.message);
  process.exit(1);
}

async function main() {
  const ws = new WebSocket(`ws://127.0.0.1:${EXT_PORT}`);
  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });

  const requestId = `debug_${Date.now()}`;
  const payload = {
    id: requestId,
    command,
    message,
    appId,
  };

  const started = Date.now();
  const p = new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      ws.removeListener('message', onMsg);
      reject(new Error(`Timeout after ${TIMEOUT_MS}ms waiting for id=${requestId}`));
    }, TIMEOUT_MS);
    function onMsg(data) {
      let response;
      try {
        response = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (response.id === requestId) {
        clearTimeout(t);
        ws.removeListener('message', onMsg);
        resolve(response);
      }
    }
    ws.on('message', onMsg);
  });

  console.error(`→ send ${command} appId=${appId} timeout=${TIMEOUT_MS}ms`);
  ws.send(JSON.stringify(payload));

  try {
    const response = await p;
    const ms = Date.now() - started;
    console.error(`← ok in ${ms}ms`);
    console.log(JSON.stringify(response, null, 2));
  } catch (e) {
    console.error('←', e.message);
    process.exit(1);
  } finally {
    ws.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
