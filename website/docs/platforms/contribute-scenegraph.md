---
id: platforms-contribute-scenegraph
title: Contribute a SceneGraph fix
description: Reproduce a gap in the BrightScript preview, extend a virtual Roku node and verify it in Edge.
---

# Contribute a SceneGraph fix

Start with one behavior in the [SceneGraph inventory](./scenegraph-coverage.md#node-inventory).
A useful first change gets one observable interaction working and gives the
next contributor a test to run.

## Reproduce the gap

Use a checkout with preview support, currently on `brs-support`. Run these
commands from the repository root to install the candidate SDK tooling.

```bash
npm ci
npm run monorepo:bootstrap
node test/brs-preview/run.mjs
```

Pick an example from [Roku's UX samples](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components).
Keep that checkout and your recordings outside the framework repository.
For example, to investigate a scrolling label, open the directory containing
the `ScrollingLabelExample` manifest and create a fresh ZIP.

```bash
output=$(mktemp -d)
zip -qr "$output/label.zip" .
```

Return to the repository root in the same terminal and run
`npx hst preview "$output/label.zip"`. Open the printed URL in Edge.
Record the first failing node, field or method. If the package needs a
feed, supply a [separate response archive](./scenegraph-coverage.md#provide-offline-responses)
and describe its contents. Keep the application source unchanged.

## Choose the owner

| Symptom | Where to start |
| --- | --- |
| The CLI rejects a script or XML declaration | `packages/tools/src/preview` owns package loading, parsing and JavaScript emission. |
| The browser reports an unsupported node | Check `src/hosanna-bridge-targets/web/sg` for a virtual node, then check the type bindings in `web/preview/scene.js`. |
| An item draws in the wrong place or ignores input | Inspect the virtual node's layout, focus and input methods under `web/sg`. |
| A callback sees the wrong instance | Check XML bindings in `web/preview/scene.js` and script scope in `web/preview/scripts.js`. |

Here `web/` is short for `src/hosanna-bridge-targets/web/`.
Reuse an existing virtual class where possible. For a new visual node,
extend the closest virtual base, use `@sgField` for observable properties
and release timers, image URLs and listeners when the node leaves the scene.
Keep the BrightScript binding responsible for script names and value
conversion. An emulator gap belongs below the Hosanna controls. Keep the Roku
runtime, app code, rigs and shared framework behavior unchanged.

## Prove the behavior

For the scrolling label, start with a focused test for short and long text.
A short string should stay put. Check the [Roku reference](https://developer.roku.com/dev/docs/scrollinglabel)
for the focus and timing rules before implementing overflow. Add a small
synthetic XML case to `test/brs-preview/run.mjs`. Drive focus, advance the
controlled clock, check the visible position, then close the screen and
verify that updates stop. Avoid conditions keyed to a package name or node ID.

Run the checks for the files you changed. For a virtual node, add a sibling
Vitest file like `WebSGCollection.test.ts` and run the framework checks.

```bash
npm run lint
npm test
node test/brs-preview/run.mjs
```

For Tools changes, run the package checks and bootstrap again before
repeating the Edge test and original ZIP.

```bash
node scripts/monorepo.mjs check tools
node scripts/monorepo.mjs pack tools
npm run monorepo:bootstrap
```

## Update the inventory

Edit the row in `website/docs/platforms/scenegraph-coverage.md` with the
observed behavior and the remaining limitation. Compare new classes with
[Roku's tree](https://developer.roku.com/dev/docs/scenegraph) and update the
catalog revision and counts when the source changes. Use **Partial** if
the sample renders but important behavior is missing.

```bash
npm --prefix website ci
npm --prefix website run lint
npm --prefix website run typecheck
npm --prefix website run docs:validate
npm --prefix website run build
```

In the PR, give the sample revision, input sequence, expected result,
observed result and commands. Attach a short recording for motion or focus.
For a comparison, use the same ZIP, offline responses and keys in both
engines. Label versions and any differences. A simulator comparison is
useful evidence for a gap. Verify device-specific claims on a reserved Roku.
Keep sample archives, third-party artwork, credentials and captures out of Git.
