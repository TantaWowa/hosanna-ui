---
id: solid
title: SolidJS on Roku
description: Explore Roku’s RSG 2.0 SDK public beta, try SolidJS on BrightScript today with TantaWowa’s polyfill, or add a Solid screen to a Hosanna UI app.
---

import SolidWalkthrough from '@site/src/components/shared/SolidWalkthrough';

# SolidJS on Roku

**Roku is bringing SolidJS to SceneGraph.** Its [RSG 2.0 SDK](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-getting-started)
is in **[public beta](https://blog.roku.com/developer/rsg-2-0-sdk-beta-starts)**.
You write components in TypeScript and TSX, import
signals from `@roku-sdk/solid` and render native Roku nodes. Roku runs your
app logic on the Hermes JavaScript engine.

Want to try the beta? [Build your first app with Roku](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-getting-started-first-app)
or explore [Roku’s SDK and examples](https://gitlab.com/rokudev/rsg-sdk).

## Try Roku’s SolidJS APIs on BrightScript today

At TantaWowa, we built an **experimental polyfill** so you can start using
Roku’s SolidJS APIs even if your app runs on BrightScript. Keep your Roku SDK
imports. Hosanna Tools (HST) translates supported TSX and the Hosanna compiler
(HSC) produces BrightScript for SceneGraph 1.3. **No Hermes required.**

Start with [Roku’s Baseline App](./solid-standalone.md#build-the-baseline).
You can run it on its own, without creating a Hosanna UI app. The polyfill
covers a [subset of the Roku SDK](./solid-standalone.md#check-standalone-sdk-support).

## Build Solid screens with Hosanna UI

Already have a Hosanna UI app? Add one TSX screen with `SolidScreen` and keep
your existing navigation and services. Write the cards in Solid and let
Hosanna’s `CollectionView` handle scrolling, focus and cell recycling.
[Watch what happens when you switch tabs and press Back](./native-development-roku-solid.md#watch-the-return-to-home).
You land on the same card, exactly where you left it.

**Hosanna Solid extensions** are TantaWowa’s own additions to Roku’s APIs.
With the optional `@tantawowa/hosanna-solid` package, you can open a
details page, borrow an app service or run a background Task directly
from TSX. [Install Hosanna SolidJS](./solid-install.md) from npm to
run the same hosted screen on BrightScript and the experimental Hermes
renderer. The counter below still works without extensions.

## Where to start

For a hosted screen, [install Hosanna SolidJS from npm](./solid-install.md#install-the-extension).
One install supports the regular BrightScript build and a separate Hermes
developer build. The standalone example uses a build script from the source checkout.

| I want to… | Guide |
| --- | --- |
| Run a Roku SDK example or my own TSX app | [Build a standalone channel](./solid-standalone.md) |
| Add my first Solid screen to Hosanna UI | [Count OK presses](#add-a-counter-to-baseapp) |
| Build tabs that remember where I was | [Follow the Journey walkthrough](./native-development-roku-solid.md) |
| Display shelves and grids | [Choose CollectionView or FlexGrid](./solid-collections.md) |
| Check supported signals, effects and imports | [Explore the hosted Solid APIs](./solid-api.md) |
| Bring an existing app across one screen at a time | [Migrate one route](./solid-migration.md) |
| Share a missing API or a fix | [Contribute to Solid support](./solid-contributing.md) |

:::tip From Maestro to SolidJS

TantaWowa’s [George Cook](https://www.linkedin.com/in/georgejecook/) recalls
building the [world’s first working BrighterScript compiler](https://app.unpkg.com/maestro-cli-roku@0.2.0/files/dist/lib/classSupport/ClassProcessor.js#L62)
for the original [Maestro framework](https://github.com/georgejecook/maestro-roku/blob/aef3ef65bac5f0e12e71f13ab5ddac8994b304bf/scratch.md#brighterscript-support).
You can see it in [Maestro’s July 2019 build](https://github.com/jfrux/maestro/blob/f4366dca8de4b0182897a5bcbd41b92fa305e397/gulpfile.ts#L115-L140).
We published [`maestro-cli-roku` on npm](https://www.npmjs.com/package/maestro-cli-roku)
that August, nearly a year before [RokuCommunity marked class support complete](https://github.com/rokucommunity/brighterscript/issues/1#issuecomment-653309675).

We love getting tomorrow’s Roku tools into your hands early.
We can’t wait to see what you build with SolidJS!

:::

## Choose who owns the Scene

In a standalone app, your Scene launches the app and routes remote input.
An anchor is a SceneGraph component that mounts a Solid tree. In a Hosanna UI
app, `BaseApp` handles launch and routes input to the active screen.
`SolidScreen` mounts the tree inside a Hosanna view. Both approaches use
Roku nodes such as `<group>` and `<label>`.

![Standalone apps mount generated anchors in their own Scene. Hosted apps import generated TSX components into a SolidScreen inside BaseApp.](/img/diagrams/solid-integration-paths.svg "diagram:solid-integration-paths")

Once Hosanna owns the Scene, you can [switch between Hosanna on
BrightScript and Hermes](./roku-runtimes.md#switch-runtimes) by launching
a different build of the same app. Your components keep their imports.

## Add a counter to BaseApp

Use callbacks when you want the app to decide how a Solid component gets
remote input and closes its screen. Here the app supplies those callbacks
and a **signal** holds the count for as long as the screen is open.

Start with the [npm starter and Solid dependencies](./solid-install.md#install-the-extension).
Leave `solid-extensions` unset for this example. It uses the polyfill’s
[SolidJS 1.x primitives](./solid-api.md#solidjs-primitives-in-hosted-tsx).
To get input directly from a hook instead, follow
[Add your first Solid screen](./solid-first-screen.md).

The video previews the finished example. The counter starts at zero each
time the app creates the screen. Choose a step below the video to replay it.

<SolidWalkthrough clip="counter" title="Count two OK presses, dismiss the screen and reopen it at zero" />

From the freshly installed `app` starter, create `solid/Counter.tsx` alongside
the `src/` directory.

```tsx
import { createSignal } from '@roku-sdk/solid';

interface CounterProps {
  onKey: (handler: (key: string, pressed: boolean) => boolean) => void;
  dismiss: (options?: { animated: boolean }) => void;
}

export function Counter(props: CounterProps) {
  const [count, setCount] = createSignal(0);
  props.onKey((key, pressed) => {
    if (!pressed) return false;
    if (key === 'ok') setCount(count() + 1);
    else if (key === 'back') props.dismiss({ animated: false });
    else return false;
    return true;
  });

  return (
    <group>
      <rectangle width={1920} height={1080} color="#091521" />
      <label translation={[180, 220]} text={'OK presses: ' + count()} />
    </group>
  );
}
```

`count()` reads the current signal inside the label binding. The setter
changes the value and updates the text. Checking `pressed` prevents a tap
from incrementing twice when the remote sends a release.

### Register the entry

Add this property to `hosanna.json` in the app root, creating the file if
needed. Keep other settings intact.

```json
{
  "solid-entry": "solid/Counter.tsx"
}
```

Run the starter’s setup command to generate the module that the host will import.

```bash
npm run setup
```

Setup links `src/hosanna-solid` and runs `hst generate:all`. It checks the TSX
against the installed Roku SDK types and writes the following files.

| File | Purpose |
| --- | --- |
| `src-generated/runtime/solid/Counter.ts` | Runtime module for the emulator and HSC |
| `src-generated/types/solid/Counter.d.ts` | Type information for the host import |
| `src-generated/solid/solid-project.json` | Reachable modules, required adapters and compiler options |

For several screens, point `solid-entry` at one TSX file that imports each
component by name from a relative path and exports those names. Keep the
modules under that entry's directory. Import each generated component in
the host using its own module path.

### Present the screen

In `src/app/AppShell.ts`, add these imports.

```ts
import { Counter } from '@hs-generated/solid/Counter';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
```

For this exercise, replace the **Browse** button and its `.onClick(...)`
in the `mainMenu` group with this button. Leave the tabs in place.

```ts
Button({ id: 'menuCounter', text: 'Count', styleKey: 'starter.menuButton' })
  .onClick(() => this.present(SolidScreen({ component: Counter }), { animated: false })),
```

Check the app, build the Roku package and launch the emulator from the starter root.

```bash
npm run typecheck
npm run lint
npm run build:roku
npm run dev
```

Open the emulator URL. From the Home rail press **Up**, **Right**, then
**Enter** to open Count. Press **Enter** twice and check for **OK presses: 2**.
Press **Backspace** to close the screen. Open **Count** again and check
that the new screen starts at zero.
For a device run, follow [Building for Roku](./environment-setup-building-for-roku.md).

## Troubleshooting

- **Missing generated import.** Check the spelling and case of `solid-entry`,
  then run `npm run setup` after changing the entry or restoring dependencies
  with `npm ci`. Fix the first TSX error before checking the generated file.
- **Unsupported import.** Pass callbacks as props or enable a package and
  [borrow a registered service](./solid-screen.md). Check the
  [supported APIs](./solid-api.md) and [collection options](./solid-collections.md).
- **Unexpected async diagnostic.** When a generated screen uses async syntax,
  HST reads its report and enables [scheduled await](./javascript-runtime-async-await.md)
  for the Roku compiler invocation. A direct `hsc` invocation needs the
  matching compiler setting. The host keeps its ordinary Promise timing.
- **Removing the example.** Restore Browse, remove the two imports and
  `solid-entry`, and run setup again. The generator removes obsolete screen
  output it owns.

For scheduling choices, see [Roku runtimes and clocks](./roku-runtimes.md).
Hosted timers use BaseApp's clock. A standalone app supplies its own Scene
and uses a separate timer bridge when it needs asynchronous work.

Next, [watch the Journey example](./native-development-roku-solid.md#watch-the-return-to-home)
to see how a covered tab keeps its state. You can also
[profile a Solid screen](./roku-runtime-performance.md#profile-solid-separately)
or [report a gap and contribute a fix](./solid-contributing.md).
