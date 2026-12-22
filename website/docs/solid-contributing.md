---
id: solid-contributing
title: Contribute to Solid and Roku runtime support
description: Report a missing Roku SDK feature, isolate a clock or renderer issue, and test a fix in the Hosanna UI source checkout.
---

# Contribute to Solid and Roku runtime support

Solid support spans the TSX generator, the screen that hosts it and
the Roku runtime. To report a problem, find the smallest example that
shows where the behavior changes. You can do that in a starter app
before setting up a framework checkout.

- For a missing API or a bug, [report a gap](#report-a-gap) with the
  first failing step and the expected result.
- To share a hook across apps, [write an extension](./solid-extensions.md).
  For a built-in API, [change the package and its implementation](#add-a-hook-or-component).
- For a fix to the generator, renderer or clock, [find the owning code](#find-the-code-to-change)
  and [test the change](#test-a-change) in a Hosanna UI checkout.

## Report a gap

- **Standalone Solid.** Give the Roku SDK tag, example name or smallest
  anchor, and the [generation command](./solid-standalone.md#inspect-generation-without-packaging).
  Include relevant `requires` entries from `solid-project.json`, especially
  any starting with `unsupported:`.
- **Hosted Solid.** Start with the [counter](./solid.md#add-a-counter-to-baseapp).
  Include the failing import, TSX and host props. For navigation bugs,
  list the keys in order and the expected and actual focus after Back.
- **Runtime or timing.** Identify the [clock](./roku-runtimes.md) or
  [Hermes build](./roku-hermes.md). Try the same steps on the regular
  BrightScript build. Note whether a tap, hold, release or idle period
  changes the result.

Open a **Bug report** in the Hosanna UI issue tracker or
[contact the team](./thanks-contact-us.md). Include your framework, Tools
and HSC versions, source revision for a local build, and Roku model and OS
or browser version. Remove credentials and private app data. Follow
`SECURITY.md` for private vulnerability reports.

## Add a hook or component

For an app-specific package, [write an extension](./solid-extensions.md)
and test it in a fresh consumer. To propose a built-in addition to
`@tantawowa/hosanna-solid`, keep three parts together.

1. Export the public signature and supporting types from
   `packages/solid/index.d.ts` or a declaration file it exports.
   For JSX declarations, import the type from `@roku-sdk/solid/jsx-runtime`.
2. Add each value under `hosannaSolid.bindings` in
   `packages/solid/package.json`. Point it at the implementing module
   under `@hs-src/hosanna-solid/`. If the runtime export has a different
   name, append `#ExportName`, as in `controllers#SolidTab`. A type-only
   export needs no binding.
3. Implement the behavior in `src/hosanna-solid/` using the existing
   application, screen, focus and cleanup owners. Test it there and
   exercise generation through
   `packages/tools/src/generation/solid/extensions.test.ts`. Include an
   invalid input, disposal and an app with the extension disabled.

[Pack the local builds](./workflow-local-toolchain.md) and [test the same
screen on both runtimes](./roku-runtimes.md#switch-runtimes). Verify removal in a clean
app as well. If an example fails, provide its package names, enabled list,
first setup diagnostic and whether it also fails after a clean install.

## Find the code to change

| Symptom | Start in the Hosanna UI checkout |
| --- | --- |
| HST rejects a TSX import or emits the wrong TypeScript | `packages/tools/src/generation/solid/` for projects and hosted screens, `packages/tools/src/generation/solid.ts` for one anchor |
| Signals, cleanup, navigation or cells behave incorrectly | `src/hosanna-solid/` for the adapter and `src/hosanna-list/` for shared CollectionView behavior |
| A feature only fails in the browser emulator | `src/hosanna-bridge-targets/web/` for SceneGraph emulation |
| A frame or timer fails after idle | `src/hosanna-bridge-core/TimerService.ts` and the Roku bridge's `RokuMainLoopRunner.ts` and `RokuInputClock.ts` under `src/hosanna-bridge-targets/roku/` |
| Hermes staging or rendering fails | `packages/tools/src/run/hermes/` for packaging and `src/hosanna-bridge-targets/roku/hermes/` for the renderer |

For a new SDK import, test both the generated call and its behavior,
including disposal. Keep a test for unsupported inputs. If valid generated
TypeScript fails in HSC, reduce it to a compiler example for the separate
`@tantawowa/hsc` project. Generated files are overwritten on the next build.

## Test a change

Use the Node version in `.nvmrc`. From the repository root, prepare the
local toolchain and run the relevant tests.

```bash
npm ci
npm run monorepo:bootstrap
npm run generate
node scripts/monorepo.mjs prepare solid
node scripts/monorepo.mjs check solid
node scripts/monorepo.mjs pack solid

npx vitest run src/hosanna-solid
npx vitest run src/hosanna-bridge-core/TimerService.test.ts \
  src/hosanna-bridge-targets/roku/RokuInputClock.test.ts \
  src/hosanna-bridge-targets/roku/main-loop.test.ts
npx vitest run test/roku-hermes/renderer.test.mts
(cd packages/tools && npx vitest run src/generation/solid src/run/hermes)
```

The Solid checks compare public declarations with the bindings in both
the checkout and the installed SDK. When adding a new runtime export,
release the compatible SDK first and update the extension's peer range
and lockfile before publishing the extension.

After changing Tools, repeat bootstrap and generation to refresh the
installed copy. For a visible regression, put a small example using the
public API in `rigs/` and the automated steps in `test/rigs/integration/`.
For example, this emulator test checks that a late response from a
dismissed Solid screen leaves the reopened screen untouched.

```bash
npm --prefix test/rigs run test:journeys:web -- scenegraph/solid-tsx.test.ts
```

Verify device timing and Hermes behavior on Roku. Reserve shared hardware
through Device Deck first and release it even if a check fails.

Before opening a pull request, run `npm run lint` and `npm test` for framework
changes. For Tools changes, run `node scripts/monorepo.mjs check tools` and
`node scripts/monorepo.mjs pack tools`. Update the relevant guide under
`website/docs/` and follow `website/README.md` for site checks. Include
your reproduction, checks, rig and target in the pull request.
