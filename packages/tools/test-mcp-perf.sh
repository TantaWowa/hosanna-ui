#!/bin/bash
# Quick MCP server performance test — times get_state via direct HTTP + WS
# Usage: ./test-mcp-perf.sh [iterations]

ITERATIONS=${1:-5}
HOST="localhost"
MGMT_PORT=59150
EXT_PORT=59153

echo "=== MCP Performance Test ==="
echo "Management: http://$HOST:$MGMT_PORT"
echo "Extension:  ws://$HOST:$EXT_PORT"
echo "Iterations: $ITERATIONS"
echo ""

# Check connectivity first
echo "--- Connectivity check ---"
APP_STATUS=$(curl -s -w "\n%{time_total}" "http://$HOST:$MGMT_PORT/connected-apps" 2>&1)
BODY=$(echo "$APP_STATUS" | head -1)
TIME=$(echo "$APP_STATUS" | tail -1)
echo "connected-apps: ${TIME}s"
echo "Response: $BODY"
echo ""

# Get the app ID
APP_ID="example"

if [ -z "$APP_ID" ]; then
  echo "ERROR: No connected app found"
  exit 1
fi
echo "App ID: $APP_ID"
echo ""

# Time app-status endpoint (the one we cached)
echo "--- app-status latency ---"
for i in $(seq 1 $ITERATIONS); do
  TIME=$(curl -s -o /dev/null -w "%{time_total}" "http://$HOST:$MGMT_PORT/app-status?appId=$APP_ID")
  echo "  app-status #$i: ${TIME}s"
done
echo ""

# Time the full get_state MCP tool call via the MCP protocol (stdio)
# We'll use a node script for this since MCP uses stdio JSON-RPC
echo "--- get_state via MCP stdio ---"
node -e "
const { spawn } = require('child_process');
const iterations = $ITERATIONS;
const serverPath = require('node:path').resolve('dist/support-tools/mcp-server/index.js');

async function runTest() {
  const proc = spawn('node', [serverPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, HOSANNA_MCP_DEBUG: '' },
  });

  let stdout = '';
  let responseCount = 0;
  const times = [];

  proc.stdout.on('data', (chunk) => {
    stdout += chunk.toString();
    // MCP uses Content-Length header framing
    while (true) {
      const headerEnd = stdout.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;
      const header = stdout.substring(0, headerEnd);
      const match = header.match(/Content-Length: (\d+)/);
      if (!match) break;
      const len = parseInt(match[1]);
      const bodyStart = headerEnd + 4;
      if (stdout.length < bodyStart + len) break;
      const body = stdout.substring(bodyStart, bodyStart + len);
      stdout = stdout.substring(bodyStart + len);

      const msg = JSON.parse(body);
      if (msg.id !== undefined && msg.id !== 'init') {
        const elapsed = Date.now() - times[msg.id - 1];
        console.log('  get_state #' + msg.id + ': ' + elapsed + 'ms');
        responseCount++;
        if (responseCount >= iterations) {
          proc.kill();
          process.exit(0);
        } else {
          sendGetState(msg.id + 1);
        }
      } else if (msg.id === 'init') {
        // initialized, start tests
        sendGetState(1);
      }
    }
  });

  proc.stderr.on('data', (d) => { /* suppress */ });

  function send(msg) {
    const json = JSON.stringify(msg);
    const frame = 'Content-Length: ' + Buffer.byteLength(json) + '\r\n\r\n' + json;
    proc.stdin.write(frame);
  }

  function sendGetState(n) {
    times[n - 1] = Date.now();
    send({
      jsonrpc: '2.0',
      id: n,
      method: 'tools/call',
      params: { name: 'get_state', arguments: {} },
    });
  }

  // Initialize MCP
  send({
    jsonrpc: '2.0',
    id: 'init',
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'perf-test', version: '1.0' },
    },
  });

  // Timeout safety
  setTimeout(() => {
    console.log('  TIMEOUT after 30s');
    proc.kill();
    process.exit(1);
  }, 30000);
}

runTest();
" 2>/dev/null

echo ""
echo "Done."
