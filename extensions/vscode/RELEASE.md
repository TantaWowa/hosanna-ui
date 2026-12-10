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

The artifact is `dist/extension.vsix`. Override the destination with
`npm run package -- --out /absolute/path/extension.vsix`. Packaging uses the
version of `@vscode/vsce` pinned in this package's lockfile. The imported license notice is retained; completing the licensing review is a
separate public-release prerequisite.

The trusted workflow can publish the verified file using
`npm run publish:artifact -- /absolute/path/extension.vsix`, with `VSCE_PAT`
configured in its protected environment.
