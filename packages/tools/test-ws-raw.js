#!/usr/bin/env node
// Raw dump of all WS messages to see exact response format
const WebSocket = require('ws');

const EXT_PORT = process.env.HOSANNA_EXTENSION_PORT || 59153;
const APP_ID = process.argv[2] || 'example';

const ws = new WebSocket(`ws://localhost:${EXT_PORT}`);

ws.on('open', () => {
  console.log('Connected. Sending GetFocusedView...\n');
  const id = `test_${Date.now()}`;
  const msg = { id, command: 'GetFocusedView', appId: APP_ID };
  console.log('SENT:', JSON.stringify(msg, null, 2));
  console.log('');
  ws.send(JSON.stringify(msg));
});

ws.on('message', (data) => {
  const raw = data.toString();
  console.log('RECV:', raw.substring(0, 2000));
  console.log('---');
});

ws.on('error', (err) => console.error('Error:', err.message));

setTimeout(() => {
  console.log('\nDone (5s window).');
  ws.close();
  process.exit(0);
}, 5000);
