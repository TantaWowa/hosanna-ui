---
id: solid-navigation
title: Navigation, tabs and transitions
description: Give each tab its own history, pass typed props to a details page and animate the return on Back.
---

# Navigation, tabs and transitions

Open **Low tide** on the coast tab, switch to the city tab and return.
You’ll land on the same details page. **Back** first returns to the
poster, then closes Movies.

![Coast keeps a details page while City opens its own first page. Returning to Coast and pressing Back reveals the original poster.](/img/diagrams/solid-tab-history.svg "diagram:solid-tab-history")

## Keep a history per tab

After you [add the Movies screen](./solid-first-screen.md), replace `solid/Movies.tsx`.
The same button opens Movies. Each `screen` is a factory. Close over
typed props so the controller can create the page when it needs it.

```tsx
import { onPress } from '@roku-sdk/navigation';
import {
  Tab, TabController, useFocus, useNavigation, useScreen, useTabs,
  type NavigationTransition,
} from '@tantawowa/hosanna-solid';

const lift: NavigationTransition = {
  type: 'custom', duration: 360,
  enter: { translation: [0, 240], opacity: 0 },
  exit: { translation: [0, -80], opacity: 0 },
};

function Details(props: { title: string }) {
  const nav = useNavigation();
  useFocus({ onKey: {
    OK: onPress(() => nav.pop()),
    right: onPress(() => nav.replace(() => <Credits />, 'fade')),
  } });
  return <label translation={[120, 270]} text={props.title + '   /   Right for credits'} />;
}

function Credits() {
  const nav = useNavigation();
  useFocus({ onKey: { OK: onPress(() => nav.pop('none')) } });
  return <label translation={[120, 270]} text="Credits   /   OK to return" />;
}

function Poster(props: { title: string }) {
  const nav = useNavigation();
  const card = useFocus({ onKey: {
    OK: onPress(() => nav.push(() => <Details title={props.title} />)),
    right: onPress(() => nav.push(() => <Details title={props.title} />, lift)),
  } });
  return <label translation={[120, 270]} text={'Open ' + props.title}
    color={card.isFocused() ? '#83F2C9' : '#FFFFFF'} />;
}

function Bar() {
  const tabs = useTabs();
  const bar = useFocus({ onKey: {
    left: onPress(() => tabs.selectTab('coast')),
    right: onPress(() => tabs.selectTab('city')),
  } });
  return <label translation={[120, 140]} text={'Now showing: ' + tabs.selectedTab()}
    color={bar.isFocused() ? '#83F2C9' : '#FFFFFF'} />;
}

export function Movies() {
  const screen = useScreen();
  screen.onKey((key, down) => {
    if (!down || key !== 'back') return false;
    screen.dismiss({ animated: false });
    return true;
  });
  return (
    <TabController initialTab="coast" tabBar={Bar} skipFocusOnTabChange={true}
      transition="slide">
      <Tab id="coast" screen={() => <Poster title="Low tide" />} />
      <Tab id="city" screen={() => <Poster title="Night train" />} />
    </TabController>
  );
}
```

Run `npm run setup` and `npm run dev`. Open Movies, then try this route.

1. Press **Down → OK** to open Low tide.
2. Press **Up → Right → Down**. City shows **Open Night train**.
3. Press **Up → Left → Down**. Coast still shows **Low tide** details.
4. Press **Right** to replace Details with Credits. Press **Back** once
   to reach the poster. A second **Back** closes Movies.

## Choose a controller

Use `NavController` for one stack. For a single coast page, add
`NavController` to the Hosanna import above and replace the
`TabController` return value in `Movies` with this JSX.

```tsx
<NavController screen={() => <Poster title="Low tide" />} transition="slide" />
```

Use `TabController` for a fixed list of `Tab` children. Each needs a
unique, nonempty `id` and a `screen`. The controller selects `initialTab`
or the first tab. It mounts each stack on first use and retains the
pages and focus path when you leave. A nested `NavController` inside a
managed page reuses the page’s history.

- `useNavigation()` returns `NavigationActions` inside a controller page.
  `push(factory, transition?)` adds a page, `replace(factory, transition?)`
  swaps the top page and `pop(transition?)` removes it. A `NavigationScreen`
  is a zero-argument function returning JSX.
- `useTabs()` returns `TabActions` in the optional `tabBar` and in the
  pages. Read `selectedTab()` or call `selectTab(id)`. Unknown and
  unchanged IDs do nothing. `onTabSelected(id)` on the controller fires for
  the initial selection and each change. By default focus enters the selected
  page. With `skipFocusOnTabChange` the bar keeps focus until **Down**.
- `pop()` at the root leaves the last page in place. An unhandled remote
  **Back** at the root bubbles to the enclosing controller, then to the
  screen handler. A pop consumes the matching release. Covered or disposed
  pages cannot navigate from a late callback.

## Animate a page change

Both controllers accept `NavigationOptions`. Set `transition` to a
`NavigationTransition` and use `motion={false}` to finish any active
animation and turn motion off. Set defaults on the controller that owns
the history. Tab switches are immediate.

| Transition | Visible change |
| --- | --- |
| Omitted or `'none'` | Change pages immediately. Use `'none'` to skip an inherited animation for one call. |
| `'slide'` | The incoming page enters from the right. |
| `'fade'` | One page fades out before the next appears. |
| `'crossfade'` | Both opacities change together. |
| `{ type: 'custom', enter, exit?, duration? }` | Each `TransitionTransform` supplies an optional `translation` offset in pixels and an optional `opacity` from 0 to 1. The incoming page starts at `enter`. The outgoing page moves toward `exit`. |

The default duration is 300 ms. Use `{ type: 'fade', duration: 500 }`
for half a second or zero for an immediate change. Try **Right** on the
poster to see the custom lift. A transition passed to `push` or `replace`
also runs in reverse on Back. A `pop` override wins for that call.

Focus, input and visibility move to the destination immediately. During
a pop or replacement the old page stays mounted for its last frames.
A second command during motion settles immediately on the requested
destination. Use [onDisappear](./solid-screen.md) to stop work as soon
as the page hides. Use `onCleanup` for final disposal.
