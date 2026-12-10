# Contributing to Hosanna UI

Hosanna UI runs on Roku. The browser emulator lets you exercise the same
framework API during development. Framework changes belong in `src/` and
small app-visible reproductions belong in `rigs/`.

Use the Node version in `.nvmrc`. To check a framework change from the root:

```sh
npm ci
npm run monorepo:bootstrap
npm run generate
npm run lint
npm test
```

For changes to an imported package or extension, use its ID from
`monorepo.json`. For example, to validate the browser extension:

```sh
node scripts/monorepo.mjs prepare browser
node scripts/monorepo.mjs check browser
node scripts/monorepo.mjs pack browser
```

In your pull request, describe the behavior change, how to reproduce it, and
the checks you ran. Credit any bundled third-party assets and include their
license terms. Contributions to the project's code use the [Apache License
2.0](LICENSE). See the [monorepo guide](docs/monorepo.md) for package ownership
and [SECURITY.md](SECURITY.md) for private reports.
