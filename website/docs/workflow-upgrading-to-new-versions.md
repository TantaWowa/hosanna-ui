---
sidebar_position: 1
id: workflow-upgrading-to-new-versions
title: Upgrading versions
description: Upgrade framework, tools and compiler dependencies through the application manifest and lockfile.
---

# Upgrading versions

The application's `package.json` and `package-lock.json` select the framework,
tools, linter and compiler. Their versions are independent. Restore a reviewed
application commit and run `npm ci` to reproduce its toolchain.

## Migrate an older application first

If the app uses Git or Keygen framework downloads, shared or embedded source
modes, or an old SDK directory, follow [Framework installation with npm](./workflow-sdk-source-distribution.md#migrate-an-existing-application).
Preserve local framework edits before migration and stop using retired install scripts.

For an old compiler installation, add `@tantawowa/hsc` as an npm development
dependency. Remove compiler-key secrets and activation commands from setup and
CI. The npm lockfile selects the compiler version. If the app uses
[hosted Solid](./solid.md#register-the-entry), keep its `solid-entry` setting
in `hosanna.json` for the generator.

## Upgrade npm packages

Choose the releases to adopt, then save exact versions in the application.
For a hosted Solid screen, [upgrade the extension and its peers together](./solid-migration.md#add-one-screen-to-an-existing-hosanna-app).
For other apps, these commands select SDK 2.8.1, Tools 5.4.4, ESLint plugin 2.2.0
and compiler 2.4.2.

```bash
npm install --save-dev --save-exact --include=optional @tantawowa/hosanna-ui@2.8.1 @tantawowa/hosanna-tools@5.4.4 @tantawowa/hosanna-eslint-plugin@2.2.0 @tantawowa/hsc@2.4.2
npx hst sdk:install
npx hst doctor
npm ls @tantawowa/hosanna-ui @tantawowa/hosanna-tools @tantawowa/hosanna-eslint-plugin @tantawowa/hsc
```

Review release notes before adopting newer versions. `--save-exact` records each
version in the app manifest. Apps using
Vitest must satisfy Tools 5's peer range, `>=3.2.0 <5`.

Run the application's generation, lint, tests, browser build and Roku build.
Remove development-only `file:` overrides before releasing an application.
Commit the manifest, lockfile and any reviewed migration changes together.

A fresh checkout should work with:

```bash
npm ci
npm run setup
npx hst doctor
```

Use `npx hst sdk:install` if the application does not define a `setup` script.

## Check the UI 2.8.1 update

Test a collection that reuses cells. Scroll in both directions, move focus
between rows and check that the translated position updates when a cell
is reused. This patch reduces repeated work in bindings, cell positioning
and fragment layout.

## Check view IDs and fragment callbacks in UI 2.8.0

Run lint with type information before upgrading a screen. The recommended
ESLint 2.2.0 rules catch two patterns that can fail after a view is reused.

- Give each child in one `getViews()` tree a unique ID, including children
  of nested groups. Update the matching `subView` lookups when renaming a child.
- Register named fragment callbacks as module functions. Read the current
  host and data from the callback arguments so a pooled fragment cannot
  retain an old screen.

See [view lifetime checks](./tools-linter-and-diagnostics.md#view-lifetime-checks)
for the rule names. Exercise the screen again after leaving it and returning.

## Check style updates in UI 2.7.0

Review calls to `AppConfig.set(key, value)` that use the default merge
behavior or pass `true`. Earlier JavaScript builds could keep an existing
style object when `value` was `null`. The setter now assigns that explicit
`null`. Passing `undefined` still clears the entry, so `get` can use its
fallback. A nested `null` in a style patch replaces only that field.

Roku represents both top-level values as `invalid`. To keep the existing
style when an input is absent, skip the setter. To clear the style on
both targets, pass `undefined`.

## Check a 2.4.2 migration

A host built with HSC 2.4.2 can call `hs_toStringNumeric` and
`hs_toStringText`. Update `hs_bridge_core.brs` in every scope that
loads the new code. This also picks up the helpers introduced in 2.4.1
for optional fields and `value || 0`.

If you ship a host app and [code libraries](./native-development-roku-code-libraries.md#compatibility-rules),
rebuild them together. Generated code using explicit receivers or registered
method tables requires core ABI 2.

1. Run `npx hsc --version` and build the app with its usual Roku profile.
   Keep the existing diagnostic settings. For HS-1163,
   [narrow a dynamic value](./tools-compiler-language.md#narrow-dynamic-inputs)
   at its boundary. For HS-1089, check whether a file filter excludes a
   module the installed SDK imports.
2. Save the generated files and the log outside the app. An unchanged build
   that skips compilation prints no diagnostic block. For a comparison,
   use a build that compiled the app, then run the same project with
   `--clearCache` and compare the BrightScript, XML, maps and diagnostics.
   See [incremental builds](./tools-compiler-incremental.md) for cache
   eligibility and failed-build cleanup.
3. Exercise code that depends on callback scope, indexed calls or
   [method receivers](./tools-compiler-language.md#method-receivers).
   A borrowed zero-argument method from an external BrightScript file
   may need an explicit receiver parameter. Test cancellation callbacks
   as well as library initialization.
4. Check mapped source locations after long literals and conditions on
   typed objects. HSC can compare a known reference directly with
   `invalid`. This can move columns in the generated BrightScript.
   Iterating a dictionary of nodes also stops producing the false
   [HS-1122 warning](./tools-linter-and-diagnostics.md#iterating-nodes-and-dictionaries).

### Update an existing starter

Installing Tools leaves your app's source files in place. If an older
`src/app/roku/HosannaApp.ts` reports HS-1163 on `this.app` or `this.top`,
declare the SceneGraph receiver on each callback. For example, the starter's
tick callback needs only the clock on the app.

```ts
function hs_app_tick(this: { app: { tick(delta: number): void } }) {
  this.app.tick(16);
}
```

HSC emits `hs_app_tick()` with no arguments and calls `m.app.tick(16)`.
Keep any actual event arguments after the typed `this`. For initialization,
type `top` as `IHosannaScene` and `app` as your app class. Remove obsolete
TypeScript suppressions once the receiver is typed.

For errors in `src-generated/runtime/solid/`, check that Tools 5.4.4 and
Solid 0.1.1 are installed together, then run `npm run generate`. The generator
keeps the types of installed hooks, task controls and cell methods. Make
any remaining type corrections in the original screen or extension source.

## Upgrade only the compiler

Changing the framework or Tools version does not change the compiler dependency.
Select it explicitly through npm:

```bash
npm install --save-dev --save-exact --include=optional @tantawowa/hsc@2.4.2
npx hsc --version
npx hst compiler:status
```

With Tools 5.1.1 or newer, `npx hst compiler:install 2.4.2` also saves the selected
compiler dependency and updates the lockfile. `npx hst compiler:install` without
a version, or `npx hst doctor --fix`, repairs the selected installation rather
than upgrading it.

Validate Roku output before committing a compiler upgrade. See
[Compiler and tool setup](./environment-setup-transpiler-license-and-tool-setup.md)
for host support and migration from a legacy compiler pin.

## Reproduce or roll back a release

Restore the reviewed application commit containing `package.json` and
`package-lock.json`, then run `npm ci` and the application's setup script.
The lockfile restores the compiler along with the other packages. Keep generated
SDK links, local backups and installed dependencies out of Git.
