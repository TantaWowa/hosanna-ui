# Hosanna Debugger MCP — Cloud Agent & Remote Agent Setup

This guide explains how to configure the **hosanna-debugger** MCP server so that Cursor Cloud Agents (background/remote agents) and local Cursor IDE agents can interact with a running Hosanna UI app in real-time.

## What is the Hosanna Debugger MCP?

The hosanna-debugger MCP server (`hosanna-mcp`) is provided by the `@tantawowa/hosanna-tools` npm package. It exposes 60+ tools that let AI agents inspect the view hierarchy, send key events, navigate the UI, diff state, trace handlers, take screenshots, and much more — all without manual intervention.

```
┌────────────────────┐     ┌────────────────┐     ┌────────────────┐     ┌─────────────┐
│  AI Agent          │────►│  MCP Server    │────►│  Debug Proxy   │────►│  Your App   │
│  (Cursor/Claude)   │stdio│  (hosanna-mcp) │http │  (port 59150)  │ ws  │  (Roku/Web) │
└────────────────────┘     └────────────────┘     └────────────────┘     └─────────────┘
```

### Key components

| Component | Provided by | Purpose |
|-----------|-------------|---------|
| `hosanna-mcp` | `@tantawowa/hosanna-tools` (devDependency) | MCP server binary, communicates via stdio with the editor/agent |
| `hst run:debugger` | `@tantawowa/hosanna-tools` | WebSocket proxy that routes commands between MCP server and app |
| `npm run dev` | hosanna-ui | Starts the web app with remote debugging support |
| `debug-flags.dev.json` | Developer-created (gitignored) | Enables remote debug and MCP features in the app |

---

## Option A: Cursor Cloud Agents (Background Agents)

Cursor Cloud Agents run in isolated VMs. They support MCP servers via **stdio** (command runs inside the VM) or **HTTP** (proxied from backend). For hosanna-debugger, use **stdio** since the debug proxy and app both run inside the same VM.

### Step 1: Configure MCP in the Cursor Dashboard

MCP servers for Cloud Agents are configured in the **Cursor Dashboard**, not in `.cursor/mcp.json` (which is gitignored and not available to Cloud Agents).

1. Go to [cursor.com/agents](https://cursor.com/agents)
2. Open the **Tools & MCP** section
3. Click **Add New MCP server** and fill in:

| Field | Value |
|-------|-------|
| **Name** | `hosanna tools mcp` (or any descriptive name) |
| **Type** | Command |
| **Command** | `npx hst run:mcp` |
| **Arguments** | *(leave empty)* |
| **Secrets** | Key: `HOSANNA_PROJECT_PATH` — Value: `.` |

The **Secrets** field is where environment variables go. `HOSANNA_PROJECT_PATH=.` tells the MCP server to look for `debug-flags.dev.json` in the current project directory.

On a **Team plan**, configure this under **Settings > Integrations** so all team members' Cloud Agents get the same MCP server.

### Step 2: Agent startup sequence

When a Cloud Agent starts with the MCP configured, it needs to bootstrap the debug infrastructure before MCP tools will work. The agent should run these steps at the start of a debugging session:

```bash
# 1. Install dependencies (if not already done by environment setup)
npm install

# 2. Create debug-flags.dev.json to enable remote debugging + MCP
cat > assets/meta/debug-flags.dev.json << 'EOF'
{
  "remoteDebug": {
    "isEnabled": true,
    "isStartServerByDefault": true,
    "host": "localhost",
    "webAppServerPort": 59151,
    "deviceAppServerPort": 59152
  },
  "mcp": {
    "isEnabled": true
  }
}
EOF

# 3. Start the debug proxy (background)
npx hst run:debugger &

# 4. Start the web app (background)
npm run dev &

# 5. Wait for app to be ready (~5-10 seconds)
sleep 10
```

Once the app is running and connected to the debug proxy, the MCP tools become functional. The agent can verify with:
```
health()  →  Should show connected apps
```

### Step 3: Environment setup (recommended)

To avoid repeating the bootstrap on every Cloud Agent run, configure your Cloud Agent environment at [cursor.com/onboard](https://cursor.com/onboard) with a startup script that:

1. Runs `npm install`
2. Creates `assets/meta/debug-flags.dev.json` with remote debug + MCP enabled
3. Starts `npx hst run:debugger` in the background
4. Starts `npm run dev` in the background

This way, the MCP server can immediately connect when the Cloud Agent launches.

### Limitations for Cloud Agents

- **No Roku device access**: Cloud Agent VMs cannot reach physical Roku devices on your local network. Roku-specific MCP tools (`take_screenshot`, `connect_roku_logs`, `configure_roku_device`) will not work. Use the web simulator for Cloud Agent debugging.
- **Web-only**: The Cloud Agent connects to the web app running on `localhost:5170` inside its VM. Device debugging requires a local Cursor IDE session.
- **MCP starts with the agent**: The MCP server process is started by Cursor when the agent VM boots. If the debug proxy isn't running yet, MCP tools will return connection errors until the proxy starts.

---

## Option B: Local Cursor IDE (Interactive Sessions)

For developers using Cursor locally (not Cloud Agents), the MCP server runs as a local process managed by Cursor.

### Step 1: Create `.cursor/mcp.json`

This file is gitignored. Each developer creates it locally:

```json
{
  "mcpServers": {
    "hosanna-debugger": {
      "command": "hosanna-mcp",
      "args": [],
      "env": {
        "HOSANNA_PROJECT_PATH": "."
      }
    }
  }
}
```

**Alternative** using `npx` (no global install needed):
```json
{
  "mcpServers": {
    "hosanna-debugger": {
      "command": "npx",
      "args": ["hst", "run:mcp"],
      "env": {
        "HOSANNA_PROJECT_PATH": "."
      }
    }
  }
}
```

### Step 2: Create `assets/meta/debug-flags.dev.json`

This file is also gitignored. Create it with remote debug and MCP enabled:

```json
{
  "remoteDebug": {
    "isEnabled": true,
    "isStartServerByDefault": true,
    "host": "localhost",
    "webAppServerPort": 59151,
    "deviceAppServerPort": 59152
  },
  "mcp": {
    "isEnabled": true
  }
}
```

### Step 3: Start the debug proxy and app

```bash
# Terminal 1: Start the debug proxy
npx hst run:debugger

# Terminal 2: Start the web app (or it starts automatically with npm run dev if isStartServerByDefault is true)
npm run dev
```

If `remoteDebug.isStartServerByDefault` is `true`, `npm run dev` starts the debug proxy automatically — no separate terminal needed.

### Step 4: Restart Cursor

Cursor reads `.cursor/mcp.json` at startup. After adding or changing the MCP config, restart Cursor (or reload the window) to pick up the new server. The MCP tools will appear in the agent's tool list.

### Step 5: Verify

In a Cursor chat, ask the agent to run `health()`. It should report the debug proxy is running and your app is connected.

---

## Option C: Claude Code

For Claude Code users, the configuration goes in `.claude/mcp.json`:

```json
{
  "mcpServers": {
    "hosanna-debugger": {
      "command": "hosanna-mcp",
      "args": [],
      "env": {
        "HOSANNA_PROJECT_PATH": "."
      }
    }
  }
}
```

Or use the helper script to install it automatically:
```bash
node scripts/update-claude-skills.js
```

This reads `.cursor/mcp.json` and registers the MCP servers with Claude Code. It also copies skills from `.cursor/skills/` to `.claude/skills/`.

---

## MCP Server CLI Reference

### `hst run:mcp`

Starts the MCP server for AI agent debugging.

```
Options:
  --managementPort  Management server port             [default: 59150]
  --managementHost  Management server host             [default: "localhost"]
  --extensionPort   Debugger extension WebSocket port  [default: 59153]
```

### `hst stop:mcp`

Stops the MCP server (reads PID from lock file).

### `hst run:debugger`

Starts the WebSocket debug proxy (required for MCP to function).

```
Options:
  --webAppPort         Port for web app client          [default: 59151]
  --deviceAppPort      Port for device app client       [default: 59152]
  --extensionPort      Port for extension client        [default: 59153]
  --defaultClientType  Default target: "web" or "device" [default: "web"]
  --appName            Display name for the debugger instance
```

### Environment variables

| Variable | Purpose | Default |
|----------|---------|---------|
| `HOSANNA_PROJECT_PATH` | Project root for debug-flags lookup | `.` |
| `HOSANNA_MCP_ENABLED` | Override `mcp.isEnabled` in debug-flags | *(unset — uses debug-flags)* |

### Priority for MCP enabled/disabled

1. `HOSANNA_MCP_ENABLED` env var (highest priority) — `"true"` or `"false"`
2. `mcp.isEnabled` in `assets/meta/debug-flags.dev.json`
3. Default: enabled (if no flag found)

---

## Available MCP Tools (Summary)

The MCP server provides 60+ tools. The most commonly used for Cloud Agent workflows:

### High-Level Tools (Start Here)

| Tool | What it does |
|------|-------------|
| `health` | Verify proxy running and apps connected |
| `get_state` | Focus + navigation context + CollectionView indices |
| `drive` | Send keys with before/after state capture |
| `go_to` | Navigate to a target by label/id |
| `diff_state` | Compare state before/after keys — shows what changed |
| `check` | Run assertions (focus, visible, screen, property) |
| `logs` | Get/search/clear/analyze console logs |

### Inspection

| Tool | What it does |
|------|-------------|
| `get_view_hierarchy` | Full Hosanna view tree |
| `get_focused_view` | Currently focused view details |
| `get_collection_view` | CollectionView rows, indices, cells |
| `get_view_details` | Specific view by `_hid` |
| `find_views` | Search views by query string |
| `get_focus_graph` | Focus navigation graph |

### Navigation

| Tool | What it does |
|------|-------------|
| `send_key` | Single remote control key |
| `send_key_sequence` | Multiple keys with delay |
| `navigate_to_view` | Jump focus to a specific view |

### Performance & Debugging

| Tool | What it does |
|------|-------------|
| `render_frequency` | Detect render hotspots and @sgField triggers |
| `trace_handlers` | Trace event handler execution |
| `app_health_check` | Comprehensive health check |

For the full tool reference with parameters and examples, see:
- `node_modules/@tantawowa/hosanna-tools/dist/support-tools/mcp-server/README.md`
- `docs/remote-debugger.md` (in this repo)
- `.cursor/rules/hosanna-debugger-mcp.mdc` (agent discipline rules)

---

## Typical Cloud Agent Debugging Session

```text
1. health()                                    → Verify connectivity
2. get_state()                                 → See current focus & screen
3. go_to({ target: "Movies", select: true })   → Navigate to tab
4. get_collection_view()                       → See rows and indices
5. drive({ keys: ["Down","Down","Select"] })   → Navigate + capture state
6. check({ type: "focus", expected: "detailsScreen" })  → Verify
7. diff_state({ keys: ["Back"], timeline: true })       → Watch state changes
```

---

## Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| MCP tools not visible in Cloud Agent | MCP not configured in Dashboard | Add at [cursor.com/agents](https://cursor.com/agents) |
| `health()` returns connection error | Debug proxy not running | Run `npx hst run:debugger` first |
| `health()` shows no connected apps | App not running or remote debug disabled | Start `npm run dev` and ensure `debug-flags.dev.json` has `remoteDebug.isEnabled: true` |
| MCP tools not visible in local Cursor | `.cursor/mcp.json` missing or Cursor not restarted | Create the file and restart Cursor |
| `hosanna-mcp` command not found | `@tantawowa/hosanna-tools` not installed | Run `npm install` or use `npx hst run:mcp` |
| Tools return null data | hosanna-tools build mismatch | Rebuild: `cd hosanna-tools && npm run build` (dev checkout only) |

### Quick diagnostic commands

```bash
# Check if debug proxy is running
curl http://localhost:59150/connected-apps

# Check if MCP binary is available
npx hosanna-mcp --help

# Test app connectivity via HTTP
curl "http://localhost:59150/app-status?appId=app"
```

---

## Further Reading

| Topic | Location |
|-------|----------|
| Full remote debug protocol | `docs/remote-debugger.md` |
| MCP agent discipline rules | `.cursor/rules/hosanna-debugger-mcp.mdc` |
| Debugging skill for agents | `.claude/skills/hosanna-debugger/SKILL.md` |
| Practical debugging flows | `docs/hosanna-debugging-guide.md` |
| Full MCP tool reference | `node_modules/@tantawowa/hosanna-tools/dist/support-tools/mcp-server/README.md` |
| hosanna-tools CLI | `npx hst --help` |
