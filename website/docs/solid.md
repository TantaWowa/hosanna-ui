---
id: solid
title: SolidJS on Roku
description: Choose a standalone Roku Solid app or add a typed TSX counter to a Hosanna BaseApp screen.
---

import SolidWalkthrough from '@site/src/components/shared/SolidWalkthrough';

# SolidJS on Roku

You can build a Roku UI with SolidJS signals, effects and TSX. Hosanna Tools
(HST) translates supported Roku SDK components and imports into TypeScript
and SceneGraph bindings. The Hosanna compiler (HSC) then produces BrightScript
for SceneGraph 1.3. **Both Solid paths work without Hermes.**

## Choose who owns the Scene

![Standalone apps mount generated anchors in their own Scene. Hosted apps import generated TSX components into a SolidScreen inside BaseApp.](/img/diagrams/solid-integration-paths.svg "diagram:solid-integration-paths")

| What you want to do | Start here | Who handles launch and input |
| --- | --- | --- |
| Run a Roku SDK Solid example or an existing TSX app on its own | [Build a standalone channel](./solid-standalone.md) | The standalone Scene and its anchors |
| Add one TSX screen to a Hosanna app | [Try a counter](#add-a-counter-to-baseapp) | BaseApp, the active focus boundary and the screen |
| Combine Solid tabs, details, shelves and grids | [Build the Journey example](./native-development-roku-solid.md) | Hosanna navigation and CollectionView |

An anchor is a SceneGraph component that mounts a Solid tree. A hosted screen
mounts that tree inside an existing Hosanna view. In either case, author Roku
nodes such as `<group>` and `<label>` and import from `@roku-sdk/solid`.
The adapter implements a [subset of SolidJS 1.x](./solid-api.md#solidjs-primitives-in-hosted-tsx).
There is no browser DOM on the device.

Already have an app? [Migrate one route](./solid-migration.md) and verify
that Back returns to the same item before moving the next screen.

:::caution Source checkout required

The Solid support described here is experimental. The npm releases of
Hosanna UI 2.6.3 and Tools 5.3.2 predate it. Use matching framework,
Tools and ESLint builds from the same checkout. The
[standalone guide](./solid-standalone.md#build-the-baseline) builds the
required tools in place. For a hosted app, follow the
[local starter setup](./workflow-local-toolchain.md) including the
hosted Solid dependencies, then return here.
:::

## Add a counter to BaseApp

Watch what happens to a signal when you dismiss its screen. Open Count,
press OK twice, then press Back. Opening Count again starts at zero.
Choose any step below the video to replay it.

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

```bash
npm run typecheck
npm run lint
npm run build:roku
npm run dev
```

Open the emulator URL. From the Home rail press **Up**, **Right**, then
**Enter** to open Count. Press **Enter** twice and check for **OK presses: 2**.
Press **Backspace** to close the screen. From Home, repeat **Up**, **Right**,
**Enter** to check that the new screen starts at zero.
For a device run, follow [Building for Roku](./environment-setup-building-for-roku.md).

## Troubleshooting

- **Missing generated import.** Check the spelling and case of `solid-entry`,
  then run `npm run setup` after changing the entry or restoring dependencies
  with `npm ci`. Fix the first TSX error before checking the generated file.
- **Unsupported import.** Keep Hosanna services in the TypeScript host. Pass
  callbacks into TSX as props. Check the [supported APIs](./solid-api.md)
  and [collection options](./solid-collections.md).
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
