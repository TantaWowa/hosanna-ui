---
id: solid-api
title: Hosted Solid APIs
description: Connect typed Roku Solid components to BaseApp, choose supported reactive APIs, route remote keys and manage independent screen histories.
---

# Hosted Solid APIs

A **hosted Solid screen** lets a Hosanna app present a TSX component.
`BaseApp` supplies remote input, navigation and timers. Your component
decides what to display and holds its own state. This page describes the
experimental APIs on each side of that boundary.

- To try the host APIs, [build a counter with callbacks](./solid.md#add-a-counter-to-baseapp).
  Use this approach when the app already manages navigation and services.
- To use those services directly from TSX, [add a screen with hooks](./solid-first-screen.md).
- If your own Scene launches the app, use the [standalone SDK guide](./solid-standalone.md)
  instead.

Both hosted approaches use the same imports when you
[switch Roku runtimes](./roku-runtimes.md#switch-runtimes).

The <a href="/hosanna-ui/api/modules/Solid.html" data-noBrokenLinkCheck>generated Solid reference</a>
covers the TypeScript host. For the optional TSX components and hooks,
[install Hosanna SolidJS](./solid-install.md) and use the
[screen](./solid-screen.md), [navigation](./solid-navigation.md),
[focus](./solid-focus.md), [Task](./solid-tasks.md) and
[collection](./solid-catalog.md) guides.

## Where to import each API

Write the component in a `.tsx` file. Register it with
[`solid-entry`](./solid.md#register-the-entry) and run `npm run setup`
in the starter. The **host** is the TypeScript code that imports the
generated component and presents it. Keep host imports in `src/`.

| File | Imports |
| --- | --- |
| TypeScript host under `src/` | `SolidScreen` from `@hs-src/hosanna-solid/SolidScreen` and a named component from `@hs-generated/solid/<module>`. |
| Host with tabs | `mountSolidTabs`, `SolidTabOptions` and `SolidTabActions` from `@hs-src/hosanna-solid/SolidTabs`. |
| Host with native rows | `mountSolidCollection`, `withSolidRowFocus` and [cell and focus types](./solid-collections.md) from `@hs-src/hosanna-solid/SolidCollectionView`. |
| TSX entry and local components | Named imports from `@roku-sdk/solid`, `@roku-sdk/navigation` and the supported [FlexGrid modules](./solid-collections.md). Pass host functions through props. |
| Hosted TSX with extensions | Named values and types from `@tantawowa/hosanna-solid` and other [installed and enabled packages](./solid-extensions.md). Call `useService<T>(name)` for a required app service. |
| Hosted app TSX with the Task hooks enabled | Named command enums from `@hs-generated-async/AsyncManagerCommands`. [Define the handler](./solid-tasks.md) in the app first. |

Keep local implementation modules under the directory containing the
`solid-entry` file. To share a type with the Task handler, use an app-owned
[declaration file](./solid-tasks.md#register-the-command).
Use extensionless imports such as `import { Card } from './Card'` and named
exports. Hosted generation rejects default exports, namespace imports,
direct `export { Card } from './Card'` statements, `require` and dynamic imports. The generator
checks TSX against the installed Roku declarations, then emits typed modules
for the host. It reports unsupported imports and type errors in the authored
source. Put text in `<label text="Title" />` instead of a bare JSX text node.

## SolidScreen

`SolidScreen({ component })` returns a view description you can
[present from a Hosanna view](./ui-and-interaction-navigating-between-screens.md).
The `component` callback receives `SolidScreenProps` from
`@hs-src/hosanna-solid/host` and returns the generated component's output.

| Prop | Contract |
| --- | --- |
| `launchArgs` | Read-only BaseApp launch arguments, including optional `contentId` and `mediaType`. |
| `onKey(handler)` | Replace the screen's fallback handler. The handler receives a Hosanna `Key` and a boolean for press (`true`) or release (`false`). Return `true` to consume the event or `false` to pass it to Hosanna. |
| `dismiss(options?)` | Close the outer screen. Pass `{ animated: false }` to skip animation. The screen must be active and in the focus chain. |

The first appearance mounts one Solid root. Covering the screen or
hibernating its renderer preserves that root and its state. When the screen
unmounts, Hosanna disposes the root. Opening a new instance starts fresh.

Hosted `setTimeout` and `setInterval` use [BaseApp's clock](./roku-runtimes.md). Timers
created while a component or effect runs are cleared when that owner is
disposed. A timer started later in an event callback can outlive that scope.
Keep its handle and call `clearTimeout` or `clearInterval` during cleanup.

## SolidJS primitives in hosted TSX

These named imports are available with `@roku-sdk/solid` 2.20.0 and the
Hosanna adapter. Use `import type` for `Component`, `Accessor`, `Setter`,
`Signal` and `JSX`. In authored TSX, import these types from
`@roku-sdk/solid`. The extension package’s own `.d.ts` files import
`JSX` from `@roku-sdk/solid/jsx-runtime`. The adapter implements a
subset of SolidJS 1.x.

| Imports | Behavior in Hosanna |
| --- | --- |
| `createSignal`, `createMemo`, `createEffect` | Read an accessor to track a dependency. Signal setters accept a value or updater. Object equality uses identity by default. |
| `batch`, `untrack`, `on`, `createSelector` | Group writes, read without subscribing, track one explicit source with optional `defer`, or test a key against the current value. |
| `onMount`, `onCleanup`, `createRoot` | Run once after setup, release work with its owner, or create an independent root. If you create a root, retain and call its disposer. |
| `createContext`, `useContext`, `createUniqueId` | Supply values through a provider, read the nearest value, or create an ID. |
| `createStore` | Update a record or array with a setter. Path updates support up to three keys and invalidate reads of the whole store. |
| `Show`, `Switch`, `Match`, `Dynamic` | Select a branch or component. A keyed `Show` passes its value to the child function. An unkeyed `Show` passes an accessor. |
| `For`, `Index` | Render children from a list. Changing the list can recreate children. Use [CollectionView](./solid-collections.md) for recycled shelves. |
| `createResource` | Track a request and expose its value, loading state and errors. |
| `startTransition`, `useTransition` | The adapter batches the callback synchronously. The pending accessor reflects outstanding resources across the reactive runtime. |
| `Suspense`, `ErrorBoundary` | `Suspense` renders its children directly. `ErrorBoundary` catches synchronous errors while creating children. Render resource loading and failure states explicitly. |

Importing `solid-js` directly or using other SDK exports such as
`createComputed`, `splitProps` or `useModal` fails hosted generation.

### Signal updates

Read signals inside the JSX expression, memo or effect that should track them.
In `const [count, setCount] = createSignal(0)`, both `setCount(1)` and
`setCount(previous => previous + 1)` write a new value. Supply
`{ equals: false }` as the second argument to notify on every write, or
pass an `equals(previous, next)` comparator to skip equivalent values.

On Roku, comparing objects by identity uses
[`roUtils.IsSameObject`](https://developer.roku.com/dev/docs/routils),
available from Roku OS 15.0.

Hosanna's reactive graph is synchronous and local to each interpreter.
`batch` groups writes until the outer batch ends. `untrack` reads a value
without adding it as a dependency. Use `onCleanup` inside an effect for
work that must end when the effect reruns or its owner is disposed.

### Load data with createResource

Use `createResource` to reload a value when an input changes, such as a
title selected by ID. The component below needs a `contentId` and a
`load` function that returns the title. Have the host supply the function
through props. Hosted TSX cannot call global `fetch`. For work that
should run in the background, use a [cancellable Task resource](./solid-tasks.md).

```tsx
import { createResource, type Component } from '@roku-sdk/solid';

type TitleProps = { contentId?: string; load: (id: string) => Promise<string> };

export const Title: Component<TitleProps> = props => {
  const [title] = createResource(() => props.contentId, id => props.load(id));
  return <label text={title.error ? 'Could not load title'
    : title.loading ? 'Loading…' : title() ?? 'Choose a title'} />;
};
```

`createResource(load)` loads once. With `createResource(source, load)`, a
source value of `false` or `undefined` skips the request. The accessor exposes
`loading`, `error`, `latest` and `state`. A refresh can keep the last value
visible. Destructure `[title, { refetch, mutate }]` to reload or set a value.

Changing the source or disposing its owner detaches the old listener. The
underlying request can still run. Use `onCleanup` to cancel or settle any work
that should end with this page. The [hosted walkthrough](./native-development-roku-solid.md)
shows a request completing on a hidden tab and a request cancelled on Back.

## Focus and remote input

With Hosanna SolidJS, [useFocus](./solid-focus.md) works inside a
controller page, tab bar or SDK boundary. For SDK focus tools, import
from `@roku-sdk/navigation`. Put one `RootFocusBoundary` around the controls
unless a controller or `mountSolidTabs` supplies it. Nest `FocusBoundary`
for a group. Use stable objects for `focusId` and pass the same object to
the parent's `initialFocus`. Set `navigation` to `"horizontal"` or
`"vertical"`, or use `navigationMap` to connect specific neighbors.

- `useFocusable({ focusId, onKey })` registers a control. Use `isFocused()`
  to paint focus, `focus()` to request it and `hasReturnFootprint()` to mark
  the remembered control while its branch is inactive.
- `useFocusActions()` reads the enclosing boundary. Use `focusedId()` and
  `setFocus(id)` to save and restore its selected child. Use `isActive()`
  to check whether this branch currently receives input.

The focused control gets the key first. Each enclosing boundary can handle
movement or run `onUnhandledKey`. With the extension, active
`useScreen().onKey` handlers run next, newest first. Unhandled input
reaches the `SolidScreen` fallback and then the surrounding Hosanna view.

![An unhandled key passes from the focused control through enclosing focus boundaries to SolidScreen and then to Hosanna.](/img/diagrams/solid-key-routing.svg "diagram:solid-key-routing")

| Handler | OK key | How to pass a key on |
| --- | --- | --- |
| Roku navigation key map | `OK` | Return `bubble` from `@roku-sdk/navigation`. Any other return value, including `false`, consumes the event. `onPress(fn)` calls `fn` on press and consumes the release. |
| `useScreen().onKey` and `SolidScreen` fallback | `'ok'` | Return `false` for each press or release that Hosanna should handle. |

## ScreenControllerContext

Read `const screens = useContext(ScreenControllerContext)` inside a tab
page or a descendant of `ScreenControllerProvider`. Import `useContext` from
`@roku-sdk/solid` and the context and provider from `@roku-sdk/navigation`.
Pass a factory such as `() => <Details />` when adding a page.

| Method | Effect |
| --- | --- |
| `pushScreen(factory)` | Add a page above the current one. The covered page keeps its state. |
| `popScreen()` | Dispose the top page and reveal the preceding one. A tab keeps its root page. |
| `setScreen(factory)` | Replace only the top page, preserving earlier history. Start the stack if it is empty. |
| `resetScreen(factory?)` | Release the stack and start with the factory or the provider's fallback. |
| `getScreen()` | Render the stack from bottom to top, or the fallback when empty. Paint a background on a page that should hide the one below. |
| `onScreenCovered(fn)`, `onScreenUncovered(fn)` | Register callbacks on the current top entry for a push above it or a pop back to it. |

For a single stack, wrap your page controller in
`<ScreenControllerProvider fallback={() => <Home />}>` inside the root focus
boundary. Render `{screens.getScreen()}` in that controller. Handle Back on
the pushed page and restore the previous focus ID before calling
`popScreen()`. Tabs handle stack rendering, focus restoration and Back for you.

## mountSolidTabs

Use `mountSolidTabs(options)` when the TypeScript host supplies tab
navigation to a TSX component. To declare tabs entirely in TSX with
Hosanna SolidJS, use [TabController](./solid-navigation.md).

The host creates one history per tab inside a `SolidScreen`.
It joins an existing focus boundary or supplies a root. A tab mounts on its
first selection. Changing tabs preserves the page stack and focus path.
A hidden tab can receive data, but focus requests from that page are ignored.

| `SolidTabOptions` field | Behavior |
| --- | --- |
| `tabs` | Supply at least one `{ id, screen }` pair. Each ID must be unique and nonempty. The screen function receives `SolidTabActions`. |
| `initialTab` | Choose a declared ID. Defaults to the first tab. |
| `tabBar` | Render your bar with the same actions. Read `selectedTab()` and call `selectTab(id)`. Selecting the current tab or an unknown ID does nothing. |
| `skipFocusOnTabChange` | By default, selection enters the page. Set to `true` to keep focus in the bar until Down. |
| `onTabSelected` | Receive the selected ID on initial selection and each change. |

### Add two tabs to a starter

Use a [fresh starter with the Solid dependencies](./solid-install.md#new-hosanna-app).
Create a `solid` folder next to `src` and add `Library.tsx` inside it.
The component asks the host for a function that mounts two tabs. Its bar handles **Left** and
**Right**. **Down** enters the selected page.

```tsx
import { onPress, ScreenControllerContext, useFocusable } from '@roku-sdk/navigation';
import { useContext, type Component, type JSX } from '@roku-sdk/solid';

type Actions = { selectedTab: () => string; selectTab: (id: string) => void };
type Props = {
  mount: (options: {
    tabs: { id: string; screen: () => JSX.Element }[];
    tabBar: Component<Actions>;
    skipFocusOnTabChange: boolean;
  }) => JSX.Element;
};

const Bar: Component<Actions> = props => {
  const { isFocused } = useFocusable({ onKey: {
    left: onPress(() => props.selectTab('Home')),
    right: onPress(() => props.selectTab('Search')),
  } });
  return <label translation={[120, 100]} text={props.selectedTab()}
    color={isFocused() ? '#83F2C9' : '#FFFFFF'} />;
};

const Page = () => {
  const screens = useContext(ScreenControllerContext);
  const { isFocused } = useFocusable({ onKey: {
    OK: onPress(() => screens.pushScreen(() =>
      <label translation={[120, 260]} text="Details — Back to return" />)),
  } });
  return <label translation={[120, 180]} text="OK to open details"
    color={isFocused() ? '#83F2C9' : '#FFFFFF'} />;
};

export const Library: Component<Props> = props => (
  <group>
    {props.mount({
      tabs: [{ id: 'Home', screen: Page }, { id: 'Search', screen: Page }],
      tabBar: Bar,
      skipFocusOnTabChange: true,
    })}
  </group>
);
```

In `hosanna.json`, set `solid-entry` to `solid/Library.tsx` and run
`npm run setup` to generate the import. If you already have an entry,
[export Library from it](./solid.md#register-the-entry).

Create `src/app/LibraryScreen.ts`. The host supplies `mountSolidTabs` to
the component. **Back** closes the outer screen once the selected tab is
at the root of its history.

```ts
import { Library } from '@hs-generated/solid/Library';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
import { mountSolidTabs } from '@hs-src/hosanna-solid/SolidTabs';

export function LibraryScreen() {
  return SolidScreen({
    component: ({ onKey, dismiss }) => {
      onKey((key, pressed) => {
        if (!pressed || key !== 'back') return false;
        dismiss({ animated: false });
        return true;
      });
      return Library({ mount: mountSolidTabs });
    },
  });
}
```

In `src/app/AppShell.ts`, import `LibraryScreen` from
`@hs-src/app/LibraryScreen`. Follow the [menu button example](./solid-first-screen.md#add-the-movies-button)
to add a third button and make space for it. Label it **Library** and
call `this.present(LibraryScreen(), { animated: false })` in its click
handler. Run `npm run setup` and `npm run dev`, then open **Library**.


Try **Down → OK → Up → Right → Down**. Search starts at its root. Press
**Up → Left → Down** to return to Details on Home. Back now removes Details.
A second Back dismisses the screen and releases both histories.
