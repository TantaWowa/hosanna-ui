---
id: solid-migration
title: Migrate a Roku Solid app or screen
description: Keep an existing Roku SDK Scene or move one TSX component into a Hosanna app while preserving the current navigation stack and Back behavior.
---

# Migrate a Roku Solid app or screen

Migrating a screen means changing who launches it, supplies its data or
handles its input. You can move one screen into Hosanna while the rest
of the app keeps its current navigation.

**Just trying Hermes?** For an existing Hosanna-hosted screen,
[switch the build you launch](./roku-runtimes.md#switch-runtimes).
You can keep the same TSX and extensions. Check the
[renderer limits](./roku-hermes.md#current-limits) for custom features.

For a screen migration, choose one route you can repeat in the original
app. Record the selected item, the page it opens and where **Back**
returns. Then choose who should own that route.

| Starting point | First change | What stays in place |
| --- | --- | --- |
| A Roku SDK Solid app with its own Scene | [Try a standalone build](#keep-your-roku-scene) | The Scene, anchor descriptors, field bindings and TSX modules |
| A Roku SDK component you want to use in BaseApp | [Extract a named component](#move-an-anchor-into-baseapp) | Its SceneGraph JSX and supported Solid primitives |
| An existing Hosanna app | [Present one Solid screen](#add-one-screen-to-an-existing-hosanna-app) | The app's launch path, navigation stack, tabs and services |

Start with a regular BrightScript build for SceneGraph 1.3 so you can
check one change at a time. Standalone builds use their own Scene.
Hosted builds put Hosanna’s `BaseApp` in charge of launch and input.

## Keep your Roku Scene

Follow [Build the baseline](./solid-standalone.md#build-the-baseline) to prepare
the matching tools and Roku SDK checkout. From the Hosanna UI root, set
`app` to the directory containing your app's `src/` and `pkg/`. Keep the
original build available for comparison.

```bash
app="/path/to/your-roku-app"
out="$(mktemp -d)"
SOLID_OUTPUT="$out" node test/solid-catalog/build.mjs "$sdk" --app "$app"
cat "$out/external-app.json"
```

The packager expects one entry (`src/index.ts` or `src/index.tsx`) and one
XML Scene. Check that the report lists each expected anchor and its inputs.
Review any `unsupported:` entries under `requires` before exercising routes
that need those services. If your app already sends `AppLaunchComplete`,
append `--app-launch-beacon` to the build command.

The script supplies its own launcher and development manifest and skips
your project's build hooks. Compare the ZIP's assets, native components
and manifest with your original package. Then
[launch the standalone ZIP](./solid-standalone.md#launch-on-roku) using
`"$out/external-app.zip"` and repeat your route. If the existing Scene
meets your needs, you can stop here.

## Move an anchor into BaseApp

An **anchor** connects a Solid tree to a SceneGraph component. To reuse
that UI inside a Hosanna screen, replace the anchor’s input fields with
component props. The host supplies the values when it presents the screen.

Here’s an example of the original standalone code. It reads a story
description from the Scene’s `synopsis` field. If you’re starting from a
Hosanna app, skip this block and create the hosted component below.

```tsx
import { defineAnchorNode, FieldType, type AnchorNodeImplementation } from '@roku-sdk/rsg-ts';

const descriptor = {
  componentName: 'StoryInfo',
  extends: 'Group',
  inputFields: { synopsis: FieldType.String('') },
  outputFields: {},
};

const StoryInfo: AnchorNodeImplementation<typeof descriptor> = inputs => (
  <label width={1480} height={480} wrap={true} text={inputs.synopsis} />
);

export default defineAnchorNode(descriptor, StoryInfo);
```

For a hosted screen, leave the descriptor and registration in the original
app. Put the reusable UI in `solid/StoryInfo.tsx` alongside the Hosanna
app's `src/` folder. Export a named function with typed props. Here the
host passes the selected story's description when it opens the screen.

```tsx
export function StoryInfo(props: { synopsis: string }) {
  return (
    <group>
      <rectangle width={1920} height={1080} color="#091521" />
      <label translation={[160, 180]} width={1480} height={480}
        wrap={true} text={props.synopsis} />
      <label translation={[160, 760]} text="Back to details" color="#83F2C9" />
    </group>
  );
}
```

The string prop is a snapshot of the selection. If data can change while
the screen is open, pass a signal accessor and read it in JSX. For a larger
component, check these dependencies before moving more code.

| Standalone dependency | Hosted equivalent |
| --- | --- |
| Anchor output field | A typed callback prop supplied by the host |
| Scene launch fields or key observer | `launchArgs` and `onKey` from [SolidScreen](./solid-api.md#solidscreen) |
| Direct `fetch` call | An app request passed to [createResource](./solid-api.md#load-data-with-createresource) |
| Existing FlexGrid | Review [hosted grid limits](./solid-collections.md#layout-and-limits) before moving the grid. |
| Default imports or SDK runtime services | Use named, extensionless local imports and [supported SDK imports](./solid-api.md#where-to-import-each-api). Pass app callbacks or [borrow a service](./solid-screen.md#use-the-existing-app-and-screen). |

## Add one screen to an existing Hosanna app

Try adding a **Story** button to the starter’s existing Details screen.
It opens the selected title’s description in Solid. Both **Home** and
**Browse** can use the new screen without changing their navigation.

Work on a development copy. For a [new starter](./solid-install.md#new-hosanna-app),
install `@tantawowa/hosanna-solid` once and skip the upgrade command.
For an older app, upgrade the SDK, Tools, lint plugin and compiler with
the extension in one command from the app root.

```bash
npm install --save-dev --save-exact \
  @tantawowa/hosanna-ui@2.6.5 @tantawowa/hosanna-tools@5.4.0 \
  @tantawowa/hosanna-eslint-plugin@2.1.1 @tantawowa/hsc@1.61.0 \
  @tantawowa/hosanna-solid@0.1.0
```

If you tested local archives, this replaces the corresponding `file:`
references. Check `package-lock.json` into version control. If the app
already declares Roku SDK packages, align them with the versions used by
Hosanna SolidJS (2.20.0 and FlexGrid 3.5.0). The starter also preserves
[view names in production previews](./workflow-fast-refresh.md#preview-a-production-build).

Create [the hosted StoryInfo component](#move-an-anchor-into-baseapp)
in `solid/StoryInfo.tsx` if you haven’t already. Use the named function
that accepts a `synopsis` prop.

Merge `"solid-entry": "solid/StoryInfo.tsx"` into `hosanna.json`. If you
already have an entry, import and export `StoryInfo` by name from that file
as described in [Register the entry](./solid.md#register-the-entry).
Run `npm run setup` in the starter. In an app without that script, use
`npx hst sdk:install` followed by `npx hst generate:all --rootFolder ./src`.

In `src/app/DetailsScreen.ts`, add the following imports. The starter
already imports `Key`.

```ts
import { StoryInfo } from '@hs-generated/solid/StoryInfo';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
```

Add this method to `DetailsScreenView`. `present` pushes the Solid screen
onto the [existing navigation stack](./ui-and-interaction-navigating-between-screens.md).
The callback closes only that screen. It consumes the Back press so the same
event cannot also dismiss Details.

```ts
private openStory(): void {
  let item = findCatalogItem(this.mediaId);
  if (!item) item = catalog[0];
  const synopsis = item.description;
  this.present(SolidScreen({
    id: 'storyInfo',
    component: ({ onKey, dismiss }) => {
      onKey((key, pressed) => {
        if (!pressed || key !== Key.Back) return false;
        dismiss({ animated: false });
        return true;
      });
      return StoryInfo({ synopsis });
    },
  }), { animated: false });
}
```

Append this button after `detailsBack` in the `detailsActions` group. In
`assets/meta/app.config.json`, increase `starter.detailsActions.normal.width`
from `700` to `940` to fit three 300-unit buttons and two 20-unit gaps.

```ts
Button({ id: 'readStory', text: 'Story', styleKey: 'starter.secondaryButton' })
  .onClick(() => this.openStory()),
```

If the new screen later grows its own [Solid tabs](./solid-api.md#mountsolidtabs),
let the selected tab handle Back first. Keep the outer `onKey` callback
as the fallback at the tab root.

## Move from callbacks to extensions

Existing hosted screens keep working without extensions. To migrate one
screen, [install the optional package](./solid-install.md#install-the-extension)
and add `"solid-extensions": ["@tantawowa/hosanna-solid"]` beside your
existing `solid-entry` in `hosanna.json`. Keep the host’s `SolidScreen`.
Change one interaction at a time and run `npm run setup` after each change.

| Current code | Change in TSX |
| --- | --- |
| `onKey` and `dismiss` passed down as props | [Use the screen handle](./solid-screen.md). Remove a redundant fallback only after verifying Back. |
| Host-provided tab mount | [Declare the tabs](./solid-navigation.md) and keep a single owner for each history. Preserve tab IDs, bar focus and the initial tab. |
| Host passes a load function to `createResource` | [Bind the existing command](./solid-tasks.md) and remove the extra prop when cancellation and retry work. |
| Host supplies rows and cells | Keep [mountSolidCollection](./solid-collections.md#mountsolidcollection) for a native data source. For TSX arrays, [declare rows](./solid-catalog.md) with stable IDs. |
| An app subclass overrides suspend or resume | Call `super.onRokuSuspend(args)` and `super.onRokuResume(args)` in the respective overrides to keep [mounted pages informed](./solid-screen.md#distinguish-visibility-focus-and-suspension). |

Try rapid Back during motion, return from a dialog, switch tabs during a
load and dismiss while the Task is pending. Check the selected ID, focus
and offset against the original route. To roll back, restore the old
callbacks before [removing the package](./solid-first-screen.md#disable-or-remove-an-extension).

## Check the return path

These checks use the **Story** button added above. If you’re migrating
another screen, repeat the route you recorded at the start.

Run the starter's checks and launch the Roku emulator from the app folder.

```bash
npm run typecheck
npm run lint
npm run build:roku
npm run dev
```

1. Open a title from Home. From **Play preview**, press **Right** twice
   and **OK**. Check that Story shows the selected title's description.
2. Press **Back** once. Details should still be open. Press **Back** again
   and check the original Home selection and scroll position.
3. Repeat from Browse with a different title. Verify the description
   changes and the existing preview still opens from Details.

To undo this trial, remove the button, method and imports, restore the
group width and remove the Story entry or its registration. Run setup
again to clear obsolete generated files. Keep any other Solid screens
registered. If this was the only trial feature, restore the original
package files and lockfile, reinstall dependencies and rerun setup.
