# Agent notes

## Agent skills

### Triage labels

Use the shared five-state triage vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Use the repository's single-context domain docs. See `docs/agents/domain.md`.

## Monorepo integration

This package lives in `extensions/vscode`. Run `npm ci`, `npm run lint`,
`npm run build`, `npm test`, and `npm run package` from this directory.
The root owns CI and release workflows. `scripts/release.sh` delegates to the
root release runner; the compiler remains external.
