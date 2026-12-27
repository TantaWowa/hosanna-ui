# Hosanna SolidJS

Add navigation, tabs, transitions, focus, dialogs, shelves, grids and
background Tasks to a Roku Solid screen hosted by Hosanna UI.

## Install

Use Node 24.17 or later in the 24.x line and npm 11. For a fresh app,
create the starter without installing its dependencies yet.

```bash
npx --yes --package @tantawowa/hosanna-tools@5.4.1 hst template:create my-app --template app --no-install
cd my-app
npm install --save-dev --save-exact @tantawowa/hosanna-solid@0.1.1
```

In an existing 5.4.1 starter, run just the last command. This installs
Roku's Solid, JSX, navigation and grid packages and the SDK tooling for
Hermes. For an older app, [upgrade the host and extension together](https://tantawowa.github.io/hosanna-ui/docs/solid-migration#add-one-screen-to-an-existing-hosanna-app).
Use Hosanna UI 2.7.0, Tools 5.4.1, the ESLint plugin 2.1.2 and HSC 2.3.0.
Solid 0.1.1 also accepts the HSC 1.x peer range starting at 1.61.0 for existing projects.

## Connect a screen

Add these settings to the app's `hosanna.json`.

```json
{
  "solid-entry": "solid/Movies.tsx",
  "solid-extensions": ["@tantawowa/hosanna-solid"]
}
```

Create `solid/Movies.tsx` next to the starter's `src/` folder.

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
  return <label text={'Tickets: ' + tickets()} />;
}
```

Run `npm run setup`. In your host view, import `Movies` from
`@hs-generated/solid/Movies` and `SolidScreen` from
`@hs-src/hosanna-solid/SolidScreen`. Present the screen with
`this.present(SolidScreen({ component: () => Movies() }), { animated: false })`.
The [installation guide](https://tantawowa.github.io/hosanna-ui/docs/solid-install)
shows exactly where to put the button and how to test OK and Back.

The package supplies declarations and a binding map. Tools resolves the
named imports during generation and the installed framework runs them.
Use the same TSX on both targets. Run setup after a clean `npm ci` too.

```bash
npm run build:roku
npx hst roku:hermes --input platforms/roku/src --output "$(mktemp -d)/renderer" \
  --entry 'src/app/StarterApp.ts#StarterApp' --diagnostics
```

The first command builds the regular BrightScript package. The second
optionally stages a separate [experimental Hermes developer build](https://tantawowa.github.io/hosanna-ui/docs/roku-hermes)
from that package. Keep the regular timer loop for Hermes. The Task still
runs in BrightScript. Use `--sdk` only to select a separate Roku SDK project.

To disable the extension, remove its imports and registration, then run
`npm uninstall @tantawowa/hosanna-solid` and `npm run setup`. Keep any Roku
packages your remaining screens import as direct app dependencies.

## Follow a hosted screen

`Application` and `Screen` share the existing Hosanna app and hosted screen.
Read the launch arguments with `useApp()`. Use `useScreen()` in a child to
access the screen's ID, visibility, input and dismiss action.

```tsx
import { createSignal } from '@roku-sdk/solid';
import { Application, Screen, onAppear, useApp, useScreen, useTimer } from '@tantawowa/hosanna-solid';

function Visit() {
  const app = useApp();
  const page = useScreen();
  const [seconds, update] = createSignal(0);
  onAppear(() => {
    update(0);
    useTimer().setInterval(() => update(seconds() + 1), 1000);
  });
  page.onKey((key, down) => {
    if (key !== 'back' || !down) return false;
    page.dismiss();
    return true;
  });
  return <label text={(app.launchArgs.contentId ?? page.id) + ' • ' + seconds() + ' s'} />;
}

export function Notes() {
  return <Application><Screen id="notes"><Visit /></Screen></Application>;
}
```

`onAppear` runs at first display and on each reveal. Covering the screen
ends that interval, clears its timer and calls `onDisappear`. The screen
retains its state until removal. Use `onCleanup` during render for final
release, or call `useTimer` there for work that should survive a cover.
`onSuspend` and `onResume` follow Roku Instant Resume events, including on
retained screens. Moving focus between controls leaves visibility unchanged.

Inside a `Tab` or `NavController` page, the same hooks follow the top page
of the selected history. Switching tabs or pushing a page ends the visible
interval. Switching back or popping starts another interval on the retained
page. Moving focus to the tab bar keeps the page visible. `page.dismiss()`
closes the enclosing Hosanna screen. To return one page, get `nav` from
`useNavigation()` during render and call `nav.pop()` in the handler.

## Author an extension

Ship the source as the package's public TypeScript entry. List the named
runtime bindings and any other required extensions in `package.json`.

```json
{
  "name": "@example/meter",
  "version": "1.0.0",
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

Export the functions in `index.tsx`. Use named imports from supported Roku
modules, required extensions or extensionless local files inside the package.
Tools checks the same source it lowers, including reactive JSX props.
Export interfaces normally and use `import type` to consume them.
Registered value names must be unique, including case-insensitive matches.

`useService<T>(name)` from `@tantawowa/hosanna-solid` looks up a required
service on the hosting application. The type parameter describes the service
registered by that app. Call it during render or inside a reactive owner.
A missing context or registration raises an error naming the service.
Keep the shared service alive and release only the work the hook started.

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

export function Meter(props: { count: number; seconds: number }) {
  return <label text={props.count + ' presses in ' + props.seconds + ' s'} />;
}
```

## Navigate between pages

`NavController` takes a screen factory, for example
`<NavController screen={Home} />`. For tabs, each `Tab` already owns a
history. Declare a fixed list of unique IDs and use the hooks inside its
pages. This example switches tabs with Left and Right and opens a story
with OK.

```tsx
import { onPress, useFocusable } from '@roku-sdk/navigation';
import { Tab, TabController, useNavigation, useTabs } from '@tantawowa/hosanna-solid';

function Story(props: { title: string }) {
  const nav = useNavigation();
  const tabs = useTabs();
  useFocusable({ onKey: {
    left: onPress(() => tabs.selectTab('north')),
    right: onPress(() => tabs.selectTab('city')),
    OK: onPress(() => nav.push(() => <label text={props.title} />)),
  } });
  return <label text={tabs.selectedTab() + '   /   Open ' + props.title} />;
}

export function Library() {
  return <TabController initialTab="north">
    <Tab id="north" screen={() => <Story title="Aurora" />} />
    <Tab id="city" screen={() => <Story title="Skyline" />} />
  </TabController>;
}
```

Pass a factory to `nav.push` to retain the current page or to `nav.replace`
to dispose it. Back or `nav.pop()` restores the previous page and its focus.
At the root, `pop()` does nothing and Back bubbles to the enclosing controller
or host. For a separate bar, pass a component to `tabBar` and call `useTabs()`
inside it. Set `skipFocusOnTabChange` to keep the bar focused until Down.

## Return focus after a dialog

Use these hooks inside a controller page, tab bar or Roku SDK focus boundary.
The controls share the SDK focus path with `useFocusable`. Here Right saves
the current target and moves to Help. Left returns to the saved target.
OK opens the app's regular Hosanna dialog. Back dismisses it before the
page can receive another Back.

```tsx
import { onPress } from '@roku-sdk/navigation';
import { NavController, useDialog, useFocus, useFocusManager, useFocusRestoration } from '@tantawowa/hosanna-solid';

function Home() {
  const focus = useFocusManager();
  const previous = useFocusRestoration('play');
  const dialog = useDialog();
  const play = useFocus({ focusId: 'play', onKey: {
    right: onPress(() => { previous.save(); focus.requestFocus('help'); }),
    OK: onPress(() => dialog.open({ title: 'Play', message: 'Ready to watch?' })),
  } });
  useFocus({ focusId: 'help', onKey: {
    left: onPress(() => previous.restore()),
    OK: onPress(() => dialog.open({ title: 'Help', message: 'Left returns to Play.' })),
  } });
  return <label text={dialog.isOpen() ? 'Dialog' : play.isFocused() ? 'Play' : 'Help'} />;
}

export function Player() {
  return <NavController screen={Home} />;
}
```

`play.requestFocus()` targets one mounted control. `focus.requestFocus(id)`
can also request a child that will mount later. It returns true for an
immediate move. A newer move, hide or disposal cancels the pending request.
`focus.focusedId()` reports the active child. Use your collection's `id`
or optional `focusId` for the whole collection. Within it, use
`jumpTo(rowId, itemId)` for a particular cell.

Navigation retains focus automatically. Use `save()` and `restore()` for
explicit moves within a boundary. If the saved target disappeared, restoration
tries the supplied fallback ID and then an eligible sibling.
`dialog.close()` dismisses only that handle's own dialog. The optional
`onClose` callback receives the zero-based button index, or `undefined`
after Back or programmatic dismissal. A hidden or disposed owner receives
no callback.

## Animate page changes

Set `transition` on `NavController` or `TabController` for a default across
that controller's pages. With tabs this affects navigation inside each tab.
Switching tabs stays immediate. Omit the transition for the original
synchronous behavior.

```tsx
import { onPress, useFocusable } from '@roku-sdk/navigation';
import { NavController, useNavigation, type NavigationTransition } from '@tantawowa/hosanna-solid';

const lift: NavigationTransition = {
  type: 'custom', duration: 360,
  enter: { translation: [0, 240], opacity: 0 },
  exit: { translation: [0, -80], opacity: 0 },
};

function Home() {
  const nav = useNavigation();
  useFocusable({ onKey: {
    OK: onPress(() => nav.push(() => <label text="Story" />)),
    left: onPress(() => nav.push(() => <label text="Credits" />, 'fade')),
    right: onPress(() => nav.push(() => <label text="Notes" />, lift)),
    down: onPress(() => nav.push(() => <label text="Photos" />, 'crossfade')),
  } });
  return <label text="OK   Story      Left   Credits      Right   Notes      Down   Photos" />;
}

export function Reader(props: { motion: boolean }) {
  return <NavController screen={Home} transition="slide" motion={props.motion} />;
}
```

Slide brings the new page in from the right. Fade shows the background
between pages. Crossfade changes both opacities together. For a custom
transition, `enter` describes the incoming page's starting offset in pixels
and opacity. The outgoing page moves toward `exit`. Both transforms are
relative to the authored layout. The default duration is 300 ms. Pass
`{ type: 'fade', duration: 500 }` to choose another duration.

An override on `push` or `replace` also applies in reverse on Back. Pass
`'none'` for one immediate change, including `nav.pop('none')`. Setting
`motion={false}` finishes any active animation and disables overrides.
History, visibility and focus follow the destination immediately. Only the
outgoing artwork stays for the transition. A removed page is disposed at
the end. A second command during motion settles on its destination immediately.

## Browse shelves and grids

Pass a cell component to each row. The native collection handles directional
input, scrolling and recycling. Read the cell's item and focus inside JSX so
the displayed content follows its current occupant.

```tsx
import { createSignal } from '@roku-sdk/solid';
import {
  CollectionView, Grid, Shelf, useCollection, type CollectionCellProps,
} from '@tantawowa/hosanna-solid';

interface Story { id: string; title: string; saved?: boolean }

function Tile(props: CollectionCellProps<Story>) {
  return <label width={props.width} height={props.height}
    color={props.focused() ? '0xFEB657FF' : '0xFFFFFFFF'}
    text={props.item.title + (props.item.saved ? '  Saved' : '')} />;
}

export function Library(props: { stories: Story[] }) {
  const [stories, setStories] = createSignal(props.stories);
  const library = useCollection<Story>();
  return <group>
    <label text={library.selected()?.item.title ?? 'Choose a story'} />
    <CollectionView id="library" controller={library} translation={[0, 80]}
      width={1600} height={800} rowSpacing={24}
      onItemSelected={entry => setStories(stories().map(story =>
        story.id === entry.item.id ? { ...story, saved: true } : story))}>
      <Shelf id="recent" items={stories()} cell={Tile} cellSize={[380, 160]}
        spacing={20} focus={{ animation: 'hybrid', entry: 'previous' }} />
      <Grid id="all" items={stories()} cell={Tile} cellSize={[380, 160]}
        spacing={20} columns={4} />
    </CollectionView>
  </group>;
}
```

Keep the row declarations and layout fixed. Use stable string IDs. Row IDs
must be unique ignoring case. Item IDs must be unique within each row. Supply a new
array and a new object for each changed item. Empty rows hide until data
arrives. Use `library.focused()` for the current position, `library.selected()`
for the last OK press and `library.jumpTo('all', story.id)` to move by ID.
Positions include the row ID, zero-based row and item indices, and the item.
A grid's index counts through the full array. The default shelf focus shown
above remembers its previous item when returning from another row.

## Load movies on a named Task

Configure `"tasks": { "default": 1, "cinema": 1 }` in the app's
`build-config/base.json`. For a Hosanna handler decorated with
`@commandCategory('Catalog')` and `@command('LoadMovies')`, the hosted screen
can import the generated enum directly.

```tsx
import { createSignal } from '@roku-sdk/solid';
import { Catalog } from '@hs-generated-async/AsyncManagerCommands';
import { createTaskResource, useCommand } from '@tantawowa/hosanna-solid';

type Movie = { title: string };

export function Movies() {
  const [categoryId] = createSignal('Drama');
  const Commands = { LoadMovies: useCommand<string, Movie[]>(Catalog.LoadMovies, 'cinema') };
  const [movies] = createTaskResource(() => categoryId(), Commands.LoadMovies);
  return <label text={movies.loading ? 'Loading...' : movies.error ? 'Try again' : movies()?.[0]?.title ?? 'No movies'} />;
}
```

The enum supplies the command name. The type arguments describe the input
and result expected from your handler. You can also pass the enum directly
with `createTaskResource<string, Movie[]>(categoryId, Catalog.LoadMovies, 'cinema')`.
Destructure `[movies, controls]` and call `controls.refetch()` to retry.
Changing the source cancels the previous request. A source of `false` or
`undefined` pauses loading.

For a single request, call `const dispatch = useTask('cinema')` inside the
component, then `const job = dispatch<Movie[]>(Catalog.LoadMovies, categoryId())`.
Read `job.promise` and use `job.cancel()` to reject a pending request.
Disposal cancels just this owner's work. Running handlers can use
`command.cancellationToken.onCancel` to stop their operation. A blocking
handler can finish before the Task processes cancellation. Late results are
ignored. Missing pools and unknown commands produce request errors.
