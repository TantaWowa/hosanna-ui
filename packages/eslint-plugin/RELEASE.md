# Releasing @tantawowa/hosanna-eslint-plugin

This package keeps its npm name and independent version inside the
Hosanna UI monorepo. Its release entry point delegates to the root
`scripts/monorepo-release.mjs` command with the `eslint-plugin` package selector.

Preview from this package directory:

```sh
npm run release -- patch --dry-run
npm run release -- minor --dry-run
```

A version argument can also be `major` or an explicit `X.Y.Z`. Commands preview
by default. Publication requires an explicit `--publish` and the trusted
`monorepo-release.yml` workflow, running the approved source revision from
`main` in the `monorepo-release` environment. Package builds and tests must pass
before publication. The ESLint package also runs lint.

The root release command owns version changes, package-specific tags, and
publication checks. The former package-local release-it configuration and
release workflows are retired. Do not invoke the old repository's release
workflow for changes made here.

Trusted publishing uses repository `TantaWowa/hosanna-ui`, workflow
`monorepo-release.yml` and environment `monorepo-release`. After publication,
compare the npm package with the tagged release artifact and merge the
version update through the normal checks on `main`.
