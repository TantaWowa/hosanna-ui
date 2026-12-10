# Diagram Follow-up Audit

## Scope

This inventory covers the current non-Collections documentation, the diagrams
it embeds, the non-Collections assets under `static/img/diagrams`, and the
editable files under `plantuml`.

Audit baseline:

- 204 non-Collections pages reviewed;
- 10 pages currently contain diagrams;
- 17 embeds reference 16 unique live assets;
- 31 non-Collections diagram assets exist: 16 live and 15 orphaned;
- all 49 Hosanna Game pages and all 10 testing pages currently have no diagrams;
- 18 pages contain text/ASCII structures that are strong conversion candidates.

Collections diagrams are deliberately excluded. Merge the separate Collections
audit into this plan before starting a site-wide diagram implementation pass.

Until the replacements below are made, the reviewed prose and current source
code—not the flagged diagrams—are the source of truth.

## Implementation Status

Implemented on 2026-07-25:

- 70 manifest-backed diagrams now cover Collections, delivery, tooling,
  debugging, testing, UI/runtime, AppConfig, and Hosanna Game topics;
- each diagram produces committed light, dark, and direct-link fallback SVGs,
  for 210 deterministic outputs embedded 114 times across 94 pages;
- the five P0 concepts and all live P1/P2 assets identified below were replaced,
  and the listed stale PlantUML sources and placeholder sample images were
  removed;
- `diagrams/manifest.mjs` records embedding pages, verification sources,
  reviewer, verification date, and source revisions;
- `npm run diagrams` renders atomically with one local, dependency-free visual
  grammar, while validation checks source paths and revisions, structure,
  contrast, constraint geometry, accessibility metadata, references, orphans,
  and generated drift;
- identity-marked Markdown image embeds select the matching light or dark SVG
  in the built Docusaurus site; the production build proves every embed has
  both variants, and CI validates against pinned adjacent source checkouts when
  its read-only private-repository token is configured.

The implementation uses a single declarative local SVG renderer for every
diagram genre instead of retaining PlantUML for class and sequence diagrams.
This keeps one editable authority, avoids the previous network dependency and
source/output divergence, and supports the spatial constraint illustrations
with the same tokens and validation path.

Priority:

- **P0** — a published diagram communicates an incorrect runtime, API, command,
  or ownership model.
- **P1** — a diagram is materially incomplete, misleading through omission, or
  needed to explain an important multi-stage workflow.
- **P2** — useful consistency, accessibility, or comprehension improvement.

## Published Diagrams That Need Correction

| Priority | Asset and current use | Problem | Follow-up |
| --- | --- | --- | --- |
| P0 | `devtools-debug-workflow.svg`, used by the DevTools and MCP overview pages | It names the removed `hst run:debugger` command, presents default/base ports 59150–59153 as fixed, and omits the Roku ECP screenshot/log side channel. Reusing it also makes the DevTools connection topology and an MCP agent workflow look like the same process. | Replace it with a DevTools topology using `hst debugger:start`, dynamically assigned per-app ports, and the actual target transports. Give the MCP overview its own `agent/editor → stdio → hosanna-mcp or hst mcp:start → management API/extension WebSocket → debugger proxy → target` diagram; retain `mcp-agent-debug-loop.svg` for the iterative inspect/act/check loop. |
| P0 | `runtime-config-device-flow.svg` | It conflates device preset/expression selection with host platform and runtime selection. It also omits the explicit AppConfig/build-config overlay precedence now described in the platform and build-config guides. | Redraw platform, expression, launch target, device preset, screen metrics, and config overlays as separate inputs with named outputs. |
| P0 | `views-subviews-children-sequence.svg` | It assigns reconciliation, style application, and parent wiring too broadly to `ViewBuilder`. It omits generated structs/factories, ID-based reconciliation, invalidation, and the real split between view and renderer work. | Replace with the exact state change → `getViews()` → generated struct/factory → reconciliation → mount/update → layout sequence. |
| P0 | `views-subviews-children-classes.svg` | It blurs `viewOwner`/`subViews` relationships with renderer parent/children relationships. | Redraw the view ownership graph separately from the renderer tree; show Roku rendering and the browser simulator's virtual SceneGraph. |
| P0 | `appconfig-fragment-pipeline.svg` | It presents one universal fragment lifecycle for `DynamicCell`, `FragmentView`, and headers. Source shows host-specific creation, status, data, callback, recycling, and pooling order. | Replace with a shared resolution stage followed by explicit host lanes and a lifecycle-order matrix. |
| P1 | `fragment-computed-flow.svg` | It does not distinguish computed-field targets from numeric constraint arguments and looks universally reactive. In source, a host must invoke `applyFragmentComputed`; layout changes do not automatically guarantee recomputation. | Show the supported input families, separate the two output paths, and show host-triggered recomputation. Retain its correct declaration-order/forward-reference warning. |
| P1 | `constraint-examples/{pin,fill-x,fill-y,inset,match-size,match-frame,aspect-ratio}.svg` | The complete seven-operation set is useful, but its dark 1200×520 presentation differs from every other live diagram and the five older SVGs lack embedded accessibility metadata. | Re-render the set with shared tokens, common dimensions, `<title>`/`<desc>`, and identical notation for source, target, edge, offset, and result. |
| P1 | `appconfig-style-resolution.svg` | It mixes the whole-file `$extendFile` load/merge stage with style-level `$extends`, `~`, locale, and `$RES$` resolution, then compresses runtime status overlays into the same lane. Its state list omits `FocusFootprint`, `Error`, and `FocusSelected`, and it does not show sparse-overlay semantics. | Split file selection/merge, style/reference resolution, and runtime status overlay into distinct stages. Show that absent overlay fields persist instead of resetting the whole style. |
| P2 | `mcp-agent-debug-loop.svg` | The loop is broadly current, but it has no editable source or provenance; it shows `drive()` but not `diff_state()`, reduces `health` to a generic check, and folds screenshots into logs/traces. | Retain the concept, show both state-driving choices, define health as proxy/app/WebSocket verification, and make screenshot capture explicit without freezing a fragile total tool count into the image. |
| P2 | `web-coordinate-mapping.svg` | The design-space → viewport → inverse input mapping is broadly correct, but “scale + offset” is underspecified and the asset has no editable source. | Show `x = (clientX - rect.left) * (designWidth / rect.width)` and the equivalent Y formula with independent X/Y scales. |

## Orphaned or Stale Assets

These non-Collections SVGs are no longer embedded by a documentation page. They
should not be reintroduced as-is.

| Asset group | Known issue | Disposition |
| --- | --- | --- |
| `app-architecture-injection.svg` / `.puml` | Uses an invented/generalized lookup instead of the documented `AppUtils.resolve` and decorator paths; it also fails to distinguish registration recipes from cached instances and platform differences in lazy injection. | Replace from the current initializer/container/decorator source, then link from the injection guide. |
| `app-architecture-observables.svg` / `.puml` | Invents an observer manager and batching. `HsObservable` owns per-field handlers and synchronously notifies them. | Replace from `HsObservable`/observer source or remove. |
| `app-architecture-actions.svg` / `.puml` | Invents an action queue, manager-owned state, and result callbacks. `ActionManager` synchronously validates and dispatches one current action; `HsAction` owns observable completion state. | Replace only if the action guide needs that exact sequence; otherwise delete. |
| `base-app-class.svg`, `base-app-launch-sequence.svg` and matching `.puml` files | Give `ViewManager` screen-mounting ownership, present action management as universally built in, and omit most of the current synchronous bootstrap and eight-stage asynchronous launch. | Replace with a current initializer → app construction → root view → renderer/input/debug lifecycle. |
| `focus-manager-classes.svg`, `focus-manager-sequence.svg` and matching `.puml` files | Present spatial fallback as generic `FocusManager` behavior. FocusManager bubbles `findNextFocusable`; geometric fallback belongs to `Group`, while H/V/Grid groups implement their own navigation. | Show exact `focusedView`, `HsInputEvent.preventDefault`, focused-parent bubbling, and `NextViewFocus` tokens; keep CollectionView focus separate. |
| `font-manager-sequence.svg`, `font-manager-uml.svg` and matching `.puml` files | Use nonexistent public APIs such as `registerFont()` and `getFont()`. Current entry points include `getFontWithKey` and `getSimpleLabelFontInfoWithKey`; the two assets are redundant. | Replace with one verified declaration → platform load/registration → lookup → view-use diagram. |
| `group-layout-model.svg` | Omits important current layout details and has no editable source. | Replace with a verified container/axis/spacing/alignment/layout-boundary model. |
| `hosanna-view-animator-sequence.svg` / `.puml` | Claims easing and cancelled callbacks. Current interpolation is linear and the callback runs only on natural completion. | Replace with the actual timer/update/completion behavior and an explicit limitations callout. |
| `viewjson-animator-sequence.svg` / `.puml` | Invents JSON parsing, view lookup, and generic completion events. The constructor receives concrete maps/value sets and directly interpolates fields. | Replace from current `ViewJsonAnimator` and samples. |
| `transition-flow.svg`, `transition-classes.svg`, `transition-api.svg` and matching `.puml` files | Use nonexistent `none/custom` and `start/cancel/complete` APIs, omit `SlideTransition`, treat `TransitionState` as a class instead of an enum, mix tab selection into aggregate transitions, and imply unconditional old-screen hibernation. Current execution uses `execute`. | Rebuild only after the current navigation/transition source is treated as authoritative. |

The `collectionview-*` SVG and PlantUML files are intentionally not classified
here.

## Missing Diagrams

### Getting started, configuration, and delivery

| Priority | Diagram | Intended pages |
| --- | --- | --- |
| P1 | First-app lifecycle: install → generate → browser simulator → Roku device → package | Getting Started, Setup, Running on Device |
| P1 | Build/config precedence: tracked base → local/secret overlay → generated runtime asset → application lookup | Build Config, White-label Apps, Packaging |
| P1 | Roku build artifacts and simulator development flow | Packaging and platform build guides |
| P1 | Regression architecture: Vitest/Playwright → HST launch/transport → target → reports/screenshots/video | Regression overview and architecture |
| P1 | Screenshot lifecycle: baseline → candidate → masks → diff → proof artifact | Regression images and reports |
| P1 | HST selectors/run config → build config/AppConfig → compiler → platform launch/deploy | Hosanna Tools and command reference |
| P1 | Exact six-layer JavaScript build-config merge and secrets boundary | JavaScript Build Config |
| P1 | SDK committed-source versus worktree-local override versus publishing lanes | SDK Source Distribution and Publishing |
| P1 | TypeScript → BrightScript/XML/runtime helpers/source maps | JavaScript Runtime Implementation; Transpiler |
| P1 | Async/await scheduler/continuation timeline and task-safe async function-pointer serialization | Async guides |
| P1 | Roku generated stack → source map → original TypeScript location | Roku Stack Source Maps |
| P1 | Signed package/deployment/store boundary | Packaging and CI |
| P2 | Performance diagnosis decision flow: view count, pooling, memory, layout, render, transport | Performance overview |
| P2 | Roku runtime and browser simulator responsibilities, including device deployment and application packaging | Platforms overview |
| P2 | Roku `ComponentLibrary` versus code-library build, initialization, versioning, and delivery | Roku native-development guides |

### UI, AppConfig, and runtime

| Priority | Diagram | Intended pages |
| --- | --- | --- |
| P1 | Fragment host lifecycle lanes for `DynamicCell`, `FragmentView`, and headers | Fragments; Callbacks and Lifecycle |
| P1 | Correct injection graph | Injection |
| P1 | Observable delivery/send-mode flow | Observable Objects |
| P1 | Core focus dispatch versus CollectionView focus | Focus Management |
| P1 | Current app launch/runtime ownership | Base App and Launch |
| P1 | Current `ViewAnimator`, `HosannaViewAnimator`, and `ViewJsonAnimator` responsibilities and limits | Animation guides |
| P1 | Main-thread → background task dispatch → completion/cancellation | Background Commands |
| P1 | Navigation stack/tab ownership paired with transition execution | Navigating Between Screens; Transitions |
| P1 | Fragment constraint compile → priority ordering → static/computed values → cache → two-pass layout | Fragment Constraints |
| P1 | Shape normalization → compilation → cache → platform masking | Shapes |
| P2 | Safe-area, screen, design-space, and content-frame relationship | Safe Areas |
| P2 | Group/HGroup/VGroup/GridGroup layout boundaries | Layout with Groups |
| P2 | Fixed control anatomy showing generated state, renderer, callbacks, focus, and AppConfig styling | Controls overview |
| P2 | Video ownership and transport boundaries for Roku and its browser simulator | Primitives/platform guides |

### Hosanna Game

| Priority | Diagram | Intended pages |
| --- | --- | --- |
| P1 | Raw service ticks → gameplay throttle → simulation/update hooks → render, including telemetry gates | Runtime Frame Loop; Level Scene Frame Hooks |
| P1 | Scene stack push/pop/replace, active update boundaries, and bottom-to-top rendering | Game and Scene Stack |
| P1 | Level load → ready transition → restart/exit lifecycle | Level Scene Lifecycle |
| P1 | Renderer prepare → render → conditional clear → compose | Rendering/layer guides |
| P1 | Tile-renderer decision tree, including sprite-pool versus ring-surface dynamic modes | Tiled and layer guides |
| P1 | Tiled prep → loader → world builder → layers/entities/decor/zones | Tiled and Levels section |
| P1 | Collision frame: logical update → collision sprite sync → checks/resolve → render sprite sync → render | Collisions |
| P1 | Asset manifest/gate/bitmap-cache lifecycle | Assets and Asset Gates |
| P1 | Fixed-capacity pool acquire → update → release → reuse | Sprites and Sprite Pools |
| P1 | Controller transport → selection slot → assignment/remap → gameplay → presentation | Controller pairing guides |
| P1 | Economy/inventory/store exactly-once fulfillment and persistence flow | Economy, Inventory, Store |
| P2 | Corrected reference-game architecture for Vertical Shooter, Hosanario, Hosanna Dungeon, and static-versus-ring diagnostics | Example guides |

The game guides previously used text-only flows that encoded stale throttle
placement, unconditional telemetry, cached-world Dungeon rendering, an
incorrect Hosanario entry path, and retired diagnostic dimensions. Those text
flows have been corrected; new visual versions should be generated from the
reviewed prose and source.

### Existing text flows to convert

The following 18 pages already contain ASCII flows, trees, or state sketches.
They are lower-risk starting points because reviewed prose already defines the
intended visual:

- `docs/debugging-remote-debugger-architecture.md`
- `docs/hosanna-game/architecture-scenes-and-frame-loop.md`
- `docs/hosanna-game/collisions.md`
- `docs/hosanna-game/example-hosanario.md`
- `docs/hosanna-game/example-vertical-shooter.md`
- `docs/hosanna-game/game-and-scene-stack.md`
- `docs/hosanna-game/layers-overview.md`
- `docs/hosanna-game/particles-and-effects.md`
- `docs/hosanna-game/performance-covenant.md`
- `docs/hosanna-game/runtime-frame-loop.md`
- `docs/hosanna-game/tiled-map-requirements.md`
- `docs/hosanna-game/vertical-shooter-reference.md`
- `docs/hosanna-game/world-builder-and-level-loading.md`
- `docs/testing/regression-testing/architecture.md`
- `docs/tools-mcp-debugger-overview.md`
- `docs/tools-roku-stack-source-maps.md`
- `docs/ui-and-interaction-handling-remote-control.md`
- `docs/ui-and-interaction-input-adapters.md`

### Stale sample images

`hosanna-samples-hosantris.png`, `hosanna-samples-mini-golf.png`, and
`hosanna-samples-rampage-city.png` are unused variants of the same old
block-character placeholder. They do not depict the current registry samples.
Do not reintroduce them; recapture current games with a recorded sample ID,
platform, command, and date, or remove them in the diagram/media cleanup.

## Consistency and Generation Problems

1. **Editable and published sources have diverged.** The matching `.puml` and
   `.svg` files are not equivalent representations. All 16 same-name
   non-Collections pairs drift on regeneration. Running
   `npm run generate-plantuml` today can overwrite curated SVGs with stale
   content.
2. **Thirteen non-Collections SVGs have no editable source.** This includes the
   AppConfig, fragment, constraint, debugger, MCP, runtime-config, group-layout,
   and web coordinate diagrams.
3. **The generator has no manifest.** It cannot prove which source owns an
   asset, which docs embed it, what code was verified, or whether an output is
   orphaned.
4. **Generation is non-atomic and network-dependent.** The script posts each
   PlantUML file to unpinned `kroki.io` and writes directly over the published
   SVG. A partial failure can leave a mixed-generation set, and neither the
   PlantUML nor Kroki version is recorded.
5. **Visual language is inconsistent.** The site mixes light 980-wide flow
   diagrams, dark 1200×520 constraint illustrations, different font scales,
   arrow meanings, box meanings, capitalization, and caption styles.
6. **Accessibility is inconsistent.** Most top-level SVGs include
   `<title>`/`<desc>`; the constraint illustrations do not. Markdown alt text
   ranges from descriptive to generic labels such as “Types and Relationships.”
7. **There is no freshness check.** Documentation validation confirms that an
   image exists, but not that it has editable source or still names real
   commands, symbols, states, and lifecycle order.

## Proposed Diagram Standard

1. Add a manifest that records, for every diagram:
   - stable asset ID and output path;
   - editable source path and renderer;
   - embedding docs;
   - source-code and sample files used for verification;
   - reviewer and last verified framework/tool version.
2. Use PlantUML for class and sequence diagrams because the repository already
   has that pipeline. Use a checked-in declarative SVG source/template only for
   spatial examples that PlantUML cannot express well. Do not keep two editable
   sources for the same output. Pin a local renderer or a Kroki/container
   version rather than calling an unversioned public service.
3. Define one shared responsive theme using Sora: canvas widths, readable
   minimum label sizes, light/dark behavior, semantic colors, node roles,
   arrowheads, spacing, captions, and callout styles.
4. Give every output a descriptive `<title>` and `<desc>`, and every embed
   contextual alt text. Do not put essential caveats only in color or line
   style.
5. Put exact commands, public symbols, and lifecycle names in diagrams only
   when the manifest names the source that verifies them. Prefer conceptual
   labels where exact totals or internal names change frequently. Standardize
   notation for optional/required, synchronous/asynchronous, default/dynamic,
   and current behavior/conceptual overview.
6. Make generation atomic: render to a temporary directory, validate every SVG,
   compare the complete declared output set, then replace published assets.
   Never overwrite hand-authored outputs implicitly.
7. Extend validation to fail on:
   - referenced assets without declared editable sources;
   - manifest outputs not referenced by a doc unless explicitly marked shared;
   - duplicate asset IDs;
   - missing accessibility metadata;
   - stale command/symbol deny-list matches;
   - output/source mismatches after regeneration;
   - stale manifest entries and unrecorded screenshots.

## Recommended Implementation Order

1. Replace the five P0 published concepts: debugger, runtime/config, view
   lifecycle/ownership, and fragment host pipeline.
2. Correct the live computed-value and constraint sets.
3. Rebuild the core launch, injection, observable, focus, layout, font, and
   animation visuals; delete their stale orphan assets in the same change.
4. Add the high-value getting-started, deployment, regression, and game
   diagrams.
5. Apply accessibility and visual normalization to the otherwise-correct MCP
   and web-coordinate diagrams.
6. Merge the independently reviewed Collections diagram backlog and run one
   final whole-site consistency pass.
