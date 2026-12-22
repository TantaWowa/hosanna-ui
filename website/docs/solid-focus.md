---
id: solid-focus
title: Focus and dialogs
description: Move between controls, remember a previous target and return focus safely when a native Hosanna dialog closes.
---

# Focus and dialogs

**Focus** determines which control receives the next remote key. A
**focus boundary** groups controls that can move focus between each
other. When a dialog opens it takes the keys temporarily. Closing it
should return the viewer to the control that opened it.

Use the focus hooks to give controls names, move between them and remember
where to return. Use `useDialog` for a prompt or a choice that leaves the
current page in place.

## Give each button a stable ID

Follow [the first screen tutorial](./solid-first-screen.md) to add a
**Movies** button and a counter to the starter. Stop the emulator and
replace the counter in `solid/Movies.tsx` with the example below.

Here a `NavController` page provides the boundary. `useFocus` registers
**Play** and **Help**. Moving to **Help** saves the old focus so the
page can restore it later. Each button opens a different dialog.

```tsx
import { createSignal } from '@roku-sdk/solid';
import { onPress } from '@roku-sdk/navigation';
import {
  NavController, useDialog, useFocus, useFocusManager,
  useFocusRestoration, useScreen,
} from '@tantawowa/hosanna-solid';

function Controls() {
  const focus = useFocusManager();
  const previous = useFocusRestoration('play');
  const dialog = useDialog();
  const [status, setStatus] = createSignal('Right for help');
  const play = useFocus({ focusId: 'play', onKey: {
    right: onPress(() => {
      previous.save();
      focus.requestFocus('help');
    }),
    OK: onPress(() => dialog.open({
      title: 'Play Low tide?',
      buttons: ['Play', 'Cancel'],
      onClose: index => setStatus(index === 0 ? 'Play selected' : 'Play cancelled'),
    })),
  } });
  const help = useFocus({ focusId: 'help', onKey: {
    left: onPress(() => previous.restore()),
    OK: onPress(() => dialog.open({
      title: 'Help', message: 'Press Left to return to Play.',
    })),
  } });
  const screen = useScreen();
  screen.onKey((key, down) => {
    if (!down || key !== 'back') return false;
    screen.dismiss({ animated: false });
    return true;
  });
  return (
    <group>
      <label translation={[120, 180]} text="Play"
        color={play.isFocused() ? '#83F2C9' : '#FFFFFF'} />
      <label translation={[360, 180]} text="Help"
        color={help.isFocused() ? '#83F2C9' : '#FFFFFF'} />
      <label translation={[120, 300]} text={dialog.isOpen() ? 'Dialog open' : status()} />
    </group>
  );
}

export function Movies() {
  return <NavController screen={Controls} />;
}
```

### Check both dialogs

Run `npm run setup` and `npm run dev`. Open **Movies**. The focused label
is green. In the emulator, **Enter** sends **OK** and **Backspace** sends
**Back**.

1. Press **Right** to move from **Play** to **Help**, then **OK** to open
   the help dialog.
2. Press **Back** once. The dialog closes, **Movies** stays open and
   **Help** has focus again.
3. Press **Left** to restore focus to **Play**. Press **OK** to open its
   dialog and **OK** again to confirm. Look for **Play selected**.
4. Press **Back** to close the screen.

A tab page, tab bar or Roku SDK focus boundary can also contain these
controls. A `Screen` wrapper alone handles lifecycle and keys. Use the
[SDK’s useFocusable](./solid-api.md#focus-and-remote-input) when you
need its node ref or focus footprint.

## Move between siblings

- `useFocus(options?)` registers a target. `FocusOptions` accepts a stable
  `focusId`, an optional `canReceiveFocus: () => boolean` predicate and an
  `onKey` map. A `FocusId` is a string or a stable SDK object, unique in
  the boundary. A `FocusHandle` exposes `focusId`, `isFocused()` and
  `requestFocus()` for this target.
- In an SDK key map use `OK` and `onPress` from `@roku-sdk/navigation`.
  The screen’s lower-level `onKey` callback receives `'ok'` and a separate
  press boolean. Return `false` there to let a key bubble.
- `useFocusManager()` returns a `FocusManager`. `isActive()` checks that
  the boundary is on the current focus path, visible and unsuspended.
  `focusedId()` reports the active direct child, or `undefined` when
  inactive. `requestFocus(id)` addresses a direct child and returns `true`
  on immediate success.
- If a sibling hasn’t mounted, the request can succeed later while that
  boundary stays active. The current control remains usable. Another move,
  a covering page or dialog, tab switch, suspension or disposal cancels
  that pending request. A delayed callback from an outgoing page cannot
  reclaim focus during a slide.

## Restore a previous target

A retained page already remembers its focus path. Use
`useFocusRestoration(fallbackId?)` for an explicit return, such as Left
in the example. Keep the returned `FocusRestoration` in a retained parent.
`save()` remembers the current child. `restore()` tries that ID, the supplied
fallback, the current child, then another eligible child. Both report success
as a boolean and do nothing while inactive.

For a [collection](./solid-catalog.md), address the control by `focusId`
or its `id`. To move inside it, call the collection controller’s
`jumpTo(rowId, itemId)`. Recycled cell instances are short-lived.

## Open and close a dialog

`useDialog()` borrows the app’s dialog manager. Its `DialogHandle` exposes
`isOpen()`, `open(options)` and `close()`. `DialogOptions` requires `title`.
The `message`, `buttons` and `onClose` callback are optional. Buttons default
to one **OK** button.

- `open` returns `false` when the caller is inactive or another dialog
  owns input. While open, the dialog receives the remote keys.
- `close()` returns `true` only when this handle closes its own presentation.
  `onClose` receives a zero-based button index, or `undefined` after Back
  or programmatic close. A hidden or disposed owner receives no callback.
