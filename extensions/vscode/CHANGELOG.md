# Changelog

## [1.10.7] - 2026-02-20

### Added
- Introduced "Reload Source Maps" command to refresh mappings after builds without restarting the extension.

### Changed
- Enhanced `loadSourceMaps` to support forced reloading of source maps.
- Implemented logic to automatically reload source maps when the corresponding map file has been updated on disk.
- Improved `cleanupSourceMaps` to manage workspace folder state more effectively.

## [1.10.6] - 2026-02-18

### Added
- Added "Go to Symbol in JSON" command with Quick Pick interface for navigating to symbols in JSON files.

### Changed
- Enhanced `JsonPropertySymbolProvider` with improved symbol retrieval and caching.
- Increased maximum symbol limit for document symbols to improve performance with larger files.

## [1.10.5] - 2026-02-13

### Changed
- Streamlined source path matching and error handling in `getRokuPosition` function for more reliable source map resolution.

## [1.10.4] - 2026-02-09

### Fixed
- Fixed source-map module resolution issue when installing extension from VSIX package.
- Restored proper bundling configuration to match 1.9.0 behavior, ensuring all code is bundled into `extension.js`.
- Fixed packaging to include `node_modules` dependencies in VSIX (removed `--no-dependencies` flag that was preventing dependencies from being included).

### Changed
- Updated esbuild configuration to include `jsonc-parser` in external dependencies list (matching 1.9.0 configuration).
- Restored `sourceMapUtils.ts` to use simple `require('source-map')` approach that works correctly when bundled.

## [1.10.0] - 2026-02-09

### Added
- Implemented `JsonParseCache` for optimized asynchronous JSON parsing and completion handling in large files.
- Added configurable performance settings under `vsc-hosanna-ui.performance`:
  - `enableLargeFileOptimizations`: Master switch to enable/disable all optimizations (default: `true`)
  - `maxLinesForCompletions`: Maximum lines before completions are disabled (default: `10000`)
  - `maxFileSizeForCompletions`: Maximum file size in MB before completions are disabled (default: `10`)
  - `maxSymbolsForDocumentSymbols`: Maximum symbols before outline view returns empty to avoid blocking save (default: `2000`)
  - `maxFileSizeForParsing`: Maximum file size in MB before JSON parsing is skipped (default: `2`)

### Changed
- Made all completion and definition providers asynchronous to prevent blocking during typing and saving.
- Updated `StyleCompletionProvider`, `AppConfigCompletionProvider`, `StyleDefinitionProvider`, `JsonPropertyDefinitionProvider`, and `JsonPropertySymbolProvider` to use async parsing with debouncing and cancellation support.
- Improved document symbol provider to return empty array immediately for very large files to prevent blocking save operations.

### Fixed
- Fixed crashes and timeouts in large JSON files by implementing asynchronous, debounced, and interruptible parsing.
- Fixed test failures by adding cache pre-warming in test suites.
- Prevented resource leaks by properly cleaning up cache entries, timers, and pending parses when documents are closed.

## [1.9.0] - 2026-02-05

### Added
- Implemented `AppConfigCompletionProvider` for enhanced JSON completion with context detection for `appConfig` properties.
- Added empty string detection and improved context handling for property values in app config completions.
- Added JSON language filter for completion providers.

### Changed
- Improved path normalization logic in `AppConfigCompletionProvider` for better handling of absolute and relative paths.

## [1.8.0] - 2026-01-16

### Added
- Added support for style keys in expressions including ternary operators (`? :`), logical OR (`||`), and nullish coalescing (`??`).
- Enhanced `appConfig` handling for locale translations with improved subscription management.

## [1.7.0] - 2025-11-21

### Added
- Added completion support for `appConfig.get()` and `appConfig.translate()` methods with multiple prefix handling.
- Added template literal and `fontKey` support in completions.
- Added automated release process with GitHub Actions and `hosanna-release-tool`.
- Enhanced hover support for `appConfig.get()` with improved detection and color value detection.

### Changed
- Enhanced `appConfig.get()` and `appConfig.translate()` detection with improved regex patterns.
- Streamlined manual release workflow by removing source branch input and using `github.ref` instead.
- Renamed `sync-main-to-release` workflow to `update-main` for clarity.
- Standardized release branch naming convention from `releases/` to `release/` (singular).
- Updated `hosanna-release-tool` dependency to version 0.5.1.

### Fixed
- Fixed cursor-aware brace pattern detection for `{{...}}` in strings, improving completion and definition providers.
- Fixed source map loading issues by tracking workspace folder and correcting path storage order in `createSourceNodes`.
- Resolved source map path resolution inconsistencies to prevent stale mappings.
- Fixed workflow issues by creating PRs for sync operations instead of direct pushes.
- Fixed CI test status reporting to be conditional in summary.

### Documentation
- Added manual release workflow documentation.
- Updated version management documentation and removed obsolete scripts.

## [1.5.0] - 2025-10-23

### Added
- New view creation functionality in codegen with comprehensive tests.
- Comprehensive unit tests for core utilities including sourceMapUtils, styleKeyContext, viewUtils, and GeneratedStructDefinitionProvider.
- Compilation step in CI to ensure build works.

### Changed
- Reorganized test fixtures by moving test files to `test-fixtures/` and removing generated files from `src-generated/`.
- Updated vitest, tsconfig, and eslint configs to exclude `test-fixtures`.

### Fixed
- Fixed View export and base class imports in CodeGenerator by exporting View class, using `@hs-src` aliases, and correcting `findHosannaUiRoot`.
- Fixed extension launch in dev mode to wait for build completion with a new `watch-build` script and updated launch config.
- Corrected import paths and generated struct exports in codegen by removing `src/` prefix, adding export statements, and using `@hs-src` paths.
- Improved source map resolution and debugging with enhanced path matching in `getRokuPosition`, added logging, and enabled source maps in all build configurations.
- Resolved source map path resolution and debugger attachment issues by enabling source maps, fixing TypeScript annotations, handling symlinks, and adding detailed debugging logs.
- Fixed bugs in `computeNextSegments` logic during testing.

## [1.4.0] - 2025-10-10

### Added
- Support for semantic version keywords ('major', 'minor', 'patch') in the GitHub Actions release workflow for automatic version calculation.
- Custom Cursor commands for semantic commit message generation and structured pull request creation with conventional commit titles and formatted bodies.

### Changed
- Repositioned the 'Create release branch' step in the GitHub Actions release workflow to occur after version calculation for improved logical flow.
- Set 'minor' as the default version bump type in the GitHub Actions release workflow and pinned the workflow in VS Code settings for easier access.
- Removed local `release.mjs` script in favor of GitHub Actions-only releases.

### Fixed
- Added `fetch-tags: true` to the checkout step in the GitHub Actions release workflow to resolve changelog generation failures due to missing commits.

## [1.3.2] - 2025-10-10

### Added
- Custom Cursor commands for automated semantic commit message generation and structured pull request creation with conventional commit titles and formatted bodies. ([8a0e0e9](https://github.com/tantawowa/vsc-hosanna-ui/commit/8a0e0e93ed17504c3bfbf5b211a9489ad18ba41a))
- Support for 'major', 'minor', 'patch' version bump types in GitHub Actions release workflow, with automatic version calculation based on the current version. ([8aa093a](https://github.com/tantawowa/vsc-hosanna-ui/commit/8aa093a13e77ed58b78512bd87a96e493c4c9330))

### Changed
- Set 'minor' as the default version bump type in GitHub Actions release workflow and pinned the workflow in VS Code settings for easier access. ([f3127524](https://github.com/tantawowa/vsc-hosanna-ui/commit/f31275241be87850e7b5fc91fc9c6f47b6296d26))

### Removed
- Local `release.mjs` script, transitioning to GitHub Actions-only releases. ([8aa093a](https://github.com/tantawowa/vsc-hosanna-ui/commit/8aa093a13e77ed58b78512bd87a96e493c4c9330))

## [1.3.2] - 2025-10-07

### Added
- Added 'source-map' to external dependencies in esbuild configuration.
- Introduced `areSourceMapsLoaded` function to check the loading status of source maps.

### Changed
- Updated `loadSourceMaps` to conditionally display success message only when source maps are loaded.
- Simplified `getRokuPosition` logic for clearer and more efficient source path determination.
- Modified `setupFileWatcher` to accept full build paths directly and dynamically find the correct build folder path.
- Enhanced error logging for improved debugging of source map position resolution failures.
- Improved symlink resolution in source map utilities to address git-related issues.
- Updated `getOriginalPosition` and `getRokuPosition` to better handle source paths.
- Ensured `loadSourceMaps` is called only if source maps are not already loaded in the TranspiledCodeNavigator.

## [1.3.1] - 2025-10-06

### Added
- Added 'jsonc-parser' to external dependencies in esbuild configuration.
- Registered a definition provider for 'jsonc' language support in the extension.

### Changed
- Updated esbuild configuration to enhance extension support for JSONC.

### Removed
- Removed unused import from StyleDefinitionProvider for code cleanup.
- Eliminated console log statements in StyleSupport to reduce output noise.

## [1.3.0] - 2025-10-05

### Added
- Introduced `ai-changelog-generator` as a dependency for automated changelog generation.

### Changed
- Updated GitHub Actions workflow to replace `OPENAI_API_KEY` with `XAI_API_KEY` and removed redundant environment variable declaration in the changelog generation step.
- Refactored `HosannaDiagnostics` to simplify diagnostics handling by removing hardcoded BrightScript reserved words and associated checks, and updated `getDiagnostics` to return an empty array as linting is now handled externally.
- Updated `package.json` scripts for changelog generation to use the new `ai-changelog-generator` instead of the previous OpenAI SDK.
- Modified GitHub Actions workflow to integrate the updated changelog generation scripts for a streamlined release process.

## [1.2.0] - 2025-10-03

**BREAKING**
- Introduce `vsc-hosanna-ui.showWelcomeScreen` configuration option, affecting welcome screen visibility.

### Added
- Add welcome screen configuration option to control display upon installation or update.

### Changed
- Update `WelcomeProvider` to respect new configuration for showing the welcome screen.
- Modify welcome screen HTML to reflect user preferences.

## [1.0.0] - 2025-10-03

**BREAKING CHANGE:**
- Updated release workflow, affecting process and output generation.
- Refactored structure of definition providers, impacting navigation and resolution logic.

### Added
- Add embedded documentation panel and welcome features to UI extension.
- Introduce AssetDefinitionProvider for resolving asset paths in TypeScript and JSON.
- Add OpenAI package to project dependencies for utilizing API features.
- Add configurable style JSON path with auto-reload and file watching.
- Introduce new test cases for hover provider and style definition.

### Changed
- Enhance release workflow to include mode selection and Changelog generation.
- Refactor Button imports and add generated files.
- Improve style completion provider and hover functionality for segment-based completions.
- Update package.json and package-lock.json for dependency management and optional Rollup dependencies.
- Update hover provider to streamline text retrieval and enhance error handling.
- Enhance navigation for generated files and improve definition resolution.
- Refactor style completion provider with strict JSON rules and improved filtering.

### Fixed
- Refine hex color detection in hover provider to ensure consistent normalization of colors.
- Fix errors in range constructor and improve error handling for hover provider.

### Docs
- Update README and documentation for embedded documentation and workflow changes.
- Enhance documentation regarding new mode options in the release workflow.

### Build/CI
- Add GitHub Actions workflow for CI with linting and testing.
- Integrate Vitest for testing, replacing previous test framework.







