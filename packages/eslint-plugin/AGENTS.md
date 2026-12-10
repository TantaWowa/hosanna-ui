# ESLint plugin guidance

This package owns `@tantawowa/hosanna-eslint-plugin`, the ESLint rule package
used by Hosanna applications. Add editor and lint diagnostics here for
TypeScript patterns that should not reach the Roku compiler. Root `AGENTS.md`
also applies.

Run from this package directory before opening a pull request:

```sh
npm ci
npm run lint
npm run build
npm test
```

For lint rule changes affecting application code, validate the framework
consumer at `../..` using this built package and run the root lint command.
When generated BrightScript is affected, validate the appropriate proof in
root `rigs/` with its documented `hst run` command and use the
`pr-brightscript-map-check` skill. There is no root `roku:build` command.

Ownership, relative to this package:

- `../..` owns the framework and consumes this plugin.
- `../supported-apis` owns shared allowlists and diagnostic mappings.
- `../tools` owns `hst`, generation, debugger, and MCP tooling.
- `../../../hosanna-transpiler` is the separate proprietary compiler checkout.

When adding a corresponding compiler diagnostic, coordinate the mapping in
`../supported-apis/src/eslint-rule-to-hs-codes.ts` with the compiler owner.
Keep this package and the compiler on the same exact published metadata
version. Use a temporary local link only for integration validation; do not
replace the published dependency with a workspace or file dependency.

Releases use the monorepo command through `npm run release`; see `RELEASE.md`.
