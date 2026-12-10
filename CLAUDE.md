# CLAUDE.md

## Project Overview

Hosanna UI is a TypeScript framework for Roku apps. Its browser runtime emulates Roku for development and testing; it is not another application target. Follow `AGENTS.md` for ownership and validation requirements.

Run the private proof app from `rigs/` with its app-owned commands.

## Commands

```bash
npm run generate               # Generates structs, types, reflection metadata
npm run generate:clean         # Removes generated files
npm run lint                   # ESLint
npm run lint:strict            # ESLint with HOSANNA_ESLINT_STRICT=1
npm test                       # Generate + run Vitest
npm run test:sanity            # Focused framework sanity suite
npm run test:perf              # Fragment constraint perf tests
```

No app launch/build scripts belong at the framework root. Use `packages/tools` for `hst` behavior and a host project for native Roku or browser-emulated Roku execution.

## Architecture

```
Host App          -> sample/app views, app config, launch assets
Framework Layer   -> views, controls, layout, state, animation
Bridge Layer      -> platform abstractions, SG API, IOC
```

## Key Source Modules

| Module | Purpose |
|--------|---------|
| `src/hosanna-ui/views/lib/BaseView.ts` | Base class for UI components |
| `src/hosanna-ui/lib/ViewManager.ts` | Layout invalidation, measurement, rendering lifecycle |
| `src/hosanna-ui/views/` | Component library |
| `src/hosanna-list/` | CollectionView/list framework |
| `src/hosanna-bridge-lib/` | Framework utilities, IOC, decorators, focus management |
| `src/hosanna-bridge-targets/` | Roku bridge and browser emulation |
| `src/hosanna-game/` | Reusable 2D/game runtime pieces |

## Toolchain Ownership

| Area | Owner |
|------|------|
| `hst`, generator, debugger, MCP | `packages/tools` |
| Compiler / `hsc` | Proprietary compiler distributed as `@tantawowa/hsc` on npm |
| ESLint rules | `packages/eslint-plugin` |
| Shared diagnostic mappings | `packages/supported-apis` |

If launch, build, compiler, or linter behavior needs to change, edit the owning package or separate compiler repository and validate through a host project.

## Code Conventions

- Never set state inside render cycles or animation ticks.
- Use `undefined` for absent optional values.
- Use `-1` for invalid indexes where BrightScript compatibility matters.
- Prefer `for const of` over `forEach` in device-relevant code.
- Preserve decorators and generated metadata contracts.
- Views compute state and set renderer fields; platform details stay behind bridge implementations.

## Testing

Tests use Vitest with jsdom. Test files live next to source as `*.test.ts`.

Mock platform-specific modules before importing framework code in tests:

```ts
import { mockPlatformModules } from '../lib/test-utils';
mockPlatformModules();
```

Use `prepareUITestEnv` from `src/hosanna-ui/lib/test-utils` for IoC wiring.

## Assets

`hosanna-ui` keeps only canonical framework assets. Sample-owned assets and game bundle content belong to their host applications.

## Agent skills

### Triage labels

Use the shared five-state triage vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Use the repository's single-context domain docs. See `docs/agents/domain.md`.
