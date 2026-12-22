---
id: solid-first-screen
title: Add your first Solid screen
description: Add a SolidJS screen to the Hosanna starter, handle remote input and run the same screen on BrightScript or experimental Hermes.
---

# Add your first Solid screen

A **hosted screen** is a SolidJS component that Hosanna opens and closes
like any other screen in your app. Use one to add a new view in TSX while
keeping the app’s existing navigation and remote input.

Here you’ll add a **Movies** button alongside **Home** and **Browse**.
It opens a small counter. The counter lets you check that the screen
receives **OK** and **Back** and releases its state when it closes.
Later guides replace it with navigation, focus and a movie catalog.

Use the [default app starter with Hosanna SolidJS installed](./solid-install.md#new-hosanna-app).
Stop the emulator before changing the app. If you already have a Solid
screen, skip to [Enable Hosanna SolidJS](#enable-hosanna-solidjs).

## Register a screen

Create a folder called `solid` next to `src`. In it, create `Movies.tsx`.
The `useScreen` hook gives the component access to the host’s remote input
and lets it close the screen.

```tsx
import { createSignal } from '@roku-sdk/solid';
import { useScreen } from '@tantawowa/hosanna-solid';

export function Movies() {
  const screen = useScreen();
  const [count, setCount] = createSignal(0);
  screen.onKey((key, pressed) => {
    if (!pressed) return false;
    if (key === 'ok') setCount(count() + 1);
    else if (key === 'back') screen.dismiss({ animated: false });
    else return false;
    return true;
  });
  return (
    <group>
      <rectangle width={1920} height={1080} color="#101C32" />
      <label translation={[140, 160]} text={'OK presses: ' + count()} />
      <label translation={[140, 240]} text="Press OK to count. Press Back to return to the menu." />
    </group>
  );
}
```

`createSignal` comes from Roku’s SolidJS package. The `pressed` check
ignores key releases so each tap only increments the count once.

## Enable Hosanna SolidJS

In `hosanna.json` at the app root, add these settings. Create the file if
needed. Keep any unrelated settings.

```json
{
  "solid-entry": "solid/Movies.tsx",
  "solid-extensions": ["@tantawowa/hosanna-solid"]
}
```

Already have a hosted entry? Keep it and add the package name to
`solid-extensions`. To open Movies alongside existing screens, put
`Movies.tsx` next to the entry. Add `import { Movies } from './Movies'`
and `export { Movies }` to that [entry file](./solid.md#register-the-entry).

Run `npm run setup` to regenerate the screen modules. If you’re adding
the extension to your own screen, keep your existing menu and host.

## Add the Movies button

In `src/app/AppShell.ts` add two imports.

```ts
import { Movies } from '@hs-generated/solid/Movies';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
```

Add this third button after **Browse** in the `mainMenu` group. Leave the
starter’s tabs in place.

```ts
Button({ id: 'menuMovies', text: 'Movies', styleKey: 'starter.menuButton' })
  .onClick(() => this.present(SolidScreen({ component: () => Movies() }), { animated: false })),
```

Make room for all three buttons. In `assets/meta/app.config.json`, set
`starter.menu.normal.translation` to `[1158, 58]` and
`starter.menu.normal.width` to `666`.

## Test in the emulator

1. Run `npm run dev` and open the URL printed in the terminal.
2. From the Home rail, press **Up → Right → Right** to select **Movies**,
   then **Enter** to open it.
3. Press **Enter** twice. The screen should read **OK presses: 2**.
4. Press **Backspace** to return to the menu. Reopen **Movies** and
   check for **OK presses: 0**. Each visit creates a new signal.

Stop the emulator with **Ctrl+C** before building for Roku.

## Build for BrightScript

From the starter root, run the checks and build the regular Roku package.

```bash
npm run typecheck
npm run lint
npm run build:roku
```

Look for `rsg_version=1.3` in `platforms/roku/src/manifest`.

For hardware, [prepare a Roku](./environment-setup-building-for-roku.md#prepare-a-device).
Reserve shared hardware through Device Deck before connecting. Use the leased
address as `ROKU_IP`, keep the developer password private and release the
device when finished, including on failure.

```bash
npx hst roku:run --ip "$ROKU_IP" --source-root platforms/roku/src --deploy-timeout-ms 60000
```

Repeat the [emulator check](#test-in-the-emulator) with **OK** and **Back**
on the Roku remote. Keep this build if you want to try Hermes.

## Try experimental Hermes

The same hosted screen can run as JavaScript on Roku. To compare both
builds or switch back, see [Switch between Hosanna and Hermes](./roku-runtimes.md#switch-runtimes).
The commands below also turn on diagnostics for this screen.

Use a developer-enabled Roku on OS 16.0 or later and the starter’s regular
timer loop. Leave `roku.inputDrivenClock` off. This is a separate developer
build. Read the [renderer limits](./roku-hermes.md#current-limits) before
testing a larger app.

Run this from the starter root. Tools uses the Roku SDK installed with
Hosanna SolidJS. Choose a fresh output directory for each build.

```bash
trial="$(mktemp -d)"
npx hst roku:hermes \
  --input platforms/roku/src \
  --output "$trial/renderer" \
  --entry 'src/app/StarterApp.ts#StarterApp' \
  --diagnostics
```

The staged `manifest` should contain `rsg_version=2.0` and
`ts_path=pkg:/source/compiled/index.js`. The JavaScript UI uses the same
TSX, configuration and extension imports. Background commands still run on
the BrightScript Task from your original package.

```bash
npx hst roku:run --ip "$ROKU_IP" --source-root "$trial/renderer" --deploy-timeout-ms 60000
```

Check for `HS_JS_READY`, wait for the menu, then repeat the
[remote input test](#test-in-the-emulator). If your app filters deployed files,
include `source/compiled/index.js`. To return to BrightScript, run the
[regular sideload command](#build-for-brightscript) again.

## Disable or remove an extension

1. Replace uses of the package and remove its imports. For this example,
   remove the Movies button and the two host imports, restore the menu
   position and width, and delete `solid/Movies.tsx`. To keep a hosted
   screen without extensions, use the
   [callback counter](./solid.md#add-a-counter-to-baseapp) instead.
2. Remove the package name from `solid-extensions`. Remove dependent
   extensions such as [the meter](./solid-extensions.md) first. An empty
   array (`"solid-extensions": []`) disables them all. Keep `solid-entry`
   if you still use TSX. Otherwise remove both settings.
3. If you keep any TSX screens, first declare their Roku imports as direct
   app dependencies. Keep `@roku-sdk/tooling@2.20.0` if you still stage Hermes.
   To remove the extension package, run `npm uninstall @tantawowa/hosanna-solid`.
   Run `npm run setup` and `npm run build:roku`. Setup refreshes the generated
   modules and removes obsolete ones. Repeat setup after `npm ci`.
4. If you use Hermes, stage the rebuilt package in a new directory.

## Find the next guide

The examples below are independent. Each uses the **Movies** button you
added here. When a guide asks you to replace `solid/Movies.tsx`, start
from this tutorial’s version and keep your menu and extension settings.
The catalog guide also uses the Task guide’s movie command.

| What do you want to do? | Guide |
| --- | --- |
| Keep a visit timer and borrow an app service | [Screens and lifecycle](./solid-screen.md) |
| Open details and return to the same tab | [Navigation and transitions](./solid-navigation.md) |
| Restore the right button after a dialog | [Focus and dialogs](./solid-focus.md) |
| Load movies and ignore late results | [Background Tasks](./solid-tasks.md) |
| Browse a recycled shelf and grid | [Movie catalog](./solid-catalog.md) |
| Ship your own hook and component | [Write an extension](./solid-extensions.md) |
| Adopt these APIs in an existing app | [Migration](./solid-migration.md) and [contributing](./solid-contributing.md) |

## Troubleshooting

- **Install failed or the binding is missing.** Run `npm ls @tantawowa/hosanna-solid @tantawowa/hosanna-tools @tantawowa/hosanna-ui @tantawowa/hosanna-eslint-plugin @tantawowa/hsc`.
  Check the [versions](./references-npm.md#distribution-roles), resolve any peer
  conflicts and repeat `npm run setup`.
- **Hermes cannot find `rk`.** Run `npm ls @roku-sdk/tooling` from the
  app root. Restore dev dependencies with `npm ci --include=dev` and rerun
  setup and the regular build. Use [`--sdk`](./roku-hermes.md#stage-the-javascript-package)
  if you keep Roku tooling in a different project.
- **Unsupported Solid import.** Check the exact package name in
  `solid-extensions`. Use a named import from the [supported entry points](./solid-api.md#where-to-import-each-api).
  Keep SDK host paths out of TSX.
- **No generated Movies module.** Check the case of `solid/Movies.tsx`,
  its named export and `solid-entry`. Fix the first setup error in the
  authored file.
- **The build succeeded but the screen is blank.** Check the package path,
  [renderer diagnostics](./roku-hermes.md#sideload-and-check-the-result)
  and the first runtime error. Compare the same input on BrightScript.
- **A dialog in the [catalog example](./solid-catalog.md) disappears on a second visit in Hermes.** Older versions of
  Hosanna UI can retain a clip when reusing a group from a collection.
  [Install the matching packages](./solid-install.md#install-the-extension) with the updated
  UI. Run `npm run setup` and `npm run build:roku`, then
  [stage Hermes in a fresh directory](#try-experimental-hermes). Reopen
  Movies and check the dialog again.
- **A dialog loses its title or buttons only in the production preview.**
  [Keep class names in Vite](./workflow-fast-refresh.md#preview-a-production-build)
  and rebuild the emulator. Reopen the dialog and check that **Back**
  restores focus to the original button.
