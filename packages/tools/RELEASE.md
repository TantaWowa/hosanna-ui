# Releasing Hosanna Tools

`@tantawowa/hosanna-tools` retains its package name and independent version.
Release orchestration now belongs to the Hosanna UI repository's
[`scripts/monorepo-release.mjs`](../../scripts/monorepo-release.mjs).
The package wrapper delegates to that command.

Preview a release from this directory:

```bash
npm run release -- patch --dry-run
npm run release -- minor --dry-run
npm run release -- major --dry-run
npm run release -- 4.0.1 --dry-run
```

Omitting `--dry-run` still previews the release. Publishing requires the central
trusted CI workflow, an exact approved main revision, and a clean checkout.
The old standalone `release-it` configuration and skip-validation flags are no
longer used. Existing changelog entries and old repository tags remain historical
records; new releases use package-scoped tags.

Configure this package's npm trusted publisher for the `TantaWowa/hosanna-ui` repository, `monorepo-release.yml` workflow,
and `monorepo-release` environment. That external configuration is a separate
maintainer action.

Package validation remains isolated:

```bash
npm ci
npm run lint
npm run build
npm test
npm pack --dry-run
```
