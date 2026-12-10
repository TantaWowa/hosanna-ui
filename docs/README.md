# Hosanna UI documentation

This folder contains **framework** documentation (UI, lists, transpiler, planning, etc.) and a dedicated set of guides for **remote debugging**, **MCP-driven inspection**, and **agent-style** workflows.

- [Build config](build-config.md) explains build/runtime config overlays, profiles, secrets, resolver commands, and the debug-flags API migration.
- [Roku long-lived memory contract](roku-memory-contract.md) defines Roku reference-counting rules, closure reuse, pool bounds, memory-pressure eviction, leak lint rules, Vitest cycle checks, and the Roku soak regression gate.
- [Shared Roku Component Libraries](roku-component-library.md) explains how to author, test, package, and distribute Hosanna-backed Roku component libraries.

## Agentic debugging and MCP (start here)

Use these when driving or inspecting a live app via the **hosanna-debugger** MCP server (Cursor, Claude Code, or any MCP client):

| Document | Purpose |
| -------- | ------- |
| [mcp-cloud-agent-setup.md](mcp-cloud-agent-setup.md) | **Start here** — Setting up MCP for Cursor Cloud Agents, local Cursor IDE, and Claude Code |
| [remote-debugger.md](remote-debugger.md) | Protocol, proxy ports, ergonomics, `GetCollectionView`, agent notes |
| [hosanna-debugging-guide.md](hosanna-debugging-guide.md) | Practical debugging flows |

The [full MCP command reference](../packages/tools/src/support-tools/mcp-server/README.md)
contains parameters, examples, use cases and CLI test commands. Its source lives
in `packages/tools` in this monorepo, which publishes `@tantawowa/hosanna-tools`.
Framework source archives exclude `packages/`; use the
[reference on GitHub](https://github.com/TantaWowa/hosanna-ui/blob/main/packages/tools/src/support-tools/mcp-server/README.md)
when reading an installed SDK's documentation.

## Sample MCP tool arguments

Use these as templates; replace `appId` and `_hid` values from `health` / `get_state` / `get_collection_view` on your session.

```json
{}
```
**Tool:** `health` — verify debugger and connected apps.

```json
{ "appId": "app" }
```
**Tool:** `get_state` — focused view, collection views, navigation context.

```json
{ "keys": ["Down", "Select"], "delay_ms": 300, "appId": "app" }
```
**Tool:** `drive` — send keys with before/after focus capture.

```json
{ "appId": "app" }
```
**Tool:** `get_collection_view` — all CollectionViews, rows, indices, cell payloads.

```json
{
  "keys": ["Down", "Down"],
  "timeline": true,
  "format": "markdown",
  "watch_hids": ["2187"],
  "appId": "app"
}
```
**Tool:** `diff_state` — state after each key; watch a specific CV or scroll view by `_hid`.

```json
{
  "keys": ["Right"],
  "watch_hids": ["506"],
  "properties": ["currentScrollPosition", "translation", "focusedIndices"],
  "appId": "app"
}
```
**Tool:** `diff_state` — before/after property diff on chosen views.

```json
{
  "watch_hids": ["1234"],
  "keys": ["Down"],
  "handlers": ["onFocusedChildChange"],
  "format": "markdown",
  "appId": "app"
}
```
**Tool:** `trace_handlers` — handler execution and property writes (requires `watch_hids`).

```json
{ "keys": ["Down", "Down"], "delay_ms": 300, "appId": "app" }
```
**Tool:** `trace_render` — state mutations and rebuild trace during keys.

## Framework documentation (other folders)

| Area | Location |
| ---- | -------- |
| Hosanna Game runtime | [hosanna-game-runtime.md](hosanna-game-runtime.md) |
| Hs2d purchases and game store | [hs2d-store.md](hs2d-store.md) |
| Platform expressions | [platform-expressions.md](platform-expressions.md) |
| UI components, lifecycle, async | [ui/](ui/) |
| Lists, CollectionView architecture (notebooks) | [list/](list/) |
| Transpiler | [transpiler/](transpiler/) |
| Bridge / SceneGraph | [bridge/](bridge/) |
| Shared Roku component libraries | [roku-component-library.md](roku-component-library.md) |
| Animation diagrams | [animation/](animation/) |
| Deeplinking | [deeplinkinng/](deeplinkinng/) |
| Sanity timing baselines | [testing/sanity-baselines.md](testing/sanity-baselines.md) |
| Misc reports | [reports/](reports/) |

Standalone topics at this level include e.g. `performance-tracking-plan.md`, `coding-standards.md`, and other `.md` files as present in the tree.
