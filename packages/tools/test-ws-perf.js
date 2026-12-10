#!/usr/bin/env node
// Direct WebSocket test — bypasses MCP stdio to isolate WS latency
const WebSocket = require('ws');

const EXT_PORT = process.env.HOSANNA_EXTENSION_PORT || 59153;
const APP_ID = process.argv[2] || 'example';
const ITERATIONS = parseInt(process.argv[3] || '5');

console.log(`=== Direct WebSocket Test ===`);
console.log(`Extension: ws://localhost:${EXT_PORT}`);
console.log(`App ID: ${APP_ID}`);
console.log(`Iterations: ${ITERATIONS}`);
console.log('');

const ws = new WebSocket(`ws://localhost:${EXT_PORT}`);
let counter = 0;
let startTime;

ws.on('open', () => {
  console.log('WebSocket connected');
  console.log('');
  sendCommand();
});

ws.on('message', (data) => {
  const elapsed = Date.now() - startTime;
  const msg = JSON.parse(data.toString());
  const command = msg.command || '?';
  const id = msg.id || '?';
  console.log(`  Response (id=${id}, command=${command}): ${elapsed}ms`);

  // Only count responses that match our request ID pattern
  if (id.startsWith('test_')) {
    counter++;
    if (counter >= ITERATIONS) {
      console.log('\nDone.');
      ws.close();
      process.exit(0);
    } else {
      sendCommand();
    }
  }
});

ws.on('error', (err) => {
  console.error('WebSocket error:', err.message);
  process.exit(1);
});

function sendCommand() {
  const id = `test_${counter}_${Date.now()}`;
  const msg = {
    id,
    command: 'GetFocusedView',
    appId: APP_ID,
  };
  console.log(`  Sending: id=${id}, command=GetFocusedView, appId=${APP_ID}`);
  startTime = Date.now();
  ws.send(JSON.stringify(msg));
}

setTimeout(() => {
  console.log('TIMEOUT — no response after 15s');
  process.exit(1);
}, 15000);
