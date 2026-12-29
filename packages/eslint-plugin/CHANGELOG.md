# Changelog

## 2.2.0

- Report duplicate static view IDs within a single `getViews()` tree.
- Report callbacks that capture a view when registering a fragment callback.
  Both checks use TypeScript type information and are enabled in the recommended preset.

## 2.1.3

- Match HSC 2.4.0 on `for...in` loops. HS-1122 warns when the loop can iterate SceneGraph node fields.
  A dictionary containing nodes iterates its keys, including when the dictionary has additional named properties.

## 2.1.2

- Align async callback and iteration checks with HSC 2.3.0.
- Allow supported `Object.is` calls and warn when `Number.EPSILON` can lose precision.
- Show how to enable the typed strict preset in ESLint flat config.

## 2.1.1

- Add the strict `no-unsafe-any-operation` check for HS-1163.

See [package releases](https://github.com/TantaWowa/hosanna-ui/releases?q=eslint-plugin)
for the complete monorepo release history. The following entries cover
the earlier standalone package.

## [1.47.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.46.0...v1.47.0) (2026-09-24)

## [1.46.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.45.0...v1.46.0) (2026-09-10)

## [1.45.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.44.0...v1.45.0) (2026-09-10)

### Features

* enforce Hosanna compiler directives and application contracts ([8d9a49f](https://github.com/TantaWowa/hosanna-lint/commit/8d9a49fb209796b0dcade61be723499189106690))

### Bug Fixes

* validate trusted releases without npm login preflight ([248b072](https://github.com/TantaWowa/hosanna-lint/commit/248b0728490888443a03229836c8f8fc7aec981f))

## [1.44.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.43.0...v1.44.0) (2026-07-22)

## [1.43.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.41.0...v1.43.0) (2026-07-07)

### Features

* add no-bare-optional-parameter-property rule ([03890b4](https://github.com/TantaWowa/hosanna-lint/commit/03890b4caefde39c62b59c32a089c552ebca3f16))
* add no-nullish-coalescing-bare-local-capture rule ([4ca737e](https://github.com/TantaWowa/hosanna-lint/commit/4ca737efe073aa63a8eed584a647080f711b1b30))
* add no-super-arg-closure-ctor-param-capture rule ([c599ef0](https://github.com/TantaWowa/hosanna-lint/commit/c599ef0aa0321f66de0cfb4f4e6f05471ca947ca))
* add no-ternary-bare-local-capture and extend ctor-param closure rule ([5a8e42b](https://github.com/TantaWowa/hosanna-lint/commit/5a8e42b82261e1d3733284319b924019f4367c61))
* wire compat-guard rules into recommended config and docs ([cd8e1b2](https://github.com/TantaWowa/hosanna-lint/commit/cd8e1b2b21a6ff738c51dfa35a87c9df7d7591c4))

## [1.42.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.41.0...v1.42.0) (2026-06-20)

## [1.41.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.40.0...v1.41.0) (2026-06-16)

### Added

- Added `no-array-method-in-hot-path` to warn on array iteration helpers such as `forEach`, `map`, `filter`, and `reduce` inside loop bodies or `@hotPath` functions. These lower to runtime helper calls on Roku; hot paths should use plain loops.
- Added `no-repeated-field-reads-in-loop` as an opt-in performance rule for hot-path code. It suggests hoisting repeated `this.<field>` reads out of loop bodies so Roku does not repeatedly pay associative-array lookup cost.
- Added `bitwise-operator-polyfill` (`HS-1126`) to warn when JavaScript bitwise operators lower through helper functions on Roku.
- Added `logical-compound-assignment-lowered` (`HS-1127`) to warn when `&&=`, `||=`, or `??=` lowers to an expanded conditional assignment.

### Changed

- Updated `no-unsupported-compound-assignment` to use shared supported-API metadata, allowing compound assignment forms the transpiler now lowers safely instead of blocking them in ESLint.
- Improved performance of type-aware comparison rules by sharing binary-comparison type helpers and caching repeated type lookups.
- Added `run` reserved-word test coverage.

### Fixed

- Removed the stale `no-object-prototype` rule and recommended-config entry. Direct `obj.hasOwnProperty(key)` is valid Hosanna input because the transpiler lowers it to `.doesExist(key)`; unsupported `Object.prototype` forms remain a compiler diagnostic concern.

## [1.40.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.39.0...v1.40.0) (2026-06-11)

### Features

* expand BrightScript reserved words + flag reserved class names ([#10](https://github.com/TantaWowa/hosanna-lint/issues/10)) ([0a469f4](https://github.com/TantaWowa/hosanna-lint/commit/0a469f4cd5c3a85cbe93d898ca166443b600f09d))
* no-hot-path-allocation — enforce zero allocation in [@hot](https://github.com/hot)Path functions ([#12](https://github.com/TantaWowa/hosanna-lint/issues/12)) ([ccb842a](https://github.com/TantaWowa/hosanna-lint/commit/ccb842a18ce92ff509abbc8776b548ecbf5f22d1))

## [1.39.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.38.0...v1.39.0) (2026-06-04)


### Added

- Added `no-top-level-runtime-in-no-module` (`HS-1133`) to reject top-level runtime statements in `hs:no-module` files before they emit invalid BrightScript file-scope code.
- Registered the new rule in the recommended Hosanna ESLint config and shared diagnostic mapping.

## [1.38.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.36.0...v1.38.0) (2026-05-08)

### Added

- Added `no-typeof-roku-global-functions` (`HS-1124`) to reject `typeof` guards around Roku global functions such as `GetGlobalAA`, `SetGlobalAA`, `CreateObject`, `GetPlatform`, and `WriteAsciiFile`.
- Registered the new rule in the recommended Hosanna ESLint config and documented its diagnostic mapping for compiler/linter parity.
- Added focused rule tests for direct globals, `globalThis`/`global` member access, alias patterns, and ordinary object-property false positives.

### Changed

- Updated `@tantawowa/hosanna-supported-apis` to `1.10.0` so lint diagnostics stay aligned with compiler diagnostic code mappings.
- Pinned ESLint parser/tooling versions used by the release build after a package update exposed stricter upstream typings in older rules.

## [1.36.0](https://github.com/TantaWowa/hosanna-lint/compare/v1.35.0...v1.36.0) (2026-04-21)

### Features

* add new ESLint rules for for...in usage ([3d5eaaf](https://github.com/TantaWowa/hosanna-lint/commit/3d5eaafa3c3f5c0b83f042d3ef9fd8d6f1df2989))
* add tests for no-for-in ESLint rules ([3befca9](https://github.com/TantaWowa/hosanna-lint/commit/3befca9568cfd91ffa8dbf2c3bed7a92ecf875c3))
* implement no-for-in-unsupported-rhs ESLint rule ([9336401](https://github.com/TantaWowa/hosanna-lint/commit/9336401a1145eb77efe8fda6aa9fcab539ff71a7))

## [1.35.0] - 2026-04-04

### Changed

- Migrated releases to release-it with `@release-it/conventional-changelog` and aligned peer dependency versions with `release-it` 19.
- Release scripts: npm 2FA supported via interactive OTP or `NPM_OTP`; `repository` metadata normalized for npm (`git+https://…`).
- Updated `@tantawowa/hosanna-supported-apis` to 1.8.0 and related ESLint rule changes (see git history since v1.30.0).

### Notes

- Automated changelog entries were empty for some releases because the **angular** preset omits `chore` commits, and several npm versions were published **without matching `v*` git tags**, so compare links fell back to `v1.30.0`. From **v1.35.0** onward, tags are present; future generated notes use `conventionalcommits` and include `chore` where relevant.

## [1.30.0] - 2026-03-28

### Added
- Introduced `no-unsigned-right-shift` rule to flag usage of the `>>>` operator (HS-1119).
- Added tests for the new rule, including suppression scenarios with `hs:disable-next-line`.
- Updated plugin configuration to include the new rule.

### Changed
- Updated release script to clarify npm 2FA one-time password usage in documentation.
- Removed automatic npm login check in release script and added manual authentication instructions.

## [1.29.0] - 2026-03-25

### Added
- New ESLint rule `no-any-unknown-equality-unsafe` to prevent strict equality checks with `any` or `unknown` types for safer code practices.
- Tests for the new rule to validate functionality and edge cases.

### Changed
- Updated package dependencies to version 1.6.0 for `@tantawowa/hosanna-supported-apis`.

### Fixed
- Updated `no-basic-type-binary-comparison` rule to flag object equality checks when `IHsIdentifiable` is absent.
- Modified test cases and rule logic to align with transpiler behavior for accurate type checking.

## [1.27.0] - 2026-03-25

### Added
- New `symbol-basic-support-roku` rule to warn against using `Symbol()` in Roku environments.

## [1.26.0] - 2026-03-24

### Added
- Introduced `no-ihs-identifiable-binary-comparison` rule to prevent direct comparisons of `IHsIdentifiable` values, improving type safety and diagnostics.
- Added new ESLint rules for mixed conditional compilation and mixed BRS node comparisons, with enhanced diagnostics and tests.
- Implemented additional ESLint rules for improved diagnostics, accompanied by corresponding test cases.

### Changed
- Updated `@tantawowa/hosanna-supported-apis` to version 1.3.0 and enhanced the `no-console-api` rule to support additional console methods.
- Adjusted `@tantawowa/hosanna-supported-apis` path to use a local package reference and updated version specification to allow minor updates.

### Fixed
- Enhanced `no-suboptimal-array-access` rule to clarify outermost type assertions, improve diagnostics, and added test cases for dynamic key access.

## [1.25.0] - 2026-03-23

### Added
- Added `@tantawowa/hosanna-supported-apis` as a dependency and updated rules to utilize its methods.
- Added documentation for shared metadata synchronization between `hosanna-lint` and `hosanna-compiler`.
- Introduced new rules: `no-closure-captures-variable-before-assignment` and `no-native-function-closure-or-variadic-invocation`, along with corresponding tests.

## [1.24.0] - 2026-03-09

### Changed
- Refactored `computed-property-in-object-literal` rule to emit warnings instead of errors, with updated tests.

## [1.23.0] - 2026-03-05

### Added
- Enhanced `no-ternary-iife-slow-path` rule with additional test cases for property references.
- Introduced `no-sgnode-equality-unsafe` rule with tests to warn against unsafe equality checks on SGNode instances.
- Added `no-ternary-iife-slow-path` and `no-nullish-coalescing-iife-slow-path` rules with corresponding tests.

### Fixed
- Removed unnecessary whitespace and improved type safety with explicit `any` annotations in utils.
- Updated type assertions and error handling in various rules for improved type safety.

## [1.22.0] - 2026-03-03

### Added
- New rule `no-sgn-node-mutation` to prevent direct mutation of `ISGNNode` properties, including accompanying tests.

### Fixed
- Updated test for `@res` resolution to use `process.chdir` for proper detection of temporary files.
- Corrected formatting or content issues in the changelog.

## [1.21.0] - 2026-02-28

### Added
- Rules: argument binding, basic type binary comparison, buffer API, crypto API, duplicate class names, find node method.

### Fixed
- Release script: use `sed` instead of `head -n -1` for macOS compatibility.

## [1.20.0] - 2026-02-26

### Added
- New rule `no-unsafe-number-parsing` with accompanying tests.

## [1.18.0] - 2026-02-21

### Added
- Linting for promise static functions.

## [1.17.1] - 2026-02-11

### Changed
- `no-json-stringify-space` from error to warning severity.

## [1.17.0] - 2026-02-11

### Added
- `no-json-stringify-space` rule to disallow the "space" parameter in `JSON.stringify` (not supported on Roku).
- `app-config-rows-cells-valid` rule to validate `rows` and `cells` in app.config.json.

## [1.16.0] - 2026-01-31

### Changed
- Updated `no-date-usage` rule to allow `new Date()` constructor and specific static methods converted by the transpiler, with improved tests and error messages.

## [1.15.0] - 2026-01-29

### Added
- `no-conditional-compilation-else` rule to disallow else clauses in conditional compilation statements.

## [1.14.0] - 2026-01-15

### Added
- Tests for `locale.*` prefix handling in app-config validation.
- `jsonPathExists` support for locale resolution in translations.

## [1.13.0] - 2026-01-15

### Added
- `no-this-in-non-arrow-closure` rule to disallow `this` in non-arrow function expressions that may become closures.

## [1.12.0] - 2025-12-18

### Added
- `no-uint8array-declaration` rule to warn against `Uint8Array` (maps to `roByteArray` in BrightScript).

## [1.11.0] - 2025-12-11

### Added
- New rule `no-unsupported-regex-flags` to warn about unsupported regex flags on Roku.

### Changed
- Enhanced `no-function-expression-on-anonymous-object` rule to report method shorthand syntax in addition to function expressions within anonymous objects.

## [1.10.0] - 2025-12-09

### Added
- `app-config-style-key-valid` rule to validate styleKey, fontKey, fontStyleKey, settingsKey, cellSettingsKey, loadingCellStyleKey in app.config.json.
- `app-config-get-valid` rule to validate `appConfig.get()` calls.
- Shared `app-config-loader` utility for loading/caching config.
- Rules to enforce `AsyncFunctionPointer` accepts only exported functions.
- Support for `@res` in `-fhd` resolution for `pkg:/` asset paths.
- Added `m` as reserved word in BrightScript (equivalent to 'this').

### Changed
- Enhanced release workflow branch creation logic.
- Refactored `app-config-json-valid` to use shared `app-config-loader`.

### Fixed
- `no-async-function-pointer-invalid-reference`: allow exported functions in class methods, improve scope resolution, update error messages.
- `app-config-style-key-valid`: validate direct font specifications in fontKey.
- `app-config-json-valid`: validate fontKey against valid Roku system font names.

## [1.9.0] - 2025-10-13

### Added
- `.cursor/commands/prepare-pr.md` for PR validation.

### Changed
- Renamed `no-computed-properties-in-objects` to `computed-property-in-object-literal`.

### Removed
- Unused npm scripts: `start`, `testFast`, `lint-ide`, `watch`.

## [1.8.0] - 2025-10-13

### Added
- `no-async-manager-commands-import` rule to enforce `AsyncManagerCommands` imports from `@hs-generated-async/AsyncManagerCommands` only, with autofix.

## [1.7.0] - 2025-10-13

### Fixed
- Import exception for `@hs-generated-async` to properly exclude package and sub-paths.

## [1.6.0] - 2025-10-13

### Added
- Exception for `@hs-generated-async` imports in `no-hosanna-generated-imports` rule.
- Pinned release workflow in GitHub Actions extension.

### Changed
- Set default version bump to `minor` in release workflow.

### Fixed
- TypeScript linting: proper ESLint `Variable` type, suppress expected errors in test samples, exclude samples from compilation.

## [1.5.0] - 2025-10-10

### Added
- `no-unary-on-illegal-type` rule to detect unary operators on illegal types.
- Release workflow: version bump types ('major', 'minor', 'patch') and specific semver versions.
- Cursor IDE command definitions.

### Changed
- Refactored rules to disable any type warnings for AST nodes.
- Improved type safety in rules with proper Node types.

### Fixed
- `no-unary-on-illegal-type`: traverse MemberExpression chains, scope-based type detection for MemberExpression scenarios.

## [1.4.0] - 2025-10-09

### Removed
- `no-enum-dereferencing` rule and associated tests.

## [1.3.0] - 2025-10-09

### Added
- Allow large numeric literals when explicitly typed as `roLongInteger`.
- Support reserved words as class members (e.g., `if`, `then`, `end`, `sub`).
- New rules: `no-export-aliasing`, `no-import-extensions`, union expressions, `no-isnan-emulated`, `Number.NaN` warning.
- Recommended ESLint configuration and manual setup options in README.
- Nodemon for development watch mode.

### Changed
- Refactored closure variable modification rule.
- `no-large-numeric-literals`: suggest fixes instead of reporting.
- `no-epsilon-usage` introduced an approximation that changed the JavaScript value. The autofix has since been removed.
- Refactored `no-computed-properties-in-objects`, `no-non-null-on-call-expression`, `no-nested-functions`.
- `no-reserved-words`: exclude `component`.

### Removed
- Removed `no-rest-operator`, `no-unsupported-spread-operator`, `no-argument-binding`, `no-delete-operator`.
- Removed deprecated `.eslintignore` in favor of ESLint 9+ `ignores`.

## [1.2.0] - 2025-10-04

### Added
- Rules: no-iife-usage, no-function-reference-outside-module, no-closure-variable-modification, no-ts-module-declarations.
- Rules: no-function-expression-on-anonymous-object, no-large-numeric-literals, no-rest-operator, no-delete-operator.
- Rules: no-argument-binding, no-epsilon-usage, no-non-null-on-call-expression, no-unsupported-array-methods, no-unsupported-string-methods.
- Vitest and ESLint configuration with tests for await, computed properties, console, date, inline classes, JSON imports.

### Changed
- VSCode ESLint settings to ignore test files and enhance code action on save.
- README with rule descriptions and recommended configurations.

## [1.1.2] - 2025-10-04

### Changed
- Enhanced README and tests for `hosanna-import-prefix` rule: clarify relative import handling, consistent `@hs-src/` prefix for absolute and relative imports.

## [1.1.0] - 2025-10-04

### Removed
- Removed `NPM_CONFIG_PROVENANCE` from npm publish command in CI workflow.

## [1.0.0] - 2025-10-04

### Added
- Initial release of @tantawowa/hosanna-eslint-plugin.
- Rules: `no-hosanna-generated-imports`, `hosanna-import-prefix`.
- TypeScript support, test suite, CI/CD pipeline.

## [0.2.0]

### Added
- `NPM_CONFIG_PROVENANCE` in CI workflow for package publishing security.

## [0.1.1]

### Changed
- Release automation.

## [0.1.0]

### Added
- Initial commit of @tantawowa/hosanna-eslint-plugin.

---

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
