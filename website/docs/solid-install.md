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

:::info Before you install

**Use local builds for this extension.** The npm release of Hosanna UI
2.6.4 includes a Solid host, but the published Tools 5.3.2 lacks extension
generation. `@tantawowa/hosanna-solid` has no public npm release yet.
Use the matching local packages below. The examples use Hosanna UI
revision `2bc220c`, Tools built at that revision, HSC 1.61.0 and Roku
SDK 2.20.0.

:::

Use this guide when `BaseApp` owns your Scene. If your own XML Scene mounts
Roku SDK anchors, follow the [standalone BrightScript guide](./solid-standalone.md).
If you already have a hosted screen, you can keep its [callback API](./solid-api.md)
and enable extensions one screen at a time.

![A hosted Solid screen is generated once. BrightScript runs the regular build, while a separate developer package runs the UI on Hermes and keeps the native Task.](/img/diagrams/solid-hosted-builds.svg "diagram:solid-hosted-builds")

## Install the extension

Start with Node 24.17.0 or later in the 24.x line. Choose one setup.
Both lead to a starter with the same `solid/Movies.tsx` entry.

### Build from source

Follow the [local starter setup](./workflow-local-toolchain.md) through
**Check the app**, including the hosted Solid dependencies. Keep that
shell open in `$proof/consumer`. For an existing app,
[install the matching UI, Tools, linter and Roku dependencies](./solid-migration.md#add-one-screen-to-an-existing-hosanna-app)
first. If you opened a new shell, set `repo` to the absolute path of that
source checkout and `proof` to the absolute path of the folder containing
`packs/`. Run the commands from the app root.

```bash
npm pack "$repo/packages/solid" --pack-destination "$proof/packs"
npm install --save-dev --save-exact "$proof"/packs/tantawowa-hosanna-solid-*.tgz
mkdir -p solid
```

This fourth archive contains the public declarations and the names that
connect them to Hosanna UI. Continue with [Register a screen](#register-a-screen).

### Start with four local archives

Already have a matched set? You can create a starter without a framework
checkout. Start in a directory containing `packs/` with just one archive
each for Hosanna UI, Tools, the ESLint plugin and Hosanna SolidJS. The
tested archives were UI `2.6.4-next`, Tools `5.3.2`, ESLint plugin
`2.1.0` and Solid `0.1.0-next.0`, all from the same revision. Use an
empty destination for `consumer/`.

```bash
proof="$PWD"
mkdir -p "$proof/scaffold"
cd "$proof/scaffold"
npm install --no-fund --no-audit ../packs/tantawowa-hosanna-tools-*.tgz
./node_modules/.bin/hst template:create "$proof/consumer" --template app --no-install --no-git
cd "$proof/consumer"
npm install --save-dev --save-exact ../packs/*.tgz \
  @roku-sdk/solid@2.20.0 @roku-sdk/components@2.20.0 \
  @roku-sdk/navigation@2.20.0 @roku-sdk/rsg-ts@2.20.0 @roku-sdk/flex-grid@3.5.0
mkdir -p solid
```

Keep `packs/` beside `consumer/`. The lockfile points to the archives.
If you move the app, preserve those relative paths.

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

Run the following in the starter. The subshell installs the Roku SDK tooling
outside the app. Stop on an installation error. Use a fresh output directory for each stage.

```bash
trial="$(mktemp -d)"
mkdir "$trial/sdk"
(
  set -e
  cd "$trial/sdk"
  npm init -y
  npm install --save-exact @roku-sdk/tooling@2.20.0
)
npx hst roku:hermes \
  --input platforms/roku/src \
  --output "$trial/renderer" \
  --sdk "$trial/sdk" \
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
3. To remove the dependency as well, run `npm uninstall @tantawowa/hosanna-solid`.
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

- **Install failed or the binding is missing.** Compare the [package revisions](./workflow-local-toolchain.md#check-the-app).
  A matching version number alone can point to a different build. Install
  all four archives from one revision and run `npm run setup` again.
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
