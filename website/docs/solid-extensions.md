---
id: solid-extensions
title: Write a SolidJS extension
description: Package a typed hook and component, register them beside Hosanna SolidJS, release timers and remove the extension cleanly.
---

# Write a SolidJS extension

A **SolidJS extension** is an npm package that exposes named hooks or
components to hosted TSX. Use one to share an app service or a UI control
across projects. For a helper used by just one screen, a local TSX file
is enough.

The app installs the package and lists it in `solid-extensions`. Hosanna
Tools reads the package manifest during setup and generates the bindings
for those names. The same installation works when you
[switch between BrightScript and Hermes](./roku-runtimes.md#switch-runtimes).

## Prepare a local package

First [add a Movies screen to the starter](./solid-first-screen.md). You’ll create
`@example/meter` locally. Its `useElapsed` hook reads the app clock and
its `Meter` component displays elapsed seconds and a count of OK presses.
You can try it without publishing to npm.

From the app root, create a folder for the package and another for its
archive. Keep both beside the app so `npm ci` can restore the local
dependency. Use the same terminal for the commands in this guide.

```bash
proof="$PWD/../meter-example"
mkdir -p "$proof/meter" "$proof/custom"
```

## Declare public names

Create `$proof/meter/package.json`. The `hosannaSolid` section tells
Tools which names the app can import and which other extensions they need.

```json
{
  "name": "@example/meter",
  "version": "1.0.0",
  "private": true,
  "types": "./index.tsx",
  "hosannaSolid": {
    "requires": ["@tantawowa/hosanna-solid"],
    "bindings": {
      "Meter": "./index.tsx",
      "useElapsed": "./index.tsx"
    }
  }
}
```

- `name` matches the import and the app’s registration. The public
  `types` entry must resolve to a `.ts` or `.tsx` source file inside your
  package. Ship the source in the archive, including any local files it
  uses. The framework’s own declarations package has a separate binding
  mechanism for SDK modules.
- `hosannaSolid.bindings` maps every public component or hook name to that
  same source entry. Export values by name. Use valid identifiers unique
  across enabled bindings, ignoring case. Types such as `MeterProps`
  need no runtime binding.
- `hosannaSolid.requires` lists other extensions this package imports.
  The app must install and enable each dependency. All imports must resolve
  to the same installed copy. Declare shared packages as peers when
  distributing an extension. Keep packages independent of private host
  paths, generated app commands and generator plugins.

## Implement a hook and a component

Create `$proof/meter/index.tsx`. This hook uses the app’s registered
`timerService` to show how to release a borrowed service’s resources.
For ordinary screen timers, [useTimer](./solid-screen.md#choose-when-to-stop-a-timer)
already manages the handles.

```tsx
import { createSignal, onCleanup } from '@roku-sdk/solid';
import { useService } from '@tantawowa/hosanna-solid';

interface Timer {
  setTimer(callback: () => void, ms: number, repeat: boolean): number;
  clearTimeout(id: number): void;
}

export function useElapsed() {
  const timer = useService<Timer>('timerService');
  const [seconds, update] = createSignal(0);
  const id = timer.setTimer(() => update(seconds() + 1), 1000, true);
  onCleanup(() => timer.clearTimeout(id));
  return seconds;
}

export interface MeterProps {
  count: number;
  seconds: number;
}

export function Meter(props: MeterProps) {
  return (
    <group>
      <rectangle width={800} height={12} color="#30445D" />
      <rectangle width={100 * (props.count % 8 + 1)} height={12} color="#67DDC0" />
      <label translation={[0, 60]} text={'Remote presses   ' + props.count} />
      <label translation={[0, 126]} text={'Screen time   ' + props.seconds + ' s'} />
    </group>
  );
}
```

When the component goes away, `onCleanup` clears the interval this hook
started. The service continues to run for other screens. When a retained
tab hides, its component stays mounted. To count only the current visit,
start work inside [onAppear](./solid-screen.md).

## Install both names in the app

From the app root, pack the example and install it alongside the
existing Hosanna SolidJS dependency.

```bash
npm pack "$proof/meter" --pack-destination "$proof/custom"
npm install --save-dev --save-exact "$proof/custom/example-meter-1.0.0.tgz"
```

Keep both package names in `hosanna.json`. List a package once. Tools
checks that every required package is present after it reads the list.

```json
{
  "solid-entry": "solid/Movies.tsx",
  "solid-extensions": ["@tantawowa/hosanna-solid", "@example/meter"]
}
```

Replace `solid/Movies.tsx` with this consumer.

```tsx
import { createSignal } from '@roku-sdk/solid';
import { useScreen } from '@tantawowa/hosanna-solid';
import { Meter, useElapsed } from '@example/meter';

export function Movies() {
  const screen = useScreen();
  const seconds = useElapsed();
  const [presses, setPresses] = createSignal(0);
  screen.onKey((key, down) => {
    if (!down) return false;
    if (key === 'ok') setPresses(presses() + 1);
    else if (key === 'back') screen.dismiss({ animated: false });
    else return false;
    return true;
  });
  return (
    <group translation={[120, 240]}>
      <Meter count={presses()} seconds={seconds()} />
    </group>
  );
}
```

Use named imports, including `import type { MeterProps } from '@example/meter'`
when you need the prop type. A local alias such as `Meter as Progress`
changes the name in this file only.

## Check the package boundary

Run a clean install in the app to check that the archive contains
everything the screen imports. Regenerate the screen, check the types,
build for Roku and start the emulator.

```bash
npm ci
npm run setup
npm run typecheck
npm run lint
npm run build:roku
npm run dev
```

Open Movies. The elapsed time increases each second. Press **OK** three
times to move the bar. Press **Back** and reopen. Both counts start again.
Stop the emulator. [Switch between Hosanna and Hermes](./roku-runtimes.md#switch-runtimes)
on the Roku and repeat the check. Keep the archive, manifest and both
imports unchanged.

For a type check, try `seconds="three"` in the app. Setup should flag the
prop in `Movies.tsx`. Restore `seconds={seconds()}`. If Tools reports a
missing package, check `npm ls @example/meter @tantawowa/hosanna-solid`
against both names in `solid-extensions`. If it reports a conflicting
binding, choose a unique public name. Import aliases cannot resolve a
conflict between manifests.

## Remove the meter

Restore [the original Movies screen](./solid-first-screen.md#register-a-screen),
then remove `@example/meter` from `solid-extensions`. Keep
`@tantawowa/hosanna-solid` enabled while any remaining screen imports it.

```bash
npm uninstall @example/meter
npm run setup
npm run build:roku
```

The old extension modules disappear from the generated screen output.
To remove the base package too, [disable the remaining extensions](./solid-first-screen.md#disable-or-remove-an-extension).
To add a built-in API to Hosanna itself, see [contributing](./solid-contributing.md).
