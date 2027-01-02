---
id: solid-standalone
title: Run a standalone Roku Solid app
description: Build a Roku SDK Solid example or your own TSX project into a SceneGraph 1.3 channel and run it in preview or on a Roku.
---

# Run a standalone Roku Solid app

A **standalone** Solid app owns its Roku Scene, the root component that
launches the app and handles remote input. An **anchor** is the
SceneGraph component where a Solid tree appears. Use this path to try
Roku’s **Baseline App** or keep the Scene and anchors of an existing
Roku SDK project.

The experimental packager runs from a **Hosanna UI source checkout**.
It supplies a launcher, development manifest and Solid adapters. Hosanna
Tools (HST) translates supported TSX, then the Hosanna Compiler (HSC)
emits BrightScript for SceneGraph 1.3. The launcher runs independently
of Hosanna’s frame clock.

For a screen that uses Hosanna navigation and services, start with
[the npm install](./solid-install.md) instead. That hosted setup also
lets you [switch between BrightScript and Hermes](./roku-runtimes.md#switch-runtimes).

![The catalog builder follows imports, generates TypeScript and anchor XML, compiles BrightScript and packages the Scene, launcher and assets.](/img/diagrams/solid-standalone-package.svg "diagram:solid-standalone-package")

## Build the baseline

Build Roku’s Baseline App first to check the tools and SDK version with
a known project. Once it builds, you can [try your own project](#try-your-project).

Use Node 24.17.0 or newer in the 24.x series. Run these commands in one shell
from the root of a Hosanna UI checkout containing `test/solid-catalog/build.mjs`.
The bootstrap builds the matching Tools and the root lockfile selects HSC.

```bash
npm ci
npm run monorepo:bootstrap
work="$(mktemp -d)"
sdk="$work/rsg-sdk"
git clone --depth 1 --branch v2.20.0 https://gitlab.com/rokudev/rsg-sdk.git "$sdk"
SOLID_OUTPUT="$work/baseline" node test/solid-catalog/build.mjs "$sdk" baseline-app
```

The script reads the [Roku SDK examples](https://gitlab.com/rokudev/rsg-sdk/-/tree/v2.20.0/examples)
and assets directly. You can skip installing the examples' dependencies.
Check for `Packaged baseline-app.zip` in the output.

| Output in `$work/baseline` | What to look for |
| --- | --- |
| `baseline-app.zip` | The channel to sideload. Its manifest specifies `rsg_version=1.3`. |
| `baseline-app.json` | The build directory, Scene name, inputs, anchors and required adapters. |
| `baseline-app-…/` | The working directory with generated TypeScript, `hsconfig.json` and the compiled `channel/` tree. |

## Preview the same ZIP in Edge

Start HST and open its loopback URL in Microsoft Edge.

```bash
node packages/tools/dist/cli.js preview "$work/baseline/baseline-app.zip"
```

Check for **Baseline App** above **Roku RSG** in the center. Stop HST
with Ctrl+C. Try an example with focus, key handlers and reactive updates.

```bash
export SOLID_OUTPUT="$work/solid-preview"
node test/solid-catalog/build.mjs "$sdk" dynamic-component key-handler
node packages/tools/dist/cli.js preview "$SOLID_OUTPUT/dynamic-component.zip"
```

Press **Down**, **Right**, then **Enter**. Focus moves to the intrinsic
section. The rectangle switches from variant A to B, then a label replaces
it and keeps B. Reload to return to the original router and rectangle.
In `key-handler.zip`, try **Right**, **Down**, **Enter**, **Space**, then
**Right**. The first Right reaches Modifier. Space sends Play, changing the
modifier keys so the next Right reaches Outer.

### Pause in your TSX

Keep the build directory alongside the ZIP. Stop the previous preview,
then run the staged channel in debug mode.

```bash
build="$(node -p "require(process.env.SOLID_OUTPUT + '/dynamic-component.json').build")"
node packages/tools/dist/cli.js preview "$build/channel" --debug
```

In Edge DevTools, open **Sources**, find `dynamic-node.tsx` and set a
breakpoint on the `setPropsVariant` call at line 33 in SDK v2.20.0.
Press **Down** and **Right**. Inspect `normalizedKey` and `m.top.id` for
`right` and `dynamicComponentApp`. Continue to see variant B.

The catalog asks `generate:solid --project --source-map` for local maps.
A mapped position opens a read-only snapshot of the authored TSX. A
generated helper or a missing TSX map can leave you in generated TypeScript.
Opening the catalog ZIP alone shows BrightScript. Keep the local build tree
private because its maps contain source text. The ZIP excludes the maps.

A warning about an unsupported Solid runtime adapter names the missing
integration. Check the `unsupported:` entries in `solid-project.json`
before relying on that feature. A successful launch only exercises the
code paths you visit.

### Send input to a running Scene

Build two more examples from the same SDK checkout. The builder takes
the example directory name. The replay takes the packaged ZIP name
without its extension.

```bash
export SOLID_OUTPUT="$work/solid-input"
node test/solid-catalog/build.mjs "$sdk" anchor-node flex-grid/helloworld
node test/solid-catalog/preview.mjs "$sdk" anchor-node flex-grid-helloworld
node packages/tools/dist/cli.js preview "$SOLID_OUTPUT/anchor-node.zip"
```

Open the preview URL with `?sample=Launch`. The launcher passes that
value to `Main` once. Press **Enter** to mount the first Solid view in
the native Scene. In the preview tab’s DevTools console, send a local
equivalent of Roku’s `/input?contentId=sendDataButton`.

```js
const sendInput = parameters => {
  const detail = { type: 'trigger', trigger: { type: 'input', parameters } };
  window.dispatchEvent(new CustomEvent('hosanna:device-emulation-command', { detail }));
};
sendInput({ contentId: 'sendDataButton' });
```

The catalog launcher receives an `roInputEvent` on its current message
port and gives focus to the button. Leave out `mediaType` for this
example. The launcher reserves media links for `useInput`. Return focus
to the preview tab and press **Enter** twice. The count reaches 2.
Send `sendInput({ contentId: 'exampleButtonGroup' })`, then press
**Enter**, **Down**, **Enter**. The second view starts at 0.

To debug the update, use the [staged channel](#pause-in-your-tsx) from
`anchor-node.json` and set a breakpoint at `view-one.tsx` line 55.
After targeting the button, press **Enter**. Check
`m.global.hsLaunchArgs.contentId` and the focus on `sendDataButton`.
The unmodified examples require the `defineAnchorNode` and
`defineFlexGrid` adapters respectively. Check each build’s `requires`
list if a component fails to mount.

In `flex-grid-helloworld.zip`, press **Right**, **Down**, **Down**,
**Up**, **Enter**, **Up**. The upper-left cell returns to `0, 1` because
each row remembers its column. Select leaves the grid visibly unchanged.
These focus and count checks matched a Roku Ultra 4850X on OS 16.0.4 at
1920×1080. Button text and icon placement still differ.

The command accepts decoded string fields in the current preview only.
It uses the simulated display mode and a loopback source address. An
input sent while the port is detached is discarded. Voice transport
commands remain unsupported in BrightScript preview. Calling
`EnableTransportEvents` reports the original source location.

## Launch on Roku

Use a [developer-enabled Roku](./native-development-roku.md). For projects
that compare object identity, the adapter uses
[`roUtils.IsSameObject`](https://developer.roku.com/dev/docs/routils),
available from Roku OS 15.0. For a shared
device, reserve it through Device Deck first, use the leased address for
`ROKU_IP` and release the device even if deployment fails. Supply
`ROKU_DEVPASSWORD` through your secret store. Sideloading replaces the
current development channel.

```bash
node packages/tools/dist/cli.js roku:run --app-package "$work/baseline/baseline-app.zip"
```

Check for **Baseline App** above **Roku RSG** in the center of the screen.
To test focus movement, build and deploy a second example.

```bash
SOLID_OUTPUT="$work/grid" node test/solid-catalog/build.mjs "$sdk" flex-grid/helloworld
node packages/tools/dist/cli.js roku:run --app-package "$work/grid/flex-grid-helloworld.zip"
```

Press **Right** twice, **Down** twice, then **Left**. Each new row should
start in column zero. Run `node test/solid-catalog/build.mjs "$sdk" --list`
to see the other targets.

## Try your project

If you plan to move an existing anchor into BaseApp, see the
[migration guide](./solid-migration.md#move-an-anchor-into-baseapp).

The `--app` option takes a project directory. Try it first with the baseline,
then set `app` to your own directory. Keep the SDK checkout for its native
components and fallback artwork.

```bash
app="$sdk/examples/baseline-app"
out="$(mktemp -d)"
SOLID_OUTPUT="$out" node test/solid-catalog/build.mjs "$sdk" --app "$app"
cat "$out/external-app.json"
```

Check how your app connects its entry, anchor and Scene.

- Use exactly one entry, `src/index.ts` or `src/index.tsx`. Import your anchor
  components through relative paths under `src/`. Use named imports from
  supported `@roku-sdk/*` packages. HST rejects external runtime imports
  such as `solid-js` and `solid-js/web`.
- Define the anchor with a local descriptor and implementation. In
  `src/components/baseline-app.tsx`, the default export is
  `defineAnchorNode(BaselineAppDescriptor, BaselineApp)`. The descriptor's
  `componentName` gives the component its name in SceneGraph XML.
- Keep the descriptor literal. Project mode accepts `FieldType.String`,
  `Number`, `Boolean`, `Array` and `Object`. Numbers become SceneGraph
  integers. Use a literal string, number or boolean for a field default.
- Supply one XML component extending `Scene`. Place the Scene and any native
  XML and BrightScript components in `src/compiled-components/` or
  `pkg/components/`. In the baseline, `BaseAppScene.xml` places a
  `<BaselineApp>` child inside the Scene.

The launcher forwards launch arguments and sends `AppLaunchComplete`.
Append `--app-launch-beacon` to the build command if your app already sends
that beacon. Put assets in `pkg/images/`, `pkg/fonts/` and `pkg/data/`. The
packager skips your project's build hooks and creates its own manifest.
Review the packaged assets and manifest before testing.

```bash
node packages/tools/dist/cli.js roku:run --app-package "$out/external-app.zip"
```

## Inspect generation without packaging

Use `hst generate:solid` to examine how a project will compile or integrate
the generated files into your own build. Give each invocation a dedicated
output directory. The output still needs HSC, the required adapters, a Scene,
a launcher, a manifest and assets to run on a device.

```bash
node packages/tools/dist/cli.js generate:solid "$sdk/examples/baseline-app/src/index.ts" \
  --project --outDir "$work/generated"
cat "$work/generated/solid-project.json"
```

With `--project`, HST follows static imports and emits `app/` modules,
`entry.ts` and XML for each anchor. Use the report to diagnose failures.

| Report field | Check |
| --- | --- |
| `inputs`, `anchors` | Confirm the entry reaches each TSX component. Keep anchor names unique even when ignoring case. |
| `files`, `xml` | Check the generated TypeScript list and the XML imports your package needs. |
| `requires` | Review adapter requirements and any `unsupported:` entries. An app may launch before it reaches a missing runtime service. |
| `transpileOptions` | For `hosanna:async`, the packager enables `enableAsyncAwait` and `deferPromiseCallbacks` and includes the promise queue and timer bridge. |

### Generate one self-contained anchor

Omit `--project` for the smaller single-anchor generator. It accepts a static
tree of `group`, `layoutGroup`, `rectangle` and `label` nodes, direct field
reads, output calls and `createEffect`. It emits `anchor.ts` and `anchor.xml`.
Use project mode for local imports, signals, conditional children or lists.

```bash
node packages/tools/dist/cli.js generate:solid \
  "$sdk/examples/extends-example/src/components/ts-custom-button.tsx" \
  --outDir "$work/anchor"
```

## Check standalone SDK support

Project mode provides a subset of the Roku SDK. The first two rows use
named imports from `@roku-sdk/rsg-ts/runtime`.

| Feature | What the adapter provides |
| --- | --- |
| Launch and input | `useLaunchConfig().launchParams()` and `useInput().inputParams()` read the same arguments, updated by the launcher on new input. Voice input has no separate accessor. |
| Read-only device queries | Use `getDeviceInfo()` for model, OS and locale, `getAppInfo()` for manifest data, `getAppMemoryMonitor()` for channel memory and `getHdmiStatus()` for connection and HDCP information. The memory and HDMI event hooks are unavailable. |
| Playback | `Video` and `Audio` from `@roku-sdk/components` expose control methods such as `play()`, `pause()`, `resume()` and `stop()` through a ref. `seekTo` takes seconds. `onPosition` and `onDuration` report milliseconds. |
| Async work | A one-shot SceneGraph Timer resumes pending promises. The fetch adapter reads `pkg:/` files and HTTPS GET responses as text on a Task. Keep other blocking work in a Task. |

### Navigation, grids and libraries

| Roku SDK module | Standalone behavior |
| --- | --- |
| `@roku-sdk/navigation` | `ScreenControllerProvider` keeps a local stack. [Screen commands](./solid-api.md#screencontrollercontext) retain Back history when replacing the top page. The standalone `useModal()` supplies `isOpen`, `focusId`, `open` and `close`. |
| `@roku-sdk/flex-grid` | `createFlexGrid` and `defineFlexGrid` use the standalone grid. Its handle supports `jumpTo`, `updateRows`, `setNumRows`, `setRowHeights`, `resetRowPosition`, `focusedRow` and `focusedCol`. Held keys repeat discrete steps. [Hosted grids](./solid-collections.md#hosted-flexgrid) use different options. |
| `@roku-sdk/slideshow` | Use `createSlideshow` for an eager strip. The `/virtual` and `/pooled` entry points provide `createVirtualSlideshow` and `createPooledSlideshow`. The pooled adapter selects the template from the first item. |
| `@roku-sdk/runtime/component-library` and `@roku-sdk/rsg-ts` | Use `getComponentLibraryFactory` to load a library and observe its status, then `getDCLComponent` to render its component. Install the [component library](./native-development-roku-component-libraries.md) before the host. |

### Check for unsupported imports

For a concrete compatibility check, inspect the Runtime Showcase report.

```bash
SOLID_OUTPUT="$work/runtime" node test/solid-catalog/build.mjs "$sdk" runtime-showcase
grep 'unsupported:' "$work/runtime/runtime-showcase.json"
```

This example builds even though the report lists `unsupported:getRegistry`
and `unsupported:useLifecycle`, among others. Some getters throw when called
and some hooks return no events. Test every route your app needs.

If your Scene removes a project anchor early, call
`node.callFunc("hsDisposeAnchor")` on that anchor to release its observers
and stop its async bridge.

### Custom SceneGraph hosts

The project generator calls
<a href="/hosanna-ui/api/functions/Solid.hsMount.html" data-noBrokenLinkCheck>hsMount</a>
from `@hs-src/hosanna-solid/bindings` for each anchor. If you manage your
own host, `hsMount(host, component, inputs, outputs)` creates a reactive
root, observes input fields, exposes output callbacks and attaches the
returned children. Each field descriptor has a `name`, a SceneGraph
`type` and an optional `initial` value. Save the returned function and call
it when removing the component to detach children and release observers.
Generated anchors already do this in `hsDisposeAnchor`.

See [Solid support](./solid.md) to compare integration paths and the
[Solid API reference](./solid-api.md) for supported imports.
