# AGENTS.md

## Overview

This package owns the Hosanna UI browser extension used for debugger and developer tooling workflows. It is a frontend TypeScript/Vite project and does not compile application TypeScript to BrightScript.

## Commands

| Task | Command |
|------|---------|
| Dev server | `npm run dev` |
| Build | `npm run build` |
| Lint | `npm run lint` |
| Tests | `npx vitest run` |
| Specific test | `npx vitest run path/to/file.test.ts` |

## Pull request readiness workflow

When the user asks an agent to make, create, open, publish, or prepare a PR, the agent must first run the local validation sequence:

1. `npm run lint`
2. `npm run build`
3. `npx vitest run`

If any command fails, fix the issue or report the blocker before creating the PR.

This repo does not produce Roku BrightScript output, so `npm run roku:build` and the `pr-brightscript-map-check` skill are not part of the normal PR gate here. If a browser-extension change is paired with changes in the framework at `../..` that affect generated Roku output, validate the relevant host through the root repository guidance before opening the combined PR.

## Agent skills

### Triage labels

Use the shared five-state triage vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Use the repository's single-context domain docs. See `docs/agents/domain.md`.

## Monorepo integration

Run package commands from this directory. The root owns CI and release workflows;
`scripts/release.sh` delegates to the root release runner. Installs must not alter
root Git hooks. Framework and tool protocol sources live at `../../src` and
`../../packages/tools`.
