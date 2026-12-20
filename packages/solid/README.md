# Hosted Roku Solid extensions

This experimental package contains the public declarations and bindings for
hosted Solid screens. Use matching local builds of Hosanna UI and Tools.
The installed framework owns the runtime and the existing Solid screen owns
the reactive lifetime. The same generated modules run on BrightScript, the
Roku browser emulator and the experimental Hermes build.

From a Hosanna UI checkout, pack the declarations and the independent meter
fixture into a directory outside the repository.

```sh
packs="$(mktemp -d)"
npm pack ./packages/solid --pack-destination "$packs"
npm pack ./packages/tools/__tests__/solid-extension --pack-destination "$packs"
```

In a hosted Solid app with Roku SDK declarations installed, run
`npm install --save-dev "$packs"/*.tgz`. Add the packages once beside the
existing entry in `hosanna.json`.

```json
{
  "solid-entry": "solid/Counter.tsx",
  "solid-extensions": ["@tantawowa/hosanna-solid", "@example/meter"]
}
```

Import the package names directly from TSX. For example, pass the live count
from a counter to this child.

```tsx
import { Meter, useElapsed } from '@example/meter';

export function Status(props: { count: number }) {
  const seconds = useElapsed();
  return <Meter count={props.count} seconds={seconds()} />;
}
```

Run `npm run setup` in the app starter. This links the SDK and runs
`hst generate:all`, which checks the authored TSX and writes the runtime
modules and host types under `src-generated`. To remove the example, restore
the previous screen and configuration, run
`npm uninstall @example/meter @tantawowa/hosanna-solid` and rerun setup.
Generation removes its obsolete files. Apps without extensions need no
additional packages or configuration.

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
