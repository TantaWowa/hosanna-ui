---
id: solid-screen
title: Screens and lifecycle
description: Read launch arguments, use app services, handle Back and give timers the lifetime of a visit or a whole screen.
---

# Screens and lifecycle

A **screen** is the part of a hosted app that Hosanna presents and
dismisses. Its **lifecycle** tells you when it becomes visible, when
another page covers it and when Hosanna finally removes it.

A covered page can stay mounted. For example, you might pause a timer
when a details page opens but keep the selected movie until the viewer
leaves the whole screen. Choose the shortest lifetime that fits the work.

| Lifetime | Start work | Release it |
| --- | --- | --- |
| Each visit | Inside `onAppear` | On hide or removal. Use `onDisappear` for an action at the end of every visit. |
| A mounted page | In the component body | At final disposal. Use `onCleanup` from `@roku-sdk/solid`. |
| The app | In `BaseApp` or an app service | In the app. Screens release only the work they start. |

## Count visits in the starter

Start with [the first screen tutorial](./solid-first-screen.md), which
adds a **Movies** button and a counter to the starter.
You’ll replace the counter with a timer and a count of closed screens.
The timer belongs to one visit. An app service holds the count so a
new screen can read it after the previous one closes.

In `src/app/StarterApp.ts`, register the service once in `onLaunch()`
before `navigation.push(AppShell(...))`. The starter already imports
`AppUtils`.

```ts
AppUtils.register('movieHistory', { closed: 0 });
```

Replace `solid/Movies.tsx` and keep the menu and `hosanna.json` settings.
`useApp` reads launch information, `useScreen` handles **Back** and
`useService` retrieves the shared count. The timer starts on appearance.
Only final cleanup increments the count.

```tsx
import { createSignal, onCleanup } from '@roku-sdk/solid';
import {
  Application, Screen, onAppear, onDisappear, onResume, onSuspend,
  useApp, useScreen, useService, useTimer,
} from '@tantawowa/hosanna-solid';

function Visit() {
  const app = useApp();
  const screen = useScreen();
  const history = useService<{ closed: number }>('movieHistory');
  const [seconds, setSeconds] = createSignal(0);
  const [paused, setPaused] = createSignal(screen.isSuspended());

  onAppear(() => {
    setSeconds(0);
    useTimer().setInterval(() => {
      if (!paused()) setSeconds(seconds() + 1);
    }, 1000);
  });
  onDisappear(() => setSeconds(0));
  onSuspend(() => setPaused(true));
  onResume(() => setPaused(false));
  onCleanup(() => { history.closed = history.closed + 1; });

  screen.onKey((key, pressed) => {
    if (key !== 'back' || !pressed) return false;
    screen.dismiss({ animated: false });
    return true;
  });

  return (
    <group>
      <label translation={[120, 140]} text={app.launchArgs.contentId ?? screen.id} />
      <label translation={[120, 210]} text={'Seconds here: ' + seconds()} />
      <label translation={[120, 280]} text={'Visits closed: ' + history.closed} />
    </group>
  );
}

export function Movies() {
  return <Application><Screen id="Movies"><Visit /></Screen></Application>;
}
```

Run `npm run setup` and `npm run dev`. Open Movies and wait for two ticks.
Press **Back** and reopen Movies. The first seconds belong to a new visit,
and **Visits closed** has increased by one. The app service survives the
screen. A full relaunch creates a fresh service.

## Use the existing app and screen

Import the components, hooks and types in this guide by name from
`@tantawowa/hosanna-solid`. Call the hooks while the component is being
created. Save handles for later use in key handlers.

- `Application` makes the existing app available to its children.
  `Screen` supplies an optional stable `id` and an optional `onKey` for a
  branch. Both wrappers are optional inside [SolidScreen](./solid-api.md#solidscreen).
  A `Screen` alone doesn’t create a [focus boundary](./solid-focus.md).
- `useApp()` returns the app. Its default type, `HostedApp`, exposes
  read-only `launchArgs`, including optional `contentId` and `mediaType`.
  Use `useApp<T>()` to describe extra members your app supplies.
- `useScreen()` returns a `ScreenHandle` with `id`, `launchArgs`,
  `isVisible()`, `isSuspended()` and `isDisposed()`. Its `onKey(handler)`
  replaces this handle’s previous handler. A `ScreenKeyHandler` receives
  a lowercase key such as `'ok'` and a press boolean. Return `false` to
  pass the event on. Focus handlers run first, then active screen handlers
  in reverse registration order, then the host fallback.
- `screen.dismiss()` closes the enclosing Hosanna screen. Pass
  `{ animated: false }` for immediate dismissal. A covered, suspended,
  inactive or disposed page cannot dismiss it. To leave one page inside a
  controller, [pop the page](./solid-navigation.md) instead.
- `useService<T>(name)` looks up a required service. A missing host or
  unregistered name raises an error. The type argument describes the
  interface you expect. Register the matching implementation before
  mounting the screen. Unsubscribe on cleanup and leave shared services
  available to other screens.

## Choose when to stop a timer

`useTimer()` returns a `ScreenTimer` backed by the app clock.
`setTimeout(callback, ms)` and `setInterval(callback, ms)` return numeric
handles. Use `clearTimeout(id)` or `clearInterval(id)` to stop one early.

The lifetime belongs to the scope that calls `useTimer()`, even if a
button starts the timer later. Inside `onAppear`, cleanup stops it each
time the page hides. In the component body, the timer also runs while
the page is covered. Disposal clears outstanding timers. A disposed
timer handle rejects new work with `-1`.

## Distinguish visibility, focus and suspension

A page is visible when its host is visible, its tab is selected, and the
page and its ancestors are on top of their histories. Moving focus to
the tab bar can leave the page visible. Hibernating the renderer preserves
the Solid tree. A [transition](./solid-navigation.md#animate-a-page-change)
can keep outgoing artwork mounted after `onDisappear`.

Roku Instant Resume reaches mounted pages through `onSuspend` and
`onResume`, including pages retained behind another screen. Suspension
doesn’t itself end a visit. If you override `BaseApp.onRokuSuspend(args)`
or `BaseApp.onRokuResume(args)`, call the corresponding `super` method so
the app can notify subscribers. Test an OS suspend and resume separately
from calling those methods directly.
