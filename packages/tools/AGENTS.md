# Agent notes (hosanna-tools)

## Hosanna toolchain map

Hosanna supports only native Roku and Roku emulated in a browser. This applies to every command, API, template, artifact, configuration, dependency and device path. Do not add other application platforms. Device Deck owns physical Roku reservations. Host operating-system utilities may support the Roku development workflow.

- The repository root (`../..`) consumes this package as `@tantawowa/hosanna-tools` / `hst` for generation, debugger, MCP setup, and local compiler installation workflows.
- Apps install the proprietary, closed-source compiler from npm as `@tantawowa/hsc`. Compiler changes belong with its maintainers.
- `../eslint-plugin` owns `@tantawowa/hosanna-eslint-plugin`; use that package locally when testing lint rule changes in the framework.
- `../supported-apis` owns shared lint/compiler HS diagnostic mappings and supported API metadata.

Do not duplicate compiler or linter policy in this package; route those changes to the owning package or compiler repository and use tools here only for generation/debugger/MCP workflows. Each imported package retains its own lockfile and isolated `npm ci` installation.

## Pull request readiness workflow

When the user asks an agent to make, create, open, publish, or prepare a PR, the agent must first run the local validation sequence:

1. `npm run lint`
2. `npm run build`
3. `npm test`

If any command fails, fix the issue or report the blocker before creating the PR.

For changes that affect `hst` generation, debugger/MCP workflows, local compiler installation, or Hosanna app project output, also validate the consumer path in the repository root or its `rigs/` app. Follow the root `AGENTS.md` validation commands; app-owned build/run commands run from `rigs/`. Use `pr-brightscript-map-check` when generated TypeScript or Roku output could change. Do this before committing, pushing, or opening the PR.

## MCP in Cursor

To use the Hosanna debugger MCP from Cursor, add a **Command** MCP server (Cursor **Settings → MCP → Add Custom MCP**, or **`.cursor/mcp.json`**):

- **Command:** `hosanna-mcp` (on `PATH`) **or** `npx` with **Arguments:** `-y`, `--package=@tantawowa/hosanna-tools`, `hosanna-mcp`
- **Environment (optional):** `HOSANNA_MANAGEMENT_PORT=59150`, `HOSANNA_EXTENSION_PORT=59153` (must match `hst debugger:start`)

Start the debugger explicitly with `hst debugger:start`, then start the relevant app with `hst dev:start`, `hst roku:run`, or `hst device:run`.

## Agent skills

### Triage labels

Use the shared five-state triage vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Use the repository's single-context domain docs. See `docs/agents/domain.md`.
