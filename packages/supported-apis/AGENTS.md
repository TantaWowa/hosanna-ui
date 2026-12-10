# Supported API metadata guidance

This package owns shared supported-API metadata used by the separate
Roku compiler and `../eslint-plugin`. Root `AGENTS.md` also applies.
Keep both consumers on the same exact published version when changing an
allowlist or diagnostic mapping. Compiler source stays outside this monorepo,
usually at `../../../hosanna-transpiler` relative to this directory.

Run from this package directory before opening a pull request:

```sh
npm ci
npm run build
npm test
```

Validate metadata changes against the locally built `../eslint-plugin` and
coordinate compiler compatibility validation with its owner. Local integration
links must not replace the exact published metadata dependency in consumers.

Releases use the root monorepo release command through `npm run release`, as
documented in `RELEASE.md`. Importing this source does not authorize publication
or change npm trusted-publisher settings.
