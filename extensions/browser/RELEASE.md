# Monorepo releases

The repository root owns versioning, validation, package-prefixed Git tags,
and release workflows. This package retains its identity and its own lockfile.

From this directory, preview a release with:

```bash
npm run release -- patch --dry-run
```

`npm run release` delegates to `../../scripts/monorepo-release.mjs`. Real
publication runs only through the root trusted release workflow. A local
preview never publishes to a store or changes repository visibility.

## Build an installable artifact

```bash
npm ci
npm run lint
npm run build
npm test
npm run package
```

The artifact is `extension.zip`, containing only the built `dist/` extension.
Override the destination with
`npm run package -- --out /absolute/path/extension.zip`.
The release runner invokes `node scripts/sync-manifest-version.js` after
versioning and before building. Packaging rejects a stale built manifest.

The trusted workflow can upload the verified file using
`npm run publish:artifact -- /absolute/path/extension.zip`. Store credentials
are supplied through its protected environment.

- Chrome: `CHROME_EXTENSION_ID`, `CHROME_PUBLISHER_ID`, `CHROME_CLIENT_ID`, `CHROME_CLIENT_SECRET`,
  and `CHROME_REFRESH_TOKEN`.
- Edge: `EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID`, and `EDGE_API_KEY`.

A configured store requires its complete credential set. All selected stores
are checked before the first upload. No configured store or a failed upload
produces a failed publication step.

Chrome uses [Web Store API V2](https://developer.chrome.com/docs/webstore/using-api).
Find the publisher ID under **Publisher > Settings** in the Chrome Web Store
Developer Dashboard. The adapter uploads the exact validated ZIP, waits for
asynchronous upload validation, then submits it for publication. Requests and
upload polling have time limits. `PENDING_REVIEW` means the submission was
accepted; the release job does not wait for human store review.

The Edge upload retains the Partner Center API-key authentication flow.
Store approval remains separate from submitting an archive for either store.
