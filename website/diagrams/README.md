# Generated Diagrams

`diagrams/manifest.mjs` is the single editable authority for documentation
diagrams. Every entry records its published path, embedding documents,
verification sources, reviewer, date, and source revision.

The local renderer produces three committed SVGs per entry:

- `<name>.light.svg`
- `<name>.dark.svg`
- `<name>.svg` as the dark/default direct-link fallback

Docusaurus selects the light or dark variant from a Markdown image reference
that carries the output's stable identity marker:

```md
![Contextual description](/img/diagrams/example.svg "diagram:example")
```

The theme component removes the marker before rendering, so it does not become
a browser tooltip. Do not edit files under `static/img/diagrams` by hand.

## Visual Grammar

- `flow`: ordered stages and decision summaries;
- `lanes`: parallel owners, platforms, or lifecycle paths;
- `sequence`: time-ordered messages between named participants;
- `hierarchy`: ownership, containment, and implementation branches;
- `matrix`: exact cross-lane or lifecycle comparisons;
- `constraint`: spatial fragment-constraint examples.

All renderers share the same Sora typography, Hosanna light/dark tokens,
arrowheads, node roles, spacing, title treatment, and accessible metadata.
Color reinforces labels but never carries meaning on its own.

Sequence arrows use shape and line style as well as labels: solid with a filled
arrowhead is synchronous, solid with an open arrowhead is asynchronous, and
dashed with an open arrowhead is a return.

## Commands

```bash
npm run diagrams
npm run diagrams:check
npm run diagrams:validate
npm run diagrams:verify-sources
```

Generation renders into a temporary sibling directory, validates the complete
set, and swaps it into place only after every output succeeds. `--check`
re-renders without changing published files and fails when source and output
drift, a manifest path is stale, an SVG lacks accessibility metadata, a
documentation reference is undeclared, or a declared output is orphaned.
`diagrams:verify-sources` additionally requires every adjacent verification
checkout, resolves each diagram's recorded revision independently, and reads
every declared source from that exact commit. A single checkout can therefore
verify diagrams reviewed at different revisions, provided its Git object store
contains those commits. Framework pins read the parent monorepo, or the explicit
`HOSANNA_UI_SOURCE_ROOT`. Set `DIAGRAM_SOURCE_ROOT` to the directory containing
the historical external verification checkouts.

Tooling and browser extension references use the package identities
`hosanna-ui/packages/tools` and `hosanna-ui/extensions/browser`. Each has its
own recorded monorepo revision, while both read repository-relative paths from
the same `hosanna-ui` checkout. Historical framework pins remain independent.
CI no longer checks out the archived tooling or browser extension repositories.

CI verifies the framework, tools and browser extension pins from its full
monorepo checkout. It also checks the manifest, references, accessibility and
generated output drift. Historical external source checkouts are optional in
normal CI and reported when unavailable; `--require-sources` still fails if
any declared source or pinned revision is unavailable. No cross-repository
private-source token is required for publishing the website.

The production build checks the compiled pages as well: every declared embed
must contain both themed variants, no page may fall back to a single-theme
asset, and built alt text must remain nonempty and free of encoded-entity text.

## Source review history

The 2026-11-13 npm distribution review updates the first-app lifecycle and SDK
distribution diagrams for framework SDK 2, Tools 5, and Apache-2.0. npm owns the
application version and lockfile; `hst sdk:install` connects the installed
package to the existing application source paths. Local framework development
uses npm `file:` or link packages. The compiler npm migration updates these two
diagrams to show public executable downloads without license keys. The published
compiler binary uses its packaged license; the compiler is proprietary. Their recorded
source revisions retain the framework distribution baseline until the compiler
installer migration is committed and reviewed for a new pin.

Tooling and browser extension verification sources now point into the private
monorepo at `93c5440d183381bf275c2778047c7aab49b6165a`. Other diagram content and
historical runtime, game, sample and compiler pins remain unchanged.

The 2026-10-06 Roku cleanup updates the runtime and delivery diagrams against
the public `hosanna-ui` and samples working trees. That framework checkout has
no source commit yet. Existing `sourceVersion` and `lastVerified` values retain
the historical pinned baseline; they do not identify a released commit that
contains this cleanup. Re-pin affected diagrams when the cleaned framework is
committed. The strict source verifier still reads every declared file from its
recorded Git revision and has not been relaxed to accept working-tree files.

The reviewed changes cover fragment computed inputs, application startup,
shape and font rendering, safe-area content bounds, control renderers, video
playback, runtime configuration, first-app delivery, and regression transports.
