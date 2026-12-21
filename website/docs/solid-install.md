---
id: solid-install
title: Install Hosanna SolidJS
description: Open a typed Solid screen from the app starter, build it for BrightScript and stage the same screen for experimental Roku Hermes.
---

# Install Hosanna SolidJS

Open **Movies**, press **OK** twice and press **Back**. The box office
counts two tickets and closes. Reopen it and the count starts at zero.
You’ll use `useScreen` from `@tantawowa/hosanna-solid` to handle both keys
without passing callbacks from your app.

Use this guide when `BaseApp` owns your Scene. If your own XML Scene mounts
Roku SDK anchors, follow the [standalone BrightScript guide](./solid-standalone.md).
If you already have a hosted screen, you can keep its [callback API](./solid-api.md)
and enable extensions one screen at a time.

![A hosted Solid screen is generated once. BrightScript runs the regular build, while a separate developer package runs the UI on Hermes and keeps the native Task.](/img/diagrams/solid-hosted-builds.svg "diagram:solid-hosted-builds")

## Install the extension

Use Node 24.17.0 or later in the 24.x line and npm 11. Create the app with
`--no-install` so the next command installs Solid with the starter's dependencies.

```bash
npx --yes --package @tantawowa/hosanna-tools@5.4.0 hst template:create my-app --no-install
cd my-app
npm install --save-dev --save-exact @tantawowa/hosanna-solid@0.1.0
mkdir -p solid
```

Already in a Tools 5.4.0 starter? Run just the last two commands. For an
older app, [upgrade the host and extension together](./solid-migration.md#add-one-screen-to-an-existing-hosanna-app).

**One install covers both runtimes.** The starter pins Hosanna UI 2.6.5,
Tools 5.4.0, the ESLint plugin 2.1.1 and HSC 1.61.0. Hosanna SolidJS brings
in the Roku SDK packages and the `rk` tool for Hermes. Keep the default
npm install layout and commit the lockfile.

[`@tantawowa/hosanna-solid`](https://www.npmjs.com/package/@tantawowa/hosanna-solid)
supplies the public types and tells Tools where to find each implementation
in Hosanna UI. Enable it in `hosanna.json` in the next step. A hosted
screen using only [callbacks](./solid.md#add-a-counter-to-baseapp) can
use the same install and omit `solid-extensions`.

## Register a screen

Create `solid/Movies.tsx` next to the starter’s `src/` directory.

```tsx
import { createSignal } from '@roku-sdk/solid';
import { useScreen } from '@tantawowa/hosanna-solid';

export function Movies() {
  const screen = useScreen();
  const [tickets, setTickets] = createSignal(0);
  screen.onKey((key, pressed) => {
    if (!pressed) return false;
    if (key === 'ok') setTickets(tickets() + 1);
    else if (key === 'back') screen.dismiss({ animated: false });
    else return false;
    return true;
  });
  return (
    <group>
      <rectangle width={1920} height={1080} color="#101C32" />
      <label translation={[140, 160]} text={'Tickets: ' + tickets()} />
      <label translation={[140, 240]} text="OK adds a ticket. Back closes the box office." />
    </group>
  );
}
```

Keep the signal import from Roku. The extension supplies the enclosing screen
handle. Checking `pressed` counts only the press, so the release cannot add a
second ticket. You can also [author a component and hook](./solid-extensions.md)
in a separate package and enable it beside this one.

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

Run `npm run setup`. Hosanna Tools links the SDK, checks the authored TSX
and generates a typed module. In `src/app/AppShell.ts` add two imports.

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

The host presents the generated component. The TSX imports public packages.
Leave `src-generated/` unchanged.

## Build for BrightScript

From the starter, run the checks and build the regular Roku package.

```bash
npm run typecheck
npm run lint
npm run build:roku
```

Look for `rsg_version=1.3` in `platforms/roku/src/manifest`. To check
the interaction locally, run `npm run dev` and open the Roku emulator URL.
Wait for the initial generation and any page reload to finish. From the
Home rail press **Up → Right → Right → Enter**, then **Enter** twice.
Check for **Tickets: 2**. Press **Backspace**, reopen Movies and check for
**Tickets: 0**. Stop the server when done.

For hardware, [prepare a Roku](./environment-setup-building-for-roku.md#prepare-a-device).
Reserve shared hardware through Device Deck before connecting. Use the leased
address as `ROKU_IP`, keep the developer password private and release the
device when finished, including on failure.

```bash
npx hst roku:run --ip "$ROKU_IP" --source-root platforms/roku/src --deploy-timeout-ms 60000
```

Use **OK** and **Back** on the Roku remote. Keep this build available for
the next step.

## Try experimental Hermes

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

Check for `HS_JS_READY`, wait for the menu, then repeat the ticket count and
Back sequence. A staged manifest confirms the build. Seeing the screen and
handling input confirm the running app. If your app filters deployed files,
include `source/compiled/index.js`. To return to BrightScript, run the
[regular sideload command](#build-for-brightscript) again.

## Disable or remove an extension

1. Replace uses of the package and remove its imports. For this example,
   remove the Movies button and the two host imports, restore the menu
   position and width, and delete
   `solid/Movies.tsx`. To keep a hosted screen without extensions, use the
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
- **A dialog disappears on a second visit in Hermes.** Older versions of
  Hosanna UI can retain a clip when reusing a group from a collection.
  [Install the matching packages](#install-the-extension) with the updated
  UI. Run `npm run setup` and `npm run build:roku`, then
  [stage Hermes in a fresh directory](#try-experimental-hermes). Reopen
  Movies and check the dialog again.
- **A dialog loses its title or buttons only in the production preview.**
  [Keep class names in Vite](./workflow-fast-refresh.md#preview-a-production-build)
  and rebuild the emulator. Reopen the dialog and check that **Back**
  restores focus to the original button.
