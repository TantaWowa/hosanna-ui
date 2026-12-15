# Changelog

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




