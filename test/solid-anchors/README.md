# Compile two Roku Solid anchors for SceneGraph 1.3

This opt-in experiment reads the **unaltered TSX** in Roku's [Baseline App](https://gitlab.com/rokudev/rsg-sdk/-/blob/v2.20.0/examples/baseline-app/src/components/baseline-app.tsx) and [Extends Example](https://gitlab.com/rokudev/rsg-sdk/-/blob/v2.20.0/examples/extends-example/src/components/ts-custom-button.tsx). Both are MIT-licensed examples from `rokudev/rsg-sdk` v2.20.0, commit `a2e44aae8b2b214572fd700a053f9537a293df68`. Keep that checkout outside Hosanna UI.

## Reproduce

Run from the Hosanna UI root with the usual HSC access.

```sh
npm ci
npm run monorepo:bootstrap
git clone --depth 1 --branch v2.20.0 https://gitlab.com/rokudev/rsg-sdk.git ../rsg-sdk
git -C ../rsg-sdk rev-parse HEAD
node test/solid-anchors/build.mjs ../rsg-sdk
```

The two sideloadable files are `test-results/solid-anchors/baseline-app.zip` and `test-results/solid-anchors/extends-example.zip`. Each build prints a fresh working directory. Inspect its `src/solid/anchor.ts`, `src/solid/anchor.xml` and `channel/components/source_0.brs`. HSC maps point to generated TypeScript. Sources and maps stay outside the ZIP.

For a single anchor, the explicit generation step is

```sh
node_modules/.bin/hst generate:solid ../rsg-sdk/examples/extends-example/src/components/ts-custom-button.tsx --outDir src-generated/solid
```

Use a dedicated output directory per anchor. The command replaces its own generated pair. The proof builder uses `src/solid` inside each working directory, stages the adapter and bridge declarations, and runs `hsc --project hsconfig.json` there. The default Hosanna build and `generate:all` do not run this step.

## What runs

- The original `@roku-sdk/rsg-ts` and `@roku-sdk/solid` imports are recognized at build time. The generator translates a default `defineAnchorNode(descriptor, implementation)` export into a native XML component with the declared base and a typed mount function.
- It turns `group`, `layoutGroup`, `rectangle` and `label` into retained SceneGraph nodes. The adapter initializes missing fields, preserves inherited values, and writes outputs through `setField`. The demonstrated field types are string, integer-valued number, boolean and array.
- Each `createEffect` runs initially and observes the fixed set of inputs it reads directly. Reactive attributes on one node share an update. A per-mount cell keeps `let clickCount` mutable across HSC callback captures. The native button base still handles focus and keys.
- The original compiled-component XML and BrightScript, images and license are copied unchanged. The examples' JavaScript bootstrap, registration and build configuration are replaced by the generated XML, a classic manifest and [a small native host](Main.brs). The host launches the supplied scene and records its field events. It draws no UI and increments no counters. There is no JavaScript engine, SceneGraph 2 entitlement or HSC fork.

## Check on a Roku

Reserve a physical Roku Ultra through Device Deck on `ms`, excluding `Roku Ultra ci`. Verify the assigned device and use only the leased host. Release the lease on every exit. For each ZIP use `node_modules/.bin/hst roku:run --ip "$ROKU_IP" --app-package "$ZIP"` with the lease values and confirm that the app starts after compilation.

1. Baseline shows “Baseline App” over “Roku RSG” centered in the scene.
2. In Extends press OK, Down, OK, Down, OK twice, Down, OK twice, Up, OK. The blue focus and click message follow the selected button. The first two buttons are Roku XML controls. Buttons 3 and 4 are two instances of the same TSX anchor. The host's `[anchor]` records end at `[1,1,3,2]` with only the selected counter changing at each step.
3. Build and launch the existing `rigs/` app without generating any Solid anchors. The normal rig picker should open.

## Limits and next example

The proven boundary is one self-contained anchor per build with a static tree, literal descriptor, direct input reads and output calls. It does not implement general Solid scheduling, dynamic dependency switching, arbitrary imports, conditional children, lists or SDK runtime services. Unsupported syntax can fail at generation or at HSC compilation. Node bindings live with the native component. An owner removing a reactive anchor early can call `node.callFunc("hsDisposeAnchor")` from SceneGraph to release its scoped input observers. The two examples keep the anchors for the scene lifetime. Recycling and long-running memory behavior remain unproven.

Roku's [anchor-node example](https://gitlab.com/rokudev/rsg-sdk/-/tree/v2.20.0/examples/anchor-node) is a useful next boundary. It requires two anchors sharing a module, local and shared signals, an object output, a conditional subtree and a native button with focus and selection callbacks. Prove disposal and re-creation of that subtree before expanding the tag set.
