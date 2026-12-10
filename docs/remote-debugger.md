# Remote Debugger

## Overview

The Hosanna UI Remote Debugger provides real-time inspection and manipulation capabilities for Hosanna UI applications running on Roku devices or in the Roku browser emulator. It enables developers to:

- Inspect the view hierarchy (Hosanna Views and SceneGraph nodes)
- Modify view properties and state in real-time
- Highlight and select UI elements
- Simulate user interactions (key presses, touch events)
- Debug IoC container contents
- Monitor and manipulate device registry data
- Control text-to-speech functionality
- Debug CollectionView components

## Architecture

The remote debugging system consists of three main components:

1. **RemoteDebugClient** - Handles WebSocket communication and command processing
2. **Proxy Server** - Routes messages between browser extension and device/web app
3. **Browser Extension** - Provides the debugging UI and user interface

### Architecture Diagrams

#### Sequence Diagram
![Remote Debugger Sequence Diagram](Remote%20Debugger%20Sequence%20Diagram.png)

*Figure 1: Complete command processing flow from browser extension to device response*

#### Class Diagram
![Remote Debugger Class Diagram](Remote%20Debugger%20Class%20Diagram.png)

*Figure 2: Component relationships and data flow architecture*

### Connection Flow

```typescript
// Initiated from BaseApp.connectRemoteDebugClient()
connectRemoteDebugClient() {
  // 1. Load debug configuration from debug-flags.dev.json
  const remoteDebugConfig = this.loadDebugFlags();

  // 2. Create and configure MCPRemoteDebugClient (extends RemoteDebugClient; MCP proxy correlation + GetDebugContext)
  this.remoteDebugClient = new MCPRemoteDebugClient();
  this.remoteDebugClient.configure(this);

  // 3. Establish WebSocket connection
  const port = platform === 'web'
    ? remoteDebugConfig.webAppServerPort  // 59151
    : remoteDebugConfig.deviceAppServerPort; // 59152

  this.remoteDebugClient.connect(remoteDebugConfig.host, port);
}
```

## Command Processing System

### Command Structure

All remote debug commands follow the `IRemoteDebugCommand` interface:

```typescript
interface IRemoteDebugCommand {
  id?: string;              // Optional unique identifier
  command: RemoteDebugCommand; // Command type enum
  message?: string;         // JSON payload (when needed)
}
```

### Command Categories

The system supports 12 major command categories:

#### 1. Hosanna Panel (`GetHsViews`, `GetHsViewByHid`, `SetHSFields`)
- **GetHsViews**: Returns complete view hierarchy with error information
- **GetHsViewByHid**: Retrieves specific view data by _hid and path
- **SetHSFields**: Modifies view properties in real-time

#### 2. SceneGraph Panel (`GetSGViews`, `GetSGViewById`, `SetSGFields`)
- **GetSGViews**: Serializes SceneGraph node hierarchy
- **GetSGViewById**: Gets specific SG node data
- **SetSGFields**: Updates SceneGraph node properties

#### 3. CollectionView Panel (`GetCollectionView`, `GetCollectionViewRowDetails`, etc.)
- **GetCollectionView**: Returns all CollectionView instances, each with `rows[]` (see below)
- **GetCollectionViewRowDetails**: Gets specific row data
- **SetCollectionViewFields**: Modifies CollectionView properties
- **RefreshCollectionView**: Forces CollectionView re-rendering

**Row metadata (`GetCollectionView`):** Each serialized row includes:
- **`label`**: Human-readable when the data-source row defines `content.data.label` (e.g. `"Documentaries (11)"`); otherwise falls back to `ConstructorName (index)`.
- **`rowLabel`** (optional): The section title from `content.data.label` (e.g. `Documentaries`) — use this to find a **specific row** without scanning the full Hosanna tree.
- **`dataSourceRowId`** (optional): Stable id from `content.id` (e.g. `row-42`) when present.

**Agents and `GetHsViews`:** Prefer **`GetFocusedView`** + **`GetCollectionView`** for navigation tests. Use **`GetHsViews`** when you need unknown `_hid` values or non-CV structure — it is large; avoid calling it on every step.

**Screenshots:** The WebSocket protocol does not stream pixels. For **Roku**, use MCP **`take_screenshot`** (ECP; dev password). For **web**, use the MCP/browser **`take_web_screenshot`** tool if available, or capture manually. Screenshots help when layout is ambiguous; **`rowLabel`** reduces the need to guess row indices from generic constructor names.

**Per–CollectionView metadata:** Each entry in the `GetCollectionView` array may also include **`totalRowCount`**, **`serializedRowCount`**, and **`rowsTruncatedInPayload`** (whether more rows exist than serialized). **Cells** may include **`cellTitle`** and **`cellContentId`** when the data-source item exposes `title` / `contentId` / `id`.

**`GetDebugContext`:** Returns combined navigation + route hints (tab stack, NavController depth, optional top-bar labels). The **browser extension** must allow this command string if the UI sends it. The **hosanna-debugger MCP** exposes **`get_debug_context`** when built from a **hosanna-tools** version that includes `RemoteDebugCommand.GetDebugContext` — rebuild **`@tantawowa/hosanna-tools`** after framework changes.

**Agent navigation (any flow):** **`GetCollectionView`** returns **every** mounted **`CollectionView`**; each entry has its own indices and rows. Use **`GetFocusedView`** / **`get_state`** to see which **`_hid`** has focus, then pick the matching CV before sending **`Down`** / **`Right`**. **`GetDebugContext`** (when available) adds tab/stack hints. Optional future protocol fields (e.g. **`focusedCollectionViewHid`**) would be additive; until then, correlate focus and CV entries explicitly.

#### 3b. Debug context (`GetDebugContext`)

- **GetDebugContext** (no payload): Returns **`{ data: { navigation, route }, errorsData }`**. Additive only; does not change app behavior.
  - **`navigation`**: Best-effort **`selectedTabId`**, **`activeTabNavStackDepth`**, **`activeTabNavCurrentScreenId`**, **`rootNavStackDepth`**, **`dialogOpen`**, **`dialogNavStackDepth`** when TabController / NavController / dialog stack are present.
  - **`route`**: Best-effort **`topBarAppTitle`**, **`topBarCategoryLabel`**, **`topBarSeparatorLabel`**, **`topBarTimeLabel`** when views with ids `topBar` / `appTitleLabel` / `categoryLabel` / etc. exist (e.g. Hosanna Channel sample).

The browser extension must allow the new command string `GetDebugContext` (same as other commands).

#### 4. IoC Panel (`GetIOC`, `GetIoCDetails`, `SetIoCFields`)
- **GetIOC**: Lists all services in IoC container
- **GetIoCDetails**: Gets detailed service information
- **SetIoCFields**: Modifies service properties

#### 5. Registry Panel (`GetRegistry`, `UpdateRegistry`, etc.)
- **GetRegistry**: Returns device registry contents
- **UpdateRegistry**: Modifies registry values
- **ClearRegistry**: Removes all registry data

#### 6. Highlighting Panel (`SelectItem`, `HighlightElementById`, etc.)
- **SelectItem**: Selects and highlights elements
- **HighlightElementById**: Shows element boundaries
- **StartHighlighting/StopHighlighting**: Controls highlighting mode

#### 7. Event Panel (`SendEvent`)
- **SendEvent**: Dispatches system events to the application

#### 8. Text-to-Speech Panel (`GetTextToSpeech`, `ToggleTextToSpeech`)
- **GetTextToSpeech**: Returns TTS status and configuration
- **ToggleTextToSpeech**: Enables/disables TTS functionality

#### 9. Fragment Panel (`GetFragment`)
- **GetFragment**: Returns view fragment hierarchy and data

#### 10. Focus Management (`SetFocusedView`, `SetHibernate`, `SetWakeUp`)
- **SetFocusedView**: Changes focus to specific view
- **SetHibernate**: Puts view in hibernate state
- **SetWakeUp**: Wakes view from hibernate state

#### 11. Input Simulation (`SimulateKeyEvent`, `SendKeyEvent`, `SendTouchSequence`)
- **SimulateKeyEvent**: Simulates key presses by ID or coordinates
- **SendKeyEvent**: Injects key events into FocusManager (Roku ECP-style). Payload: `{ key: string, pressed: boolean }`. Used by management server keypress HTTP endpoints.
- **SendTouchSequence**: Replays one timed pointer gesture in canonical scene coordinates. The payload is `{ coordinateSpace?: "scene", pointerId?: number, pointerType?: string, events: [{ phase: "start" | "move" | "end" | "cancel", x, y, atMs }] }`. The complete sequence is scheduled inside the app so debugger transport latency cannot distort swipe speed or long-press timing. Web uses the registered `touch` adapter. TV runtimes do not advertise touch support.

### Command Processing Flow

1. **Receive Command**: WebSocket message arrives at `onWsMessage()`
2. **Parse Command**: JSON message converted to `IRemoteDebugCommand`
3. **Route to Handler**: Command dispatched to `processRemoteDebugCommand()`
4. **Execute Command**: Specific command handler processes the request
5. **Send Response**: Results sent back via `sendDebugResponse()`

```typescript
// Example: GetHsViews command processing
case RemoteDebugCommand.GetHsViews: {
  try {
    const data = getHSTreeData(this.app.rootView!);
    const errorsData = getErrorsList();
    this.sendDebugResponse(RemoteDebugCommand.GetHsViews, { data, errorsData });
  } catch (error) {
    this.sendDebugResponse(RemoteDebugCommand.SetError, { error: JSON.stringify(error) });
  }
  break;
}
```

## WebSocket Communication

### Connection Management

The `RemoteDebugClient` manages WebSocket connections with automatic reconnection:

```typescript
connect(ip: string, port: number) {
  this.wsClient = CreateObject<IWebSocketClient>('roSGNode', 'WebSocketClient');
  this.wsClient.observeFieldScoped('on_open', this.onWsOpen.bind(this));
  this.wsClient.observeFieldScoped('on_close', this.onWsClose.bind(this));
  this.wsClient.observeFieldScoped('on_message', this.onWsMessage.bind(this));
  this.wsClient.observeFieldScoped('on_error', this.onWsError.bind(this));

  this.debugUrl = `ws://${ip}:${port}`;
  this.wsClient.open = this.debugUrl;
}
```

### Message Handling

- **Incoming**: Commands from browser extension
- **Outgoing**: Debug data and command responses
- **Status**: Connection state and error reporting

### Reconnection Logic

```typescript
private onWsClose(event: IROSGNodeEvent<string>) {
  this.isConnected = false;
  if (this.reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
    this.reconnectAttempts++;
    this.wsClient.open = this.debugUrl; // Auto-reconnect
  }
}
```

## Data Serialization

### Safe Data Copying

All debug data uses `deepCopySafe()` to prevent circular references and limit recursion depth:

```typescript
function deepCopySafe(value: unknown, depth: number, maxDepth: number): unknown {
  if (depth > maxDepth) return undefined;
  // Handles arrays, objects, primitives, excludes functions
}
```

### Native Roku and browser emulation

Serialization accounts for each execution environment:

- **Browser emulator**: Full error stack traces preserved
- **Native Roku**: Limited recursion depth for performance

## Highlighting System

### Highlighter Types

Three visual highlighters for different purposes:

```typescript
const stickyHighlighter = new NativeDebugHighlighter({
  backgroundColor: '#ffff00', // Yellow - persistent selection
  opacity: 0.5,
});

const movableHighlighter = new NativeDebugHighlighter({
  backgroundColor: '#00ffff', // Cyan - hover/highlight
  opacity: 0.4,
});

const cursorHighlighter = new NativeDebugHighlighter({
  backgroundColor: '#ff00ff', // Magenta - cursor position
  opacity: 1,
});
```

### Element Detection

`findElementAtCoordinates()` traverses view hierarchy to locate elements at specific screen coordinates:

```typescript
export function findElementAtCoordinates(
  x: number, y: number,
  view: BaseView<ViewState>
): BaseView<ViewState> | undefined {
  // Check bounds and recursively search children
}
```

## Platform-Specific Considerations

### Web Platform
- Uses `localhost` for development
- Full error stack traces with VS Code links
- Direct DOM manipulation capabilities

### Roku Platform
- Requires actual IP address (not localhost)
- Limited memory and processing constraints
- Uses native Roku SceneGraph nodes


## Troubleshooting

### Common Issues

#### Connection Problems
- **Issue**: Cannot connect to proxy server
- **Solution**: Verify IP address in `debug-flags.dev.json`
- **Check**: Ensure firewall allows WebSocket ports (59151-59153)

#### Commands Not Working
- **Issue**: Debug commands return errors
- **Solution**: Check console logs for serialization errors
- **Check**: Ensure view hierarchy is properly initialized

#### Highlighting Not Visible
- **Issue**: Element highlighting doesn't appear
- **Solution**: Verify SceneGraph node bounds calculation
- **Check**: Ensure view has proper dimensions and positioning

#### Memory Issues on Roku
- **Issue**: App crashes during deep inspection
- **Solution**: Reduce `deepCopySafe` recursion depth
- **Check**: Monitor Roku device memory usage

### Debug Logs

Enable verbose logging by setting log levels in configuration:

```json
{
  "remoteDebug": {
    "logLevel": "DEBUG"
  }
}
```

For app-runtime instrumentation, prefer the existing console path. Add focused `console.info`, `console.warn`, or `console.error` calls with a stable prefix and a small JSON-safe payload. Do not add one-off `remote.log` helpers, HTTP logging endpoints, or parallel logging mechanisms just to debug a device issue. When the configured log level allows the console call and `remoteDebug.enableRemoteLogging` is enabled, the RemoteLogger forwards entries to the debug proxy, where MCP can retrieve them from the app log bucket.


### Performance Optimization

- **Batching**: Group related commands to reduce network overhead
- **Caching**: Cache frequently accessed view data
- **Filtering**: Only serialize visible/active components when possible

## Diagram Files

- **Sequence Diagram Source**: `docs/remote-debugger-sequence.puml`
- **Sequence Diagram Image**: `docs/Remote Debugger Sequence Diagram.png`
- **Class Diagram Source**: `docs/remote-debugger-class.puml`
- **Class Diagram Image**: `docs/Remote Debugger Class Diagram.png`

---




## Run the proxy server

  - If `remoteDebug.isStartServerByDefault` is true (read more below about [configuration](#configuration)) then proxy server runs automatically when you run the WEB app in development mode (`npm run dev`)

  - Run separately proxy server manually when needed:

```bash
npm run device-debug-proxy
```

## Configuration

Remote debug settings are configured in the `assets/meta/debug-flags.dev.json` file:

```json
{
  "remoteDebug": {
    "isEnabled": true, // set to true to enable remote debugging
    "isStartServerByDefault": true, // set to true to start the proxy server automatically when you run the WEB app in development mode (`npm run dev`)
    "host": "<YOUR_IP_ADDRESS>", // your machine ip address where server is running (localhost is default and enough for web). Check the proxy server console for the correct IP address.
    "webAppServerPort": 59151,
    "deviceAppServerPort": 59152
  }
}
```

## Important for debugging on Roku device

- !!! `YOUR_IP_ADDRESS= your actual local ip address` !!! (Read below for configuration)

### Always Log Platform In Instrumentation

When adding debug instrumentation, **ALWAYS include the platform** in your log payload (e.g. `platform: AppUtils.getPlatform()`). This lets you distinguish web vs device logs when both connect to the same proxy, and is essential for device-only bugs (e.g. layout issues that appear on Roku but not web).

```typescript
import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';

console.info('[DebugArea]', 'eventName', {
  platform: AppUtils.getPlatform(),  // 'web' | 'roku'
  location: 'File.ts:42',
  data: { ... },
});
```

### Getting stack traces on Roku

On Roku, `String(e)` often yields `"[object Object]"` instead of the real error. To get a usable stack trace:

1. **Use `console.error(e)`** – Roku outputs this to the device debug console (telnet/developer tools). The BrightScript runtime will serialize the error and include the stack trace in the output.

2. **Or send via fetch** – Include `errorMessage` and `errorStack` in your log payload:
   ```typescript
   const err = e as Error;
   const errMessage = err?.message !== undefined ? err.message : String(e);
   const errStack = err?.stack !== undefined ? err.stack : '';
   fetch('http://...', {
     body: JSON.stringify({
       platform: AppUtils.getPlatform(),
       errorMessage: errMessage,
       errorStack: errStack,
       errorString: String(e),
       ...
     })
   }).catch(() => {});
   ```

## Setup the roku App

1. When the app starts it automatically tries to connect to the proxy server (when `remoteDebug.isEnabled` is true)
2. Very important is to set your local IP as host in config inside `assets/meta/debug-flags.dev.json` to `remoteDebug.host` (check IP in [Proxy server details](#proxy-server-details))
3. When you run the App in Device you will see the following in the Proxy Server console:
    ```bash
    Device connected
    ```

4. Now you can use the debugger in the browser For more details see [Remote Debugger](https://github.com/TantaWowa/hosanna-ui-browser-extension/blob/main/README.md)


## Running Device and Web Debugging Simultaneously

You can run both the Roku device and web debugging simultaneously.
The proxy will handle both connections and send messages to the correct client based on the parameter `type` in the command from the extension.
In extension settings panel you can set the target to `device` or `web` to switch between the clients.

### How it works:
- Both your Roku device and web App can connect to the same proxy server
- Extension will send the command to the proxy server with the parameter `type` (device or web)
- Proxy server will send the command to the correct client based on the parameter `type`

## Multi-App Support

The remote debugger now supports debugging multiple apps simultaneously. This allows you to:
- Debug multiple web apps at the same time
- Debug multiple device apps simultaneously
- Mix web and device apps in the same debugging session
- Select which app to debug from a dropdown in the browser extension

### How Multi-App Support Works:

1. **Port Assignment**: When an app starts, it requests a port assignment from the management server (port 59150)
2. **Dynamic Ports**: Each app receives a unique WebSocket port (starting from base ports 59151 for web, 59152 for device)
3. **App Registry**: The management server maintains a registry of all connected apps
4. **App Selection**: The browser extension queries available apps and allows you to select which one to debug
5. **Direct Connection**: When an app is selected, the extension connects directly to that app's WebSocket port

### Using Multi-App Support:

1. **Start Multiple Apps**: Launch multiple Hosanna apps with remote debugging enabled
2. **Open Extension**: Open the browser extension
3. **Select App**: Go to Settings → App Selection and choose the app you want to debug from the dropdown
4. **Switch Apps**: You can switch between apps at any time - the extension will reconnect to the selected app

### Assign-port connection timeout:

- If an app requests a port but never opens a WebSocket (e.g. crash before connect), the server releases the port after a timeout so it can be reused.
- **Server default**: 60 seconds (configurable when starting the debugger in hosanna-tools).
- **Per-app override**: In your app's debug flags (e.g. `assets/meta/debug-flags.dev.json`), you can set `remoteDebug.assignPortConnectionTimeoutMs` (milliseconds). The app sends this to the server on assign-port; the server uses it for that app (capped at 5 minutes). Example: `"remoteDebug": { "assignPortConnectionTimeoutMs": 30000, ... }` for a 30-second timeout (e.g. for slow devices).
- **Timeout refresh**: If an app calls `/assign-port` again before connecting (e.g. retrying), the server refreshes the connection timeout with the new `timeoutMs` value. This allows slow-starting apps to extend the window without re-requesting a new port.

### App Identification:

- Each app generates an `appId` when it starts using the following priority:
  1. `VITE_HOSANNA_APP_NAME` environment variable (sanitized: lowercase, spaces to hyphens)
  2. App's `_hid` property if available
  3. App constructor name (e.g., "GeneralApp" → "generalapp")
  4. Fallback to `"app"` if none of the above are available
- The `appId` is used to identify apps in the management server and extension UI
- Apps can optionally provide metadata (name, version) for better identification in the UI
- The extension displays app information including: appId, port, type (web/device), and connection status

### Backwards Compatibility:

- Single-app workflows continue to work as before
- Default ports (59151, 59152, 59153) are still used for the first app
- If the management server is unavailable, apps fall back to default ports
- Existing configuration files remain compatible

## Proxy server details

The proxy server starts multiple services:

### WebSocket Servers:
- **Base Ports** (for first app, backwards compatibility):
  - `59151` for web apps
  - `59152` for device apps
  - `59153` for the extension
- **Dynamic Ports**: Additional apps receive ports starting from the base ports (e.g., 59154, 59155, etc.)

### HTTP Management API:
- `59150` - Management server for port assignment and app discovery
  - `GET /assign-port?appId=<id>&appType=<web|device>[&appName=<name>][&timeoutMs=<ms>]` - Assign port to new app. Optional `appName` for the extension dropdown. Optional `timeoutMs` (from app debug flag): if the app does not open a WebSocket within this many ms, the server releases the port (default 60000; app can override via `remoteDebug.assignPortConnectionTimeoutMs` in debug flags).
  - `GET /connected-apps` - List all connected apps
  - `GET /app-status?appId=<id>` - Get status of specific app
  - `POST /keypress/<key>?appId=<id>` - Send key press (down + up) to app. Roku ECP-style. Use same `appId` as when registering via assign-port. Example: `curl -X POST -d "" "http://localhost:59150/keypress/Left?appId=generalapp"`
  - `POST /keydown/<key>?appId=<id>` - Send key down only
  - `POST /keyup/<key>?appId=<id>` - Send key up only
  - Supported keys: `Left`, `Right`, `Up`, `Down`, `Select`, `Back`, `Home`, `Play`, `Rev`, `Fwd`, `InstantReplay`, `Info`, `Search`, `Enter`

After running the proxy server you will see the following in the console:
```bash
Command Debugger proxy started. Web: ws://localhost:59151, Device: ws://localhost:59152, Extension: ws://localhost:59153, Management: http://localhost:59150
[Management] HTTP server listening on port 59150
Local IP: <YOUR_IP_ADDRESS> (use this from another device)
```

---

## AI-Assisted Debugging with MCP Server

The Hosanna Debugger MCP (Model Context Protocol) server enables AI agents like Claude or Cursor to interact with your running app in real-time. Instead of manually navigating and inspecting, you can ask the AI to debug issues for you.

### Architecture

```
┌──────────────────┐     ┌─────────────────┐     ┌─────────────────┐     ┌──────────────┐
│  You ask Claude  │────►│  MCP Server     │────►│  Debug Proxy    │────►│  Your App    │
│  "Debug focus"   │     │  (hosanna-mcp)  │     │  (port 59150)   │     │  (Roku/Web)  │
└──────────────────┘     └─────────────────┘     └─────────────────┘     └──────────────┘
                                │
                    ┌───────────┴───────────┐
                    ▼                       ▼
              ┌──────────┐           ┌──────────┐
              │ Telnet   │           │ Roku ECP │
              │ :8085    │           │ :8060    │
              │ (logs)   │           │ (device) │
              └──────────┘           └──────────┘
```

### Starting the MCP Server

The MCP server must be started manually when you want AI-assisted debugging.

**Step 1: Start the Debug Proxy**
```bash
# In hosanna-tools directory
hst run:debugger
```

**Step 2: Start your App**
```bash
# In your app directory
npm run dev
```

**Step 3: Start the MCP Server**
```bash
# In hosanna-tools directory
hst run:mcp
```

### Enabling/Disabling MCP via Debug Flags

The MCP server can be controlled via `debug-flags.dev.json`, allowing you to disable it when not needed:

```json
// assets/meta/debug-flags.dev.json
{
  "mcp": {
    "isEnabled": true   // Set to false to disable MCP
  }
}
```

**Priority order:**
1. `HOSANNA_MCP_ENABLED` env var (highest) - `true` or `false`
2. `mcp.isEnabled` in debug-flags.dev.json
3. Default: enabled (if no flag found)

**When disabled:**
- MCP server exits immediately with message
- No tools appear in Claude Code or Cursor
- Debug proxy still works for browser extension

### MCP Configuration

MCP configuration files tell editors where to find the MCP server:

**Claude Code** (`.claude/mcp.json`):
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

**Cursor** (`.cursor/mcp.json`):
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

**Note:** `HOSANNA_PROJECT_PATH: "."` tells the MCP server to look for debug-flags in the current project directory.

### Session Startup (Best Practice)

Always start MCP debugging sessions with these steps:

```text
1. health()      → Verify proxy running and apps connected
2. get_state()   → Understand current focus, screen, CV position
3. (navigate)    → Use drive(), go_to(), or check() as needed
```

**If `health()` fails:** Debug proxy not running. Start with `hst run:debugger`.
**If no apps connected:** App not running or `remoteDebug.isEnabled: false` in debug flags.

### Using with AI Agents

**Cursor (hosanna-debugger MCP):** See `.cursor/rules/hosanna-debugger-mcp.mdc` for agent guidelines — **example** view ids from the hosanna-channel sample (not universal), avoiding redundant `get_view_hierarchy` calls, and handling `navigate_to_view` timeouts.

**Framework vs debugger:** Remote commands report **focused view** (`GetFocusedView`) and **CollectionView** state (`GetCollectionView` — indices, rows; may truncate). That matches **on-screen focus and list/grid state** for those fields. The **NavController** / **TabController** / **DialogManager** model (tab + per-tab stack + dialogs) is documented in **`.cursor/rules/architecture.mdc`** (*Navigation Architecture* and *Navigation vs remote debugger*). **`.cursor/rules/hosanna-debugger-mcp.mdc`** §15 and its **Reference** subsection cover the same topics with MCP tool names (`get_focused_view`, `get_collection_view`, etc.); content formerly in `docs/ui/navigation-and-remote-debug.md` now lives there and in **architecture.mdc**.

Once the MCP server is running, you can ask the AI to debug your app:

**Example prompts:**
- "Debug why focus isn't moving down on the home screen"
- "Test the flow: home → select movie → details → play video → back"
- "Check if there are any errors in the console"
- "Take a screenshot of the current state"
- "Why is the details screen stuck loading?"

### Available MCP Tools

The MCP server provides 60+ tools organized into categories. **Start with the 5 high-level tools** — they cover 90% of use cases and reduce round-trips.

#### High-Level Tools (Preferred)

| Tool | Description | Replaces |
|------|-------------|----------|
| `get_state` | Get focus + context + CV indices; `include_logs` / `include_errors` for diagnostics | `get_focused_view` + `get_debug_context` + `get_collection_view` |
| `go_to` | Navigate to target by label/id, auto-calculates keys | Manual key math + `send_key_sequence` |
| `drive` | Send keys with before/after capture; `capture_logs` / `check_errors` for diagnostics | `send_key` + `get_focused_view` |
| `diff_state` | Compare view state before/after keys - shows exactly what changed | Manual before/after comparison |
| `check` | Run assertions (focus, visible, screen, cv_position, property) | Manual inspection + comparison |
| `test` | Recording control with auto log capture per step | Multiple recording tools |
| `logs` | Get/search/clear/analyze console logs | `get_roku_logs` + `search_roku_logs` |
| `render_frequency` | Detect render hotspots, @sgField triggers, state cycling (image flicker) | Manual render() instrumentation |

**Example workflow using high-level tools:**
```text
1. get_state()                                 → understand current state
2. go_to({ target: "Movies", select: true })   → navigate to tab
3. go_to({ target: "Documentaries" })          → scroll to row by label
4. drive({ keys: ["Right","Right","Select"], capture_logs: true }) → select + capture errors
5. check({ type: "focus", expected: "trailerBtn" }) → verify
6. logs({ action: "analyze" })                 → analyze any errors from session
```

#### Navigation Tools (Low-Level)
| Tool | Description |
|------|-------------|
| `send_key` | Send remote control key (Left, Right, Up, Down, Select, Back, Play, etc.) |
| `send_key_sequence` | Send multiple keys with configurable delay |
| `type_text` | Set text on a text input view |
| `navigate_to_view` | Jump focus to a specific view |
| `deep_link` | Deep link to content by ID |

#### Inspection Tools
| Tool | Description |
|------|-------------|
| `get_connected_apps` | List all connected Hosanna apps |
| `get_view_hierarchy` | Get complete Hosanna view tree |
| `get_focused_view` | Get currently focused view with full details |
| `get_view_details` | Get specific view by _hid with all properties |
| `find_views_by_type` | Search for views by component type |
| `get_view_load_state` | Check loading/skeleton state |
| `get_screen_state` | Get complete current screen state |
| `get_errors` | Get all errors from view hierarchy |
| `wait_for_view` | Wait for a view to appear (polling) |

#### CollectionView Tools
| Tool | Description |
|------|-------------|
| `get_collection_view` | Get CollectionView metadata and rows |
| `get_collection_view_details` | Get details for specific row or cell |

#### Roku Console Tools (Telnet port 8085)
| Tool | Description |
|------|-------------|
| `connect_roku_logs` | Connect to Roku telnet console |
| `get_roku_logs` | Get buffered console logs |
| `get_roku_errors` | Get only errors and warnings |
| `search_roku_logs` | Search logs by regex pattern |
| `clear_roku_logs` | Clear log buffer |
| `send_debugger_command` | Send BrightScript debugger command (bt, var, cont, step) |

#### Roku Device Tools (ECP port 8060)
| Tool | Description |
|------|-------------|
| `configure_roku_device` | Configure device IP and dev password |
| `get_roku_device_info` | Get device model, software version, memory level |
| `get_performance_metrics` | Get memory level, power mode, uptime |
| `get_media_player_state` | Get video player position, duration, buffering state |
| `monitor_video_playback` | Monitor playback over time, detect issues |
| `take_screenshot` | Capture device screen (requires dev password) |

#### Advanced Debug Tools
| Tool | Description |
|------|-------------|
| `debug_flow` | Execute multi-step debug sequence |
| `measure_navigation` | Measure time to navigate and load |
| `trace_navigation` | Navigate and record focus changes with timing |
| `app_health_check` | Comprehensive health check |
| `accessibility_check` | Check TTS status and focus order |
| `trace_handlers` | Trace event handler execution during navigation (see below) |

#### Session Recording Tools
| Tool | Description |
|------|-------------|
| `start_debug_session` | Start recording a debug session |
| `add_observation` | Add notes during debugging |
| `record_resolution` | Record when fix is found |
| `end_debug_session` | End session with outcome and learnings |
| `find_similar_sessions` | Find past sessions with similar issues |
| `get_learnings` | Get learnings from resolved sessions |

#### Assertion Tools
| Tool | Description |
|------|-------------|
| `assert_focused_view` | Verify focus is on expected view (`{ expected_hid }`) |
| `assert_view_visible` | Check view visibility state (`{ hid, expected }`) |
| `assert_view_property` | Assert property value with operators eq/neq/contains/gt/lt/matches |
| `assert_text_content` | Verify text content (`{ hid, expected, exact? }`) |
| `assert_cv_focus` | Check CollectionView focus position (`{ cv_hid, expected_row, expected_cell? }`) |
| `assert_screen` | Verify current screen (`{ expected_screen_id }`) |
| `assert_tab_selected` | Check selected tab (`{ expected_tab_id }`) |
| `assert_all` | Run multiple assertions at once, return aggregated results |

#### Batch Commands
| Tool | Description |
|------|-------------|
| `batch_commands` | Execute multiple debug commands in one call (reduces round-trips) |

#### Test Recording & Replay
| Tool | Description |
|------|-------------|
| `start_test_recording` | Begin recording a test session (`{ name, description? }`) |
| `record_step` | Add step to recording (`{ action_type, key?, keys?, ... }`) |
| `stop_test_recording` | End and save recording to disk |
| `replay_test_recording` | Re-execute steps and verify focus matches |
| `list_test_recordings` | List all saved recordings |
| `get_test_recording` | Get full recording details |
| `delete_test_recording` | Remove a recording |

**Storage:** Recordings saved to `hosanna-ui/remote-debugging/test-recordings/` (gitignored)

### Log-Based Debugging for Agents

AI agents can automatically detect and diagnose issues by capturing and analyzing console logs during navigation. This helps identify bugs that aren't visible through focus state alone.

#### Setup: Connect to Roku Logs First

Before using log capture features, connect to the Roku telnet console:

```javascript
// Connect to device logs (port 8085)
connect_roku_logs({ device_ip: "192.0.2.100" })

// Verify connection
roku_log_status()  // Returns: { connected: true, ip: "192.0.2.100", ... }
```

#### Three Ways to Capture Logs

**1. `drive()` with `capture_logs: true`** — Best for navigation testing

```javascript
// Navigate and capture any errors that occur
drive({
  keys: ["Right", "Select"],
  capture_logs: true  // ← Captures errors/warnings during navigation
})

// Returns:
{
  "success": true,
  "before": { "focus_hid": "btn_1", ... },
  "after": { "focus_hid": "btn_2", ... },
  "focus_changed": true,
  "logs": {
    "errors": 2,
    "warnings": 1,
    "messages": ["TypeError: undefined is not a function", ...]
  }
}
```

**2. `drive()` with `check_errors: true`** — Deep view hierarchy error detection

```javascript
// Navigate and check for render errors in view tree
drive({
  keys: ["Select"],
  check_errors: true  // ← Scans view hierarchy for renderError fields
})

// Returns:
{
  "success": true,
  "before": { ... },
  "after": { ... },
  "has_errors": true,
  "view_errors": [
    "root/content/movieCard: Failed to load image",
    "root/sidebar/profile: Undefined state property"
  ]
}
```

**3. `get_state()` with `include_logs` and `include_errors`** — Comprehensive state snapshot

```javascript
// Get full state with log and error info
get_state({
  include_logs: true,    // ← Recent errors/warnings from console
  include_errors: true   // ← View hierarchy errors
})

// Returns focus + context + CV + logs + errors in one call
```

#### Analyzing Logs

Use the `logs` tool for deeper log analysis:

```javascript
// Get recent errors and warnings
logs({ action: "errors" })

// Search for specific issues
logs({ action: "search", query: "render.*error|undefined" })

// Full log analysis with recommendations
logs({ action: "analyze" })

// Clear log buffer (e.g., before a test)
logs({ action: "clear" })
```

#### Recommended Agent Debugging Workflow

```text
1. connect_roku_logs({ device_ip: "192.0.2.100" })  // Connect once
2. logs({ action: "clear" })                          // Start clean
3. get_state({ include_logs: true })                  // Check baseline
4. drive({ keys: [...], capture_logs: true })         // Navigate + capture
5. IF logs.errors > 0:
   - logs({ action: "errors" })                       // Get error details
   - get_view_hierarchy()                             // Check structure
6. drive({ keys: [...], check_errors: true })         // Deep error check
7. logs({ action: "analyze" })                        // Final analysis
```

#### Common Error Patterns

| Error Type | Log Pattern | Likely Cause |
|------------|-------------|--------------|
| Render error | `renderError` in view | Invalid props, missing data |
| Focus lost | No focus change after nav | `canReceiveFocus: false` or `nextFocusMap` issue |
| Crash | `BRIGHTSCRIPT: ERROR` | Unhandled exception in code |
| Image fail | `Failed to load` | Bad URL or network issue |
| Animation | `interpolate.*undefined` | Animation target missing |

### Example Debug Flows

#### Debugging Focus Issues
```javascript
// AI executes:
get_focused_view()                      // Check current focus
send_key({ key: "Down" })               // Try navigation
get_focused_view()                      // See where focus went
get_view_details({ viewHid: "target" }) // Check nextFocusMap, canReceiveFocus
```

#### Testing a User Flow
```javascript
// AI executes:
start_debug_session({ name: "Test playback flow", tags: ["video"] })
clear_roku_logs()

send_key({ key: "Select" })
wait_for_view({ viewHid: "detailsScreen", timeoutMs: 5000 })
get_view_load_state({ viewHid: "detailsScreen" })
take_screenshot({ outputPath: "/tmp/details.png" })

send_key({ key: "Select" })  // Play video
monitor_video_playback({ durationMs: 5000 })
get_roku_errors()

send_key({ key: "Back" })
get_focused_view()  // Verify focus restored

end_debug_session({ outcome: "resolved", summary: "Flow works correctly" })
```

#### Investigating a Crash
```javascript
// AI executes:
get_roku_errors()                         // Get console errors
send_debugger_command({ command: "bt" })  // Stack trace
send_debugger_command({ command: "var" }) // Variable state
```

#### Automated UI Testing with Assertions
```javascript
// AI executes:
send_key_and_wait({ key: "Down" })
assert_focused_view({ expected_hid: "settings-btn" })
// → { passed: true, actual_hid: "settings-btn" }

send_key({ key: "Select" })
assert_screen({ expected_screen_id: "settings-screen" })
// → { passed: true }

// Multiple assertions at once:
assert_all({
  assertions: [
    { tool: "assert_focused_view", args: { expected_hid: "toggle-dark-mode" } },
    { tool: "assert_view_visible", args: { hid: "settings-panel", expected: true } },
    { tool: "assert_tab_selected", args: { expected_tab_id: "settings" } }
  ]
})
// → { passed: true, total: 3, passed_count: 3, failed_count: 0 }
```

#### Test Recording for Regression Testing
```javascript
// Record a flow once:
start_test_recording({ name: "Home to Details flow" })

send_key_sequence({ keys: ["Right", "Right", "Select"], delayMs: 250 })
record_step({ action_type: "keys", keys: ["Right", "Right", "Select"] })

// Add assertion checkpoint
record_step({
  action_type: "assertion",
  assertion: { tool: "assert_screen", args: { expected_screen_id: "details" } }
})

stop_test_recording()
// → { recording_id: "rec_1234...", steps: 2 }

// Later, replay to verify it still works:
replay_test_recording({ recording_id: "rec_1234..." })
// → { passed: true, steps_executed: 2, steps_passed: 2, failures: [] }
```

#### Batch Commands for Efficient Context Gathering
```javascript
// Single call instead of three separate calls:
batch_commands({
  commands: [
    { command: "GetFocusedView" },
    { command: "GetDebugContext" },
    { command: "GetCollectionView" }
  ]
})
// Returns all three results in one response
```

#### Complex Navigation with Verification
```javascript
// Navigate to specific row in CollectionView
batch_commands({
  commands: [
    { command: "GetFocusedView" },
    { command: "GetCollectionView" }
  ]
})
// Check: focusedRowIndex = 0, find "Documentaries" at index 11

send_key_sequence({
  keys: ["Down","Down","Down","Down","Down","Down","Down","Down","Down","Down","Down"],
  delayMs: 250
})

assert_cv_focus({ cv_hid: "collectionView", expected_row: 11 })
// → { passed: true, actual: [11, 0] }

// Select 5th item (index 4)
send_key_sequence({ keys: ["Right","Right","Right","Right"], delayMs: 250 })
assert_cv_focus({ cv_hid: "collectionView", expected_row: 11, expected_cell: 4 })
```

### CollectionView Timeline Debugging

When debugging CollectionView scrolling, virtualization, or visibility issues, you need to see exactly what changes at each key press. The `diff_state` MCP tool supports both JSON and formatted table output:

#### MCP `diff_state` with Timeline and Table Format

```javascript
// JSON output (default) - for programmatic analysis
diff_state({
  keys: ["Down", "Down", "Down"],
  timeline: true
})

// Table output - for visual debugging (human-readable)
diff_state({
  keys: ["Down", "Down", "Down"],
  timeline: true,
  format: "table"
})

// With cell tracking (for horizontal scrolling debugging)
diff_state({
  keys: ["Right", "Right"],
  timeline: true,
  format: "table",
  watch_cells: true  // Track cells in focused row
})
```

**Key parameters:**
- `timeline: true` — Capture state after each key, not just start/end
- `format: "table"` — Human-readable formatted output with clear labels
- `format: "json"` — Structured JSON data (default)
- `watch_hids` — Array of view HIDs to track for property changes
- `watch_cells: true` — Track cells in the focused row (for horizontal scrolling debugging)
- `properties` — Properties to compare: `isOnScreen`, `currentScrollPosition`, `visible`, etc.

**Table format output example:**
```
╔════════════════════════════════════════════════════════════════════════════╗
║ diff_state: Down → Down → Down                                             ║
║ Mode: timeline | Delay: 300ms | Props: 10                                  ║
╚════════════════════════════════════════════════════════════════════════════╝

[0] initial ───────────────────────────────────────────────────
    Focus: cell_0
    CV collectionView: row 0, cell 0

[1] Down +312ms ───────────────────────────────────────────────
    Focus: cell_1
    CV collectionView: row 1, cell 0

    Changes:
      focus: cell_0 → cell_1
      cv.collectionView.focusedRowIndex: 0 → 1

════════════════════════════════════════════════════════════════════════════
SUMMARY

  focus: null → cell_1
  cv.collectionView.focusedRowIndex: 0 → 3

──────────────────────────────────────────────────────────────────────
Legend:
  ON     = row/view is visible on screen
  off    = row/view scrolled out of view or hidden
  →      = changed from before to after
```

**Table format with `watch_cells: true` (horizontal scrolling):**
```
[1] Right +315ms ───────────────────────────────────────────────
    Focus: cell_1
    CV collectionView: row 2, cell 1

    Cells in row 2 (Featured):
    Idx │ HID   │ OnScreen │ Visible │ Status         │ Pos X
    ────┼───────┼──────────┼─────────┼────────────────┼─────────
       0│ 142   │ ON       │ visible │ normal         │      0
       1│ 143   │ ON       │ visible │ focused        │    162 ◀
       2│ 144   │ ON       │ visible │ normal         │    324
       3│ 145   │ off      │ visible │ normal         │    486

    Row changes:
      142:Featured: virtualPosition: 0→-162, focusedIndex: 0→1
```

**JSON format output example:**
```json
{
  "timeline": [
    {
      "step": 0,
      "trigger": "initial",
      "timestamp": 0,
      "changes": null
    },
    {
      "step": 1,
      "trigger": "Down",
      "timestamp": 312,
      "changes": {
        "focus": { "before": {...}, "after": {...} },
        "cv.collectionView.focusedRowIndex": { "before": 0, "after": 1 }
      }
    }
  ]
}
```

#### `cv-timeline.ts` Terminal Tool (Advanced Row-Level Debugging)

For detailed row-level debugging with properties like `isOnScreen`, `renderedListPosition`, `cellSize`, the standalone terminal tool provides richer data by querying each row individually:

```bash
# Navigate to the remote-debugging directory
cd remote-debugging

# Run with default settings (verbose mode)
npx tsx cv-timeline.ts Down Down Down

# Compact mode (shows only changes)
npx tsx cv-timeline.ts Down Down --mode=compact

# Custom properties to track
npx tsx cv-timeline.ts Down Down --props=isOnScreen,renderedListPosition,height
```

**Output (verbose mode):**
```
┌─────┬──────────────────────────────────────────────────────────────────────────┬──────────┬───────────┬───────────┬────────┐
│ HID │ Label                                                                    │ OnScreen │ ListPos   │ FocusIdx  │ Height │
├─────┼──────────────────────────────────────────────────────────────────────────┼──────────┼───────────┼───────────┼────────┤
│ 436 │ Family Favorites (10)                                                    │ ON       │ 1         │ -1        │ 284    │
│ 443 │ Popular on HoTV (10)                                                     │ ON       │ 2         │ -1        │ 284    │
│ 450 │ Top Free TV Shows (10)                                                   │ ON       │ 3         │ -1        │ 284    │
└─────┴──────────────────────────────────────────────────────────────────────────┴──────────┴───────────┴───────────┴────────┘

[1] Down +448ms
Row 443: isOnScreen changed ON → off (became hidden - scrolled out of view)
Row 457: isOnScreen changed off → ON (became visible - scrolled into view)
```

**Terminology:**
- `ON` / `off` — Whether row is visible in viewport
- `ListPos` — `renderedListPosition` (-1 = not rendered)
- `FocusIdx` — `focusedIndex` within the row (-1 = no cell focused)

#### When to Use Each Approach

| Scenario | Recommended |
|----------|-------------|
| Agent debugging (Claude/Cursor) | `diff_state({ ..., format: "table" })` |
| Detailed row properties (isOnScreen, listPos) | `cv-timeline.ts` terminal tool |
| Programmatic analysis / scripted tests | `diff_state({ ..., format: "json" })` |
| Quick visual inspection via agent | `diff_state({ ..., format: "table" })` |

### Render Performance Debugging (`render_frequency`)

When debugging image flicker, unexpected re-renders, or performance issues during animation, use `render_frequency` to detect render hotspots.

#### The Problem It Solves

A common bug pattern (like the WebSGPoster flicker bug):
1. Animation updates `@sgField` (e.g., `rotation`) on every frame
2. Each `@sgField` setter calls `render()`
3. `render()` resets image loading state → image reloads every frame
4. Result: 60+ render() calls/second, visible flicker

`diff_state` captures state snapshots but misses high-frequency render patterns. `render_frequency` counts render() calls and identifies triggers.

#### Basic Usage

```javascript
// Capture render patterns during 1 second (works without keys)
render_frequency({ duration_ms: 1000 })

// Watch specific views
render_frequency({ watch_hids: ["401", "402"], duration_ms: 2000 })

// Capture while sending keys (trigger animation)
render_frequency({ keys: ["Right"], duration_ms: 1500 })
```

#### What It Detects

| Pattern | Detection |
|---------|-----------|
| High-frequency renders | Count > threshold (default 10/sec) |
| Trigger fields | Which @sgField caused each render() |
| State cycling | Value A→B→A within 250ms window (e.g., loadStatus: ready→loading→ready) |

#### Example Output

```text
🔥 HOTSPOTS DETECTED: 1 renderer

┌─ RENDERER: WebSGPoster (_sg_456) ───────────────────────────────────┐
│ Bound View: epgRigTopIcon (hid: 401)                                │
│ render() calls: 62/sec (62 in 1000ms) ⚠️ HIGH FREQUENCY             │
│                                                                     │
│ Trigger Fields:                                                     │
│   rotation: 60 calls (97%)                                          │
│   opacity: 2 calls (3%)                                             │
│                                                                     │
│ State Cycling:                                                      │
│   loadStatus: ready→loading→ready (31 cycles, 62Hz)                 │
│                                                                     │
│ DIAGNOSIS: @sgField 'rotation' from animation triggers render()     │
│ which clears/reloads image. Fix: cache loaded state in render().    │
└─────────────────────────────────────────────────────────────────────┘
```

#### When to Use

| Use `diff_state` | Use `render_frequency` |
|------------------|------------------------|
| Something changes unexpectedly on a key press | Something keeps flickering during animation |
| Need before/after property comparison | Need to count how many times render() fires |
| Debug specific state transitions | Find which @sgField causes most renders |

### Handler Tracing (`trace_handlers`)

When debugging focus indicator issues, event handler bugs, or understanding why a handler behaves unexpectedly, use `trace_handlers` to see exactly what happens inside event handlers.

#### The Problem It Solves

A common bug pattern in `onFocusedChildChange` handlers:

```typescript
// BUG: Checking event.view instead of event.focusTarget
.onFocusedChildChange((event) => {
  if (ICON_BUTTON_IDS[event.view.id]) {  // ← WRONG! event.view is the PARENT
    focusIndicator.visible = false;
  }
})
```

**Key insight:** In `onFocusedChildChange`:
- `event.view` = the **parent** view that detected the focus change (NOT the focused view!)
- `event.focusTarget` = the **actual** view that now has focus

Without tracing, this bug is hard to diagnose because both properties exist and the code runs without errors.

#### Using trace_handlers

```javascript
// Enable tracing on a specific view
trace_handlers({
  watch_hids: ["1234"],                      // View _hid to trace
  keys: ["Right"],                            // Keys to send while tracing
  handlers: ["onFocusedChildChange"],         // Which handlers to trace
  track_property_changes: true,               // Track visible/viewStatus changes
  track_getSubView: true                      // Track getSubView calls
})
```

**Output:**
```markdown
## trace_handlers: Right

**Watched Views:** 1234
**Traced Handlers:** onFocusedChildChange
**Events Recorded:** 2

### Event 1: onFocusedChildChange
**+15ms** | View: `KeyboardWrapper` (id: keyboardWrapper, _hid: 1234)

**Event Properties (IMPORTANT):**
- `event.view` = **keyboardGroup** (456) — *the PARENT, not focused view!*
- `event.focusTarget` = **spaceButton** (789) — *the actually focused view*

**getSubView Calls:**
- `getSubView("focusIndicatorGroup", **deep: true**)` → found (1057)

**Property Changes:**
- `visible`: false → **true** (on 1057)

*Duration: 2ms*

---

### Event 2: onFocusedChildChange
**+18ms** | View: `KeyboardGroup` (id: keyboardGroup, _hid: 456)

**Event Properties (IMPORTANT):**
- `event.view` = **keyboardGroup** (456)
- `event.focusTarget` = **spaceButton** (789)

**Property Changes:**
- `visible`: true → **true** (on 1057)  ← Parent handler ran AFTER child!

*Duration: 1ms*
```

#### What trace_handlers Reveals

| Issue | What You'll See |
|-------|-----------------|
| Wrong event property used | `event.view` shows parent, not focused view |
| Parent overriding child | Two events: child sets `visible=false`, parent sets `visible=true` |
| Missing deep search | `getSubView("id")` → NOT FOUND (should use `deep: true`) |
| Handler not called | No events recorded for that handler |

#### Available Handlers to Trace

| Handler | When It Fires |
|---------|---------------|
| `onFocusedChildChange` | A descendant view gained/lost focus |
| `onKeyEvent` | A key was pressed on this view |
| `onFocus` | This view gained focus |
| `onBlur` | This view lost focus |

#### Zero Performance Impact

Handler tracing uses **targeted dynamic wrapping**:
- Only specified views (`watch_hids`) have handlers wrapped
- All other views remain untouched
- Tracing disabled automatically after the tool returns
- Only active when MCP explicitly requests it

#### Typical Debugging Workflow

```text
1. get_view_details({ _hid: "xxx", isFullObject: true })
   → Get the _hid of the view with the handler bug

2. trace_handlers({ watch_hids: ["xxx"], keys: ["Right"], ... })
   → See what happens inside the handler

3. Review output:
   - Is the handler checking event.view or event.focusTarget?
   - Is getSubView finding the right view?
   - Is a parent handler undoing the child's work?

4. Fix the code based on trace insights

5. Verify with another trace_handlers call
```

### Complex Navigation Workflows

When automating multi-step navigation (e.g., "go to Movies, scroll to Documentaries, select 5th item, navigate details, go back"):

#### Always Start with Context

Before ANY navigation, understand where you are:

```javascript
batch_commands({
  commands: [
    { command: "GetFocusedView" },    // What has focus?
    { command: "GetDebugContext" },   // What tab/screen?
    { command: "GetCollectionView" }  // CV indices and rows
  ]
})
```

#### Finding Rows by Name

1. Look at `GetCollectionView` → `rows` array
2. Find row where `rowLabel` = "Documentaries"
3. Note its **index** (e.g., 11)
4. Calculate: `targetIndex - focusedRowIndex` = Down presses needed

#### Index Math (Critical!)

| Goal | Index | Presses |
|------|-------|---------|
| "5th item" | 4 (0-based) | 4 × Right from cell 0 |
| "Last row" | totalRowCount - 1 | (totalRowCount - 1 - focusedRowIndex) × Down |
| "First item" | 0 | focusedItemIndex × Left |

#### Understanding Back Key

**`Back` pops a screen from NavController** — it's not just "undo":

| Current State | Back Result |
|---------------|-------------|
| Pushed screen (details) | Screen popped, returns to previous |
| Root screen of tab | May exit tab or go to menu |
| Dialog open | Dismisses dialog |

**After Back, always re-check state:**
```javascript
send_key({ key: "Back" })
// Verify stack depth decreased
batch_commands({
  commands: [
    { command: "GetDebugContext" },   // activeTabNavStackDepth decreased?
    { command: "GetFocusedView" },    // Where is focus now?
    { command: "GetCollectionView" }  // CV indices may have changed!
  ]
})
```

**Never assume** you're at the same CV position after Back.

#### Verify After Each Major Step

| Phase | Verify With |
|-------|-------------|
| Tab switch | `GetDebugContext` → selectedTabId |
| Enter CV from menu | `GetFocusedView` → shows CV/cell, not menu |
| Scroll to row | `GetCollectionView` → focusedRowIndex matches |
| Scroll to cell | `GetCollectionView` → focusedItemIndex matches |
| Enter details | `GetDebugContext` → activeTabNavStackDepth increased |
| After Back | `GetDebugContext` → stack decreased; `GetCollectionView` → current indices |

See **`.cursor/rules/hosanna-debugger-mcp.mdc`** §16 for complete workflow patterns.

### For Roku Device Debugging

When debugging on a physical Roku device, the AI needs additional configuration:

```javascript
// AI executes once at start:
configure_roku_device({
  deviceIp: "192.0.2.100",
  devPassword: "your-dev-password"  // Required for screenshots
})

connect_roku_logs({ deviceIp: "192.0.2.100" })
clear_roku_logs()
```

**Device requirements:**
- Device must be in developer mode
- Device IP address (Settings → Network → About)
- Developer password (for screenshots)

### Skill File

A debugging skill is available at `.cursor/skills/hosanna-debugger/SKILL.md` that guides AI agents on:
- When to use the MCP tools and **minimal tool-chaining** (act → one verify)
- **Example view ids** for the hosanna-channel sample (other apps differ) and **`navigate_to_view` timeout handling**
- Prerequisites (connected app, remote debug flags)
- Accurate tool parameters and **details screen** patterns (`relatedContent`, subscription path)
- Roku-specific tools and common flows

Cursor rule **`.cursor/rules/hosanna-debugger-mcp.mdc`** complements the skill with strict agent discipline.

### MCP: agent ergonomics (`hosanna-mcp` in **hosanna-tools**)

The MCP server (`hosanna-mcp`, from the **hosanna-tools** repo, started via `hst run:mcp`) wraps the same remote-debug protocol as the browser devtools. Prefer extending **hosanna-tools** for agent-facing behavior (tool text, post-processing, timeouts) rather than the Hosanna UI framework.

**Navigation context for agents:** Tab selection, per-tab stack depth, and dialogs are **framework** state (see **`.cursor/rules/architecture.mdc`**, *Navigation Architecture* and *Navigation vs remote debugger*). Focus/CV commands show **what’s focused** and **collection state**, not a compact nav summary — see **`.cursor/rules/hosanna-debugger-mcp.mdc`** §15 **Reference**.

| Area | Idea | Where |
|------|------|--------|
| **`GetCollectionView` enrichment** | MCP can add **`mcpSerializedRowCount`** / **`mcpRowsTruncatedInPayload`** by parsing the wire payload (no app changes). | `hosanna-tools` MCP server |
| **Timeouts** | Surface **inconclusive** vs **failed** when the extension responds late; avoid blind retries. | `hosanna-tools` client + tools |
| **Loop detection** | Optional tool **`assert_focus_changed`** or post-condition checks after key bursts. | `hosanna-tools` |
| **Text entry** | After `type_text`, echo confirmation in the MCP tool result when the protocol allows. | `hosanna-tools` |
| **Screenshots** | **`take_screenshot`** (Roku) when `get_collection_view` is ambiguous. | MCP + ECP |

**Protocol reference:** `focusedIndices` on the app’s `CollectionViewView` maps to **`focusedRowIndex`** / **`focusedItemIndex`** in `GetCollectionView` responses.

### Troubleshooting MCP

#### "MCP tools not visible in editor"

| Cause | Solution |
|-------|----------|
| MCP loads at session start | Restart Claude Code / Cursor after adding MCP config |
| `mcp.isEnabled: false` in debug-flags | Set to `true` in `assets/meta/debug-flags.dev.json` |
| Missing MCP config | Add `.claude/mcp.json` or `.cursor/mcp.json` to project |
| hosanna-mcp not installed | Run `npm link` in hosanna-tools or install globally |

#### "MCP tools not updated after code changes"
- MCP process caches old code
- Rebuild hosanna-tools: `cd hosanna-tools && npm run build`
- Restart editor to spawn new MCP process

#### "No connected apps"
- App not running or `remoteDebug.isEnabled: false`
- Wrong IP in `debug-flags.dev.json`
- Debug proxy not running: `hst run:debugger`

#### "health() fails or times out"
- Debug proxy not running: `hst run:debugger`
- Check proxy is on port 59150: `curl http://localhost:59150/connected-apps`

#### "Tools return null for focus/state data"
- Response parsing issue in hosanna-tools
- Rebuild: `cd hosanna-tools && npm run build`
- Check `parseResponseMessage()` is being used

#### "Device not configured"
- Call `configure_roku_device()` with device IP
- For screenshots, include dev password

#### "Telnet connection timeout"
- Device not reachable (check IP, firewall)
- Device not in developer mode
- Port 8085 blocked

#### Quick Diagnostic Commands

```bash
# Check debug proxy
curl http://localhost:59150/connected-apps

# Check MCP process
ps aux | grep hosanna-mcp

# Test tools via HTTP (bypass MCP)
curl http://localhost:59150/tools/health
curl "http://localhost:59150/tools/get_state?appId=example"
```

### MCP Quick Reference Card

```text
┌─────────────────────────────────────────────────────────────┐
│                    MCP QUICK REFERENCE                       │
├─────────────────────────────────────────────────────────────┤
│ STARTUP                                                      │
│   health()                    → Check connectivity           │
│   get_state()                 → Focus + context + CV         │
├─────────────────────────────────────────────────────────────┤
│ NAVIGATION                                                   │
│   drive({ keys: ["Down"] })   → Send keys + capture state    │
│   go_to({ target: "Movies" }) → Navigate to target           │
│   check({ type: "focus", expected: "id" }) → Verify focus    │
├─────────────────────────────────────────────────────────────┤
│ DEBUGGING                                                    │
│   diff_state({ keys: [...], watch_hids: [...] })             │
│       → Compare state before/after - shows what changed      │
│   diff_state({ keys: [...], timeline: true })                │
│       → Capture state after EACH key (see Timeline section)  │
│   trace_handlers({ watch_hids: [...], keys: [...] })         │
│       → Trace event handler execution (see Handler Tracing)  │
│   drive({ ..., capture_logs: true }) → Capture console logs  │
│   drive({ ..., check_errors: true }) → Check view errors     │
│   logs({ action: "analyze" }) → AI error summary             │
│                                                              │
│ HANDLER TRACING (event handler debugging)                    │
│   trace_handlers({ watch_hids, keys, handlers })             │
│       → Shows event.view vs event.focusTarget                │
│       → Tracks getSubView calls and property changes         │
│       → Reveals parent handlers overriding child handlers    │
│                                                              │
│ TIMELINE TOOLS (CollectionView debugging)                    │
│   MCP: diff_state with timeline: true → JSON output          │
│   Terminal: npx tsx cv-timeline.ts → Formatted tables        │
├─────────────────────────────────────────────────────────────┤
│ RECORDING                                                    │
│   start_test_recording({ name: "..." })                      │
│   record_step({ action_type: "key", key: "Down" })           │
│   stop_test_recording()                                      │
│   replay_test_recording({ recording_id: "rec_..." })         │
├─────────────────────────────────────────────────────────────┤
│ CONFIGURATION                                                │
│   debug-flags.dev.json: mcp.isEnabled = true/false           │
│   .claude/mcp.json or .cursor/mcp.json for project config    │
│   HOSANNA_MCP_ENABLED=true/false env var override            │
└─────────────────────────────────────────────────────────────┘
```
