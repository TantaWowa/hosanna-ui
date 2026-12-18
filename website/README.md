# Hosanna UI documentation

This directory contains the Docusaurus site published at
https://tantawowa.github.io/hosanna-ui/:

- authored guides in `docs/`;
- a generated TypeDoc reference in `static/api/`;
- reviewed code snippets and their source fingerprints in the committed snapshot.

Hosanna UI supports Roku only. Browser tooling emulates Roku for development
and testing.

Framework APIs and tool commands come from the parent monorepo. Website
dependencies remain isolated in this directory and its own lockfile:

```text
hosanna-ui/
  src/
  packages/tools/
  website/
```

Run the commands below from `website/`. The API generator, validator and editor
aliases use the parent framework by default. Normal validation uses the committed snippet snapshot and its provenance.

The framework SDK uses Apache-2.0. The compiler ships separately through npm as `@tantawowa/hsc`. See the [licensing FAQ](docs/the-basics-pricing-and-licensing.md) for compiler terms by release and notices to include in a Roku app.

## Local development

Install dependencies and start Docusaurus:

```bash
npm ci
npm start
```

Prepare the framework metadata and API reference, then validate:

```bash
npm --prefix .. ci --ignore-scripts
npm --prefix .. run generate
npm run api:generate
npm run lint
npm run docs:validate
npm run typecheck
HOSANNA_DOCS_BASE_URL=/hosanna-ui/ npm run build
```

`docs:validate` checks front matter, internal links, snippet references, placeholder text, source paths, and generated API metadata. The production build also verifies that Docusaurus can resolve every page.

The defaults are `https://tantawowa.github.io` and `/hosanna-ui/`. Override
`HOSANNA_DOCS_URL` and `HOSANNA_DOCS_BASE_URL` for another deployment. The local
development server serves the same `/hosanna-ui/` base path.

## Editing guides

Pages live in `docs/` and navigation lives in `sidebars.ts`. Every navigable page must have:

- a stable `id`;
- a useful `title`;
- a one-sentence `description`;
- an entry in the appropriate sidebar category.

Examples and command references must be checked against current source before publication:

- framework APIs: `../src` or `HOSANNA_UI_SOURCE_ROOT`;
- application examples:
  `src/hosanna-ui-examples` inside `HOSANNA_SAMPLES_SOURCE_ROOT`;
- game examples:
  `src/hosanna-game-examples` inside the reviewed game sample checkout;
- HST commands: `node ../packages/tools/dist/cli.js --help` after
  building the tools package;
- compiler behavior: the installed npm binary (`npx hsc --help`) and an app built with that version.

Do not copy generated structs into guides. Show the authored `@view` class and describe generated state or struct types only where they help explain the contract.

## Source-backed snippets

The committed `SnippetViewer` entries record their source in `source-inputs.json`. To refresh the snapshot, point `HOSANNA_SAMPLES_SOURCE_ROOT` at that revision. The explicit
key-to-source mapping is in `scripts/snippet-sources.json`.

```bash
npm run generate-code-snippets
npm run snippets:verify-source
```

The generator fails if a referenced source, `@view` class, or documentation key
is missing. It writes `src/core/code-snippets.json` and
`scripts/snippet-provenance.json`, recording the reviewed source identity,
source file fingerprints, snapshot checksum and mappings checksum. Review both
files together. `snippets:verify-source` compares the source files with
that snapshot and its fingerprints.

Normal `docs:validate` checks the committed snapshot checksum, source identity,
mapping coverage and every published snippet reference within this checkout.

Use a snippet in MDX with:

```mdx
import SnippetViewer from '@site/src/components/shared/SnippetViewer';

<SnippetViewer dataKey="controls-button" />
```

Choose a focused rig that demonstrates the documented behavior. If no sample covers the behavior, add or improve the sample first instead of inventing a docs-only implementation.

## API reference

The API reference is generated from the curated modules under `src/shared`,
backed by the framework source selected above. To regenerate against the current
monorepo, install its locked dependencies and run its generation command before
generating TypeDoc here. `HOSANNA_UI_SOURCE_ROOT` can select another prepared
checkout explicitly.

```bash
npm run api:generate
```

The generator:

1. reads the current `hosanna-ui` package version;
2. runs TypeDoc with `tsconfig.typedoc.json`;
3. verifies the generated entry page and version;
4. replaces `static/api` only after generation succeeds.

TypeDoc comment warnings are reported during generation. TypeScript or entry-point errors fail the command and preserve the previous API output.

## Diagrams

Diagram specs live under `diagrams/`, and `diagrams/manifest.mjs` records each
asset's embedding pages and verification sources. `npm run diagrams` renders
light, dark, and fallback SVGs atomically into `static/img/diagrams`; never edit
those generated files by hand.

```bash
npm run diagrams
npm run diagrams:check
npm run diagrams:validate
npm run diagrams:verify-sources
```

The checks fail on source/output drift, unrecorded or orphaned assets, missing
accessibility metadata, generic alt text, stale deny-listed symbols, and
manifest/reference mismatches. The strict source check also verifies every
adjacent checkout and recorded revision. Normal CI verifies the parent monorepo
pins, generated diagrams and all page references using the committed inputs. Unavailable historical external sources are reported;
`diagrams:verify-sources` requires them all for a full audit. Embed a generated
asset with its stable identity marker:

```md
![Contextual description](/img/diagrams/example.svg "diagram:example")
```

See `diagrams/README.md` for the visual grammar and authoring contract.

### Generating the Roku API reference

`npm run api:generate` defaults to the parent monorepo. The generator rejects
frameworks that declare device targets beyond Roku and its browser emulator:

```sh
HOSANNA_DOCS_BASE_URL=/hosanna-ui/ npm run api:generate
```

Commit the generated API reference and snippets with the authored changes. The
root `website.yml` workflow regenerates API docs from its selected framework
revision before validation and publishes only `website/build`. The website
cannot publish framework npm packages or extensions.
