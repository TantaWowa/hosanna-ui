# Changelog

## [2.8.1] - 2026-12-29

### Changed
- Update the packaged SDK instructions to install HSC 2.4.2
- Skip unused fragment layout cache keys and repeated focus scans on Roku
- Skip SceneGraph translation reads in DynamicCell.renderAt on Roku
- Share the simple fragment binding fast path between Roku and the browser emulator
- Skip redundant Effect writes when refreshing view fragments

## [2.8.0] - 2026-12-29

### Added
- Add ESLint rules to prevent duplicate sibling IDs and view capture inside fragment callbacks

### Changed
- Reduce repeated layout, focus, and event lookups in CollectionView for improved performance
- Optimize FontManager cache insertion and lookup costs on Roku
- Specialize horizontal direction comparisons in CollectionView
- Update framework, rigs, and starters to HSC 2.4.0, ESLint 2.1.3, and Tools 5.4.2
- Update installation, migration, and HSC 2.4.0 upgrade guides

### Fixed
- Fix rig view lifetimes, scroll ownership, and unsafe fragment callbacks
- Restore Poster placeholders on Instant Resume without stale bindings
- Read refreshed items correctly during synchronous cell binding in CollectionView
- Guard against duplicate sibling IDs and retained fragment callbacks during initial render

## [2.7.0] - 2026-12-27

### Added
- Hosanna SolidJS for Roku with hosted screens, navigation controllers, typed CollectionView shelves and grids, task resources, focus restoration, lifecycle hooks, and independent tab histories
- Expanded compiler handbook covering architecture, language workarounds, test evidence, diagrams, and measured results
- Support for reporting compiler bugs via `console.transpileError` and retiring workarounds
- Opt-in input-driven frame clock for Roku that hands off between Scene and Main during input
- Typed Solid TSX screen generation and extension installation for Hosanna projects
- ESLint rules for unsafe `any` operations, async callback alignment, and Object.is / Number.EPSILON parity on Roku

### Changed
- Updated compiler installation instructions in the packaged SDK guide
- Improved type definitions for Roku game audio, runtime dispatch, view collections, bridge services, and focus callbacks under HSC 2.3
- Kept Roku library command construction and rigs independent of UI runtime code
- Accelerated AppConfig style cache hits, bulk eviction, and recursive style resolution with CI timing budgets
- Aligned async lint diagnostics, Promise.race settlement order, and one-shot timer behavior with HSC expectations
- Updated SolidJS installation, runtime, and migration guides with measured limits and single-install paths for BrightScript and Hermes

### Fixed
- CollectionView focus jumps, division-by-zero on vertical holds, and stale poster bindings on system resume
- Browser idle callbacks leaking into Roku debugger commands
- FontManager render-thread `roFileSystem` usage and partial font availability after bundle changes
- PortPromise timeout measurement, Solid screen history on replacement, and HSC async iteration / Object.fromEntries compatibility
- Rig configuration typing, pool metadata, and debugger remote logging paths
- Preserve checked Solid values and forward rig resource promises when async is disabled

## [2.6.5] - 2026-12-21

### Added
- Add full SolidJS support for hosted Roku apps, including typed CollectionView shelves and grids, focus restoration across navigation and dialogs, declarative NavController and TabController histories, cancellable Task resources, screen lifecycle hooks with scoped timers, and page transitions.
- Add typed extension installation for SolidJS Roku apps and generate typed Solid TSX screens in opted-in projects.
- Add documentation and installation guides for SolidJS on Roku, including API reference, collections, focus, navigation, tasks, and both standalone and BaseApp workflows.
- Add opt-in Hermes developer builds with BrightScript Tasks and an input-driven Scene clock for Roku.
- Add typed row focus and re-entry policies for Solid collections.

### Changed
- Preserve view names and dialog content in production minified previews.
- Improve Hermes dialog layout, clipping reset, and font measurement on re-entry.
- Restore interrupted poster bindings and recover pooled Posters on Roku resume.
- Update API reference and runtime guides with Solid exports and frame clock details.

### Fixed
- Resolve focus loss, tab history, and Back navigation issues in hosted Solid screens.
- Fix empty overlays and missing controls in production previews and older Hermes builds.
- Correct PortPromise timeouts, render-thread roFileSystem access in FontManager, and stale Image bindings.
- Prevent collection clipping from hiding reused dialog groups and preserve selection across replacements.

## [2.6.4] - 2026-12-20

### Added
- Host SolidJS applications on Roku with CollectionView integration, typed screens, navigation histories, tabs, and cell rendering
- Opt-in Hermes developer builds using BrightScript Tasks on Roku
- Opt-in input-driven frame clock for Roku performance and input handling
- Documentation covering Solid on Roku, frame clocks, Hermes runtime, poster lifecycles, and related guides

### Changed
- Improve Roku font management to track availability per bundle directory and avoid render-thread roFileSystem access
- Enhance poster and image lifecycle handling on Roku to preserve bindings, recover pooled assets, and restore state on resume

### Fixed
- Restore interrupted poster bindings and cancel stale slide bindings on Roku suspend/resume
- Fix automatic reload and production preview in the Roku browser emulator
- Preserve Solid screen history, focus routing, and row focus during navigation and re-entry on Roku
- Resolve long timer deadlines and input clock handoff issues in the opt-in Roku clock

## [2.6.3] - 2026-12-15

### Fixed
- Fix transition cleanup during nested navigation pops

## [2.6.2] - 2026-12-14

### Fixed
- Restore initial focus styling for Roku controls

## [2.6.1] - 2026-12-12

### Fixed
- Redact auth credentials, tokens, OTPs, PINs, and OAuth fragments from framework logs, including multiline values and HTTP failure diagnostics.
- Restore pinned CollectionView headers after device wake.

### Changed
- Run focused PR browser checks with serial execution on GitHub-hosted runners and shard full nightly regressions.
- Update release workflows to support major framework releases and add protected authentication-only preflight checks.

The public history begins with the Roku framework, its browser emulator, Hosanna Tools, ESLint rules, API metadata, developer extensions and five project starters. The framework SDK is available on npm as [`@tantawowa/hosanna-ui`](https://www.npmjs.com/package/@tantawowa/hosanna-ui).

The proprietary, closed-source Roku compiler ships separately as `@tantawowa/hsc`. npm installs its platform binary without a license key.

## [2.6.0] - 2026-12-10

### Added
- Roku RTL Arabic text shaping and visual BiDi support
- ESLint rules to detect self-capturing closures, missing SceneGraph observer cleanup, WeakMap-to-Map conversions, and duplicate sibling IDs
- Memory optimization documentation and soak testing gate

### Changed
- Drain global closure pool on memory pressure and recycle bounded callbacks for improved Roku memory behavior
- Apply render arena lifecycle, `@reuseClosures`, and release wipe on BaseView

### Fixed
- Apply CollectionView `readingDirection` on mount, re-render on switch, and anchor short RTL rows
- Mirror logical pin margins and fillX spans in RTL layouts
- Break view, row, cell, and transition back-references on release to prevent leaks
- Clean up SceneGraph observers, poster retries, and pooled fragment textures

## [2.5.2] - 2026-12-05

### Added
- Support CollectionView Audio Guide labels

### Fixed
- Clear focus footprint on previous item during same-row jumpToRow and pointer focus in lists
- Force-exit Roku Instant Resume channels and clear launcher timeout timer
- Web keyboard focus/selector, Roku Instant Resume relaunch, and debugger close
- Restore Roku Audio Guide after Instant Resume
- Fix Roku Audio Guide speech event registration
- Fix Roku freeze when inserting collection items at a numeric index
- Keep Roku emulator tasks in the installed browser context after reload









