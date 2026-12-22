---
id: solid-focus
title: Focus and dialogs
description: Move between controls, remember a previous target and return focus safely when a native Hosanna dialog closes.
---

# Focus and dialogs

Press **Right** to move from Play to Help. Open Help with **OK**.
**Back** closes the dialog and returns focus to Help. **Left** goes
back to Play, where you saved the previous position.

## Give each button a stable ID

First [add the Movies screen](./solid-first-screen.md), then replace `solid/Movies.tsx` in the starter.
Run `npm run setup` and `npm run dev`, then open Movies. The focused label
is green.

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

The `NavController` page provides the focus boundary. A tab page, a tab
bar or a Roku SDK focus boundary works too. A `Screen` wrapper alone handles
lifecycle and keys. Use the [SDK’s useFocusable](./solid-api.md#focus-and-remote-input)
when you need its node ref or focus footprint.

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
- Test both paths. Dismiss Help with **Back** and check that its release
  leaves Movies open. Press **Left → OK → OK** and check for **Play selected**.
  A new **Back** now closes Movies.
