import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { batch, contextValue, createEffect, createMemo, createRoot, createSignal, onCleanup, solidValueEqual, untrack, withContext } from '@hs-src/hosanna-solid/solid';
import { hsInvoke, hsRead, type Child, type Props, type Read } from '@hs-src/hosanna-solid/properties';

type Directions = [unknown, Props][];
type ScreenFactory = Read<Child> | null;
export interface TransitionTransform {
  translation?: [number, number];
  opacity?: number;
}
export type NavigationTransition =
  | 'none' | 'slide' | 'fade' | 'crossfade'
  | { type: 'slide' | 'fade' | 'crossfade'; duration?: number }
  | { type: 'custom'; enter: TransitionTransform; exit?: TransitionTransform; duration?: number };

export interface NavigationOptions {
  transition: Read<NavigationTransition | undefined>;
  enabled: Read<boolean>;
}

export interface Page {
  factory: Read<Child>;
  transition?: NavigationTransition;
  retire?: () => void;
  cover: Read[];
  uncover: Read[];
  dispose?: () => void;
  element?: Child;
}

export type StackChanged = (covered?: Page, revealed?: Page) => void;
export interface ScreenStack {
  size: () => number;
  at: (index: number) => Page | undefined;
  push: (page: Page) => void;
  pop: () => void;
  replace: (page: Page) => void;
  reset: (page: Page) => void;
  present?: (page: Page) => Child;
  release: () => void;
}

/** Keep native controller types on the hosted side of the standalone runtime. */
export interface HostedNavigation<T = never> {
  createStack: (changed: StackChanged, borrowed?: T, options?: NavigationOptions) => ScreenStack;
  root?: (key: string, pressed: boolean) => boolean;
}

export const bubble = 'hs:decline';

interface Entry {
  id: unknown;
  props: Props;
  parent?: Entry;
  children: Entry[];
  current: Read<Entry | undefined>;
  pending: Read;
  pendingOwner?: object;
  request: (value?: unknown) => void;
  choose: (value?: Entry) => void;
  active: () => boolean;
  activate: (value: boolean) => void;
  target?: ISGNNode;
}

export function onPress(handler: Read) {
  return (pressed: boolean) => {
    if (pressed) return handler();
    return undefined;
  };
}

function eligible(item: Entry) {
  const predicate = hsRead(item.props, 'canReceiveFocus');
  if (typeof predicate === 'function') return !!hsInvoke(predicate, []);
  if (predicate === undefined) return true;
  return !!predicate;
}

function childOf(parent: Entry, identity: unknown): Entry | undefined {
  if (identity === undefined) return undefined;
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (solidValueEqual(child.id, identity)) return child;
  }
  return undefined;
}

function position(parent: Entry, target: Entry) {
  for (let i = 0; i < parent.children.length; i++) {
    if (solidValueEqual(parent.children[i], target)) return i;
  }
  return -1;
}

function activate(item: Entry, active: boolean) {
  const read = item.active;
  if (read() === active) return;
  const change = item.activate;
  change(active);
  const handler = hsRead(item.props, active ? 'onFocusGained' : 'onFocusLost');
  if (handler) hsInvoke(handler, []);
  const current = item.current;
  const selected = current();
  if (selected) activate(selected, active);
}

function selectEntry(parent: Entry, item?: Entry, pending?: unknown, owner?: object) {
  const request = parent.request;
  parent.pendingOwner = owner;
  request(pending);
  const current = parent.current;
  const old = current();
  if (solidValueEqual(old, item)) return;
  if (old) activate(old, false);
  const choose = parent.choose;
  choose(item);
  const active = parent.active;
  if (item && active()) activate(item, true);
}

// A queued target can mount disabled, and the previous sibling of a
// dismissed panel can also be disabled. Prefer the previous eligible entry.
function focusCandidate(parent: Entry, start: number): Entry | undefined {
  const children = parent.children;
  for (let i = start; i >= 0; i--) {
    if (eligible(children[i])) return children[i];
  }
  for (let i = start + 1; i < children.length; i++) {
    if (eligible(children[i])) return children[i];
  }
  return undefined;
}

function attach(parent: Entry, entry: Entry) {
  parent.children.push(entry);
  const current = parent.current;
  const pending = parent.pending;
  const target = pending();
  // A handler can request focus while the branch that owns it is queued to mount.
  if (target !== undefined) {
    if (solidValueEqual(entry.id, target)) {
      const previous = current();
      const candidate = parent.pendingOwner && !eligible(entry) && previous && eligible(previous)
        ? previous : focusCandidate(parent, parent.children.length - 1);
      selectEntry(parent, candidate);
    } else if (parent.pendingOwner && !current() && eligible(entry)) {
      selectEntry(parent, entry, target, parent.pendingOwner);
    }
  } else if (eligible(entry) && (!current() || solidValueEqual(entry.id, hsRead(parent.props, 'initialFocus')))) {
    selectEntry(parent, entry);
  }
  onCleanup(() => {
    const where = position(parent, entry);
    if (where < 0) return;
    parent.children.splice(where, 1);
    if (solidValueEqual(current(), entry)) {
      selectEntry(parent, focusCandidate(parent, where - 1), pending(), parent.pendingOwner);
    }
    entry.parent = undefined;
    entry.target = undefined;
  });
}

function createEntry(props: Props, root: boolean): Entry {
  const parent: Entry | undefined = root ? undefined : contextValue('focus');
  const id = hsRead(props, 'focusId') ?? {};
  const [active, setActive] = createSignal(!parent);
  const [current, choose] = createSignal<Entry>();
  const [pending, request] = createSignal<unknown>();
  const entry: Entry = { parent, id, props, active, activate: setActive, current, choose, pending, request, children: [] };
  if (parent) untrack(() => { attach(parent, entry); });
  return entry;
}

function handle(handlers: Props | undefined, key: string, pressed: boolean): boolean {
  if (!handlers) return false;
  const handler = handlers[key];
  if (!handler) return false;
  // A concise handler can return a setter's value, including a number or node.
  const verdict = hsInvoke(handler, [pressed]);
  return !solidValueEqual(verdict, bubble);
}

function navigate(parent: Entry, selected: Entry, key: string, pressed: boolean): boolean {
  const map = hsRead<Directions>(parent.props, 'navigationMap');
  if (map) {
    const pairs: Directions = map;
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      if (!solidValueEqual(pair[0], selected.id)) continue;
      const target = childOf(parent, pair[1][key]);
      if (!target || !eligible(target)) return false;
      if (pressed) selectEntry(parent, target);
      return true;
    }
    return false;
  }
  const axis = hsRead<string>(parent.props, 'navigation');
  const dx = key === 'left' ? -1 : key === 'right' ? 1 : 0;
  const dy = key === 'up' ? -1 : key === 'down' ? 1 : 0;
  const amount = axis === 'vertical' ? dy : axis === 'horizontal' ? dx : 0;
  if (amount === 0) return false;
  let at = position(parent, selected) + amount;
  while (at >= 0 && at < parent.children.length) {
    const target = parent.children[at];
    if (eligible(target)) {
      if (pressed) selectEntry(parent, target);
      return true;
    }
    at += amount;
  }
  return false;
}

function dispatch(entry: Entry, key: string, pressed: boolean): boolean {
  const current = entry.current;
  const selected = current();
  if (selected) {
    if (dispatch(selected, key, pressed)) return true;
    if (navigate(entry, selected, key, pressed)) return true;
  }
  if (handle(hsRead(entry.props, 'onKey'), key, pressed)) return true;
  return handle(hsRead(entry.props, 'onUnhandledKey'), key, pressed);
}

// Publish a synchronous mask to the SDK's BrightScript focus shim. Keys outside
// the active virtual path can then bubble to a native parent on the same tick.
function collectKeys(entry: Entry, output: Props) {
  const current = entry.current;
  const selected = current();
  if (selected) {
    collectKeys(selected, output);
    const axis = hsRead<string>(entry.props, 'navigation');
    if (axis === 'vertical') { output.up = true; output.down = true; }
    if (axis === 'horizontal') { output.left = true; output.right = true; }
    const pairs: Directions = hsRead(entry.props, 'navigationMap');
    if (pairs) {
      for (let i = 0; i < pairs.length; i++) {
        if (solidValueEqual(pairs[i][0], selected.id)) addKeys(output, pairs[i][1]);
      }
    }
  }
  addKeys(output, hsRead(entry.props, 'onKey'));
  addKeys(output, hsRead(entry.props, 'onUnhandledKey'));
}

function addKeys(output: Props, handlers?: Props) {
  if (!handlers) return;
  const keys = Object.keys(handlers);
  for (let i = 0; i < keys.length; i++) output[keys[i]] = true;
}

export function boundary(tag: string, props: Props, children?: Read): Child {
  const root = tag === 'RootFocusBoundary';
  const entry = createEntry(props, root);
  if (root) {
    const host = contextValue<HostedNavigation>('hosted-navigation');
    if (host && !contextValue('focus')) {
      const active = entry.active;
      const handler = (key: string, pressed: boolean) => active() && dispatch(entry, key, pressed);
      host.root = handler;
      onCleanup(() => { if (solidValueEqual(host.root, handler)) host.root = undefined; });
    }
    createEffect(() => {
      const report = hsRead(props, 'setHandledKeys');
      if (report) {
        const keys: Props = {};
        collectKeys(entry, keys);
        hsInvoke(report, [keys]);
      }
    });
    createEffect(() => {
      const event = hsRead<{ key: string; press: boolean }>(props, 'keyEvent');
      if (!event || !event.key) return;
      untrack(() => {
        activate(entry, true);
        dispatch(entry, event.key, event.press);
      });
    });
    createEffect(() => {
      const active = hsRead(props, 'focusActive');
      if (active !== undefined) untrack(() => { activate(entry, !!active); });
    });
  }
  return children ? withContext('focus', entry, children) as Child : undefined;
}

export function useFocusable(props: Props = {}) {
  const entry = createEntry(props, false);
  const pageActive = contextValue<Read<boolean>>('page-active');
  const hostActive = contextValue<Read<boolean>>('host-active');
  const ref = (node: ISGNNode) => { entry.target = node; };
  const isFocused = entry.active;
  const footprint = () => {
    const parent = entry.parent;
    if (!parent) return false;
    const current = parent.current;
    return solidValueEqual(current(), entry) && !isFocused();
  };
  const focus = () => {
    const parent = entry.parent;
    if (!parent || (hostActive && !untrack(hostActive)) || (pageActive && !untrack(pageActive)) || !eligible(entry)) return false;
    selectEntry(parent, entry);
    return true;
  };
  return { ref, focus, isFocused, hasFootprint: footprint, hasReturnFootprint: footprint, focusId: entry.id };
}

function setTarget(entry: Entry, id: unknown) {
  const item = childOf(entry, id);
  if (!item) {
    selectEntry(entry, undefined, id);
    return false;
  }
  if (!eligible(item)) return false;
  selectEntry(entry, item);
  return true;
}

export function useFocusActions() {
  const entry = contextValue<Entry>('focus');
  if (!entry) throw new Error('useFocusActions needs a focus boundary');
  const pageActive = contextValue<Read<boolean>>('page-active');
  const hostActive = contextValue<Read<boolean>>('host-active');
  const setFocus = (id: unknown) => (!pageActive || untrack(pageActive)) &&
    (id === undefined || !hostActive || untrack(hostActive)) && setTarget(entry, id);
  const focusedId = () => {
    const current = entry.current;
    const selected = current();
    const pending = entry.pending;
    return selected ? selected.id : pending();
  };
  const isActive = entry.active;
  const hasReturnFootprint = () => !isActive() && focusedId() !== undefined;
  return { setFocus, focusedId, hasReturnFootprint, isActive };
}

// Hosted hooks share the SDK's direct-child IDs and retained focus path. Check
// live visibility too: a retiring page can still be mounted during a slide.
function focusScope(name: string) {
  const host = contextValue<Read<boolean>>('host-active');
  if (!host) throw new Error(name + ' requires a hosted Solid screen');
  const entry = contextValue<Entry>('focus');
  if (!entry) throw new Error(name + ' requires a controller page or focus boundary');
  const visible = contextValue<Read<boolean>>('page-visible');
  const active = entry.active;
  const lifetime = { live: true };
  onCleanup(() => { lifetime.live = false; });
  const isActive = () => lifetime.live && host() && active() && (!visible || visible());
  return { entry, lifetime, isActive };
}

export function useFocus(options: Props = {}) {
  const { entry, isActive } = focusScope('useFocus');
  const { focusId, focus, isFocused } = useFocusable(options);
  const current = entry.current;
  if (options.canReceiveFocus) {
    createEffect(() => {
      if (!isActive()) return;
      const enabled = hsInvoke<boolean>(options.canReceiveFocus, []);
      untrack(() => {
        const selected = current();
        if (enabled && !selected) focus();
        if (!enabled && selected && solidValueEqual(selected.id, focusId)) {
          selectEntry(entry, focusCandidate(entry, position(entry, selected) - 1));
        }
      });
    });
  }
  return { focusId, isFocused: () => isActive() && isFocused(), requestFocus: () => untrack(() => isActive() && focus()) };
}

export function useFocusManager() {
  const { entry, lifetime, isActive } = focusScope('useFocusManager');
  const current = entry.current;
  const cancel = () => {
    if (!solidValueEqual(entry.pendingOwner, lifetime)) return;
    const request = entry.request;
    entry.pendingOwner = undefined;
    request(undefined);
  };
  createEffect(() => { if (!isActive()) cancel(); });
  onCleanup(cancel);
  const requestFocus = (id: unknown) => untrack(() => {
    if (!isActive()) return false;
    const target = childOf(entry, id);
    if (!target) {
      // Keep a usable control selected while a delayed sibling mounts.
      selectEntry(entry, current(), id, lifetime);
      return false;
    }
    if (!eligible(target)) return false;
    selectEntry(entry, target);
    return true;
  });
  return { isActive, focusedId: () => isActive() ? current()?.id : undefined, requestFocus };
}

export function useFocusRestoration(fallbackId?: unknown) {
  const { entry, isActive } = focusScope('useFocusRestoration');
  const current = entry.current;
  const state: { saved?: unknown } = {};
  const save = () => untrack(() => {
    if (!isActive()) return false;
    state.saved = current()?.id;
    return state.saved !== undefined;
  });
  const restore = () => untrack(() => {
    if (!isActive()) return false;
    let target = childOf(entry, state.saved);
    if (!target || !eligible(target)) target = childOf(entry, fallbackId);
    if (!target || !eligible(target)) target = current();
    if (!target || !eligible(target)) target = focusCandidate(entry, -1);
    // Restoration must never queue a removed ID and steal focus on a later visit.
    selectEntry(entry, target);
    return !!target;
  });
  return { save, restore };
}

export function useModal() {
  const entry = contextValue<Entry>('focus');
  const focusId = {};
  const state: { previous?: Entry } = {};
  const [isOpen, setOpen] = createSignal(false);
  const open = () => {
    if (entry) {
      const current = entry.current;
      state.previous = current();
    }
    setOpen(true);
    if (entry) setTarget(entry, focusId);
  };
  const close = () => batch(() => {
    setOpen(false);
    if (entry && state.previous) setTarget(entry, state.previous.id);
    state.previous = undefined;
  });
  return { isOpen, focusId, open, close };
}

export const ScreenControllerContext = { key: 'screen-controller' };

function standaloneStack(changed: StackChanged): ScreenStack {
  const stack: Page[] = [];
  const clearPage = () => {
    const page = stack.pop();
    if (page?.dispose) hsInvoke(page.dispose, []);
  };
  const release = () => { while (stack.length) clearPage(); };
  return {
    size: () => stack.length,
    at: index => stack[index],
    push: page => {
      const covered = stack[stack.length - 1];
      stack.push(page);
      changed(covered);
    },
    pop: () => {
      if (!stack.length) return;
      clearPage();
      changed(undefined, stack[stack.length - 1]);
    },
    replace: page => {
      if (stack.length) clearPage();
      stack.push(page);
      changed();
    },
    reset: page => {
      release();
      stack.push(page);
      changed();
    },
    release,
  };
}

export function ScreenControllerProvider(props: Props) {
  const identity = createScreenController(hsRead<Read<Child>>(props, 'fallback'));
  return withContext(ScreenControllerContext.key, identity, () => hsRead<Child>(props, 'children'));
}

export function createScreenController<T = never>(fallback: Read<Child>, tabController?: T, selected?: Read<boolean>, topOnly = false,
  transitionProps?: Props) {
  const [revision, update] = createSignal(0);
  const parentVisible = contextValue<Read<boolean>>('page-visible');
  const focusPage = tabController ? useFocusActions().setFocus : undefined;
  const notify = (page: Page | undefined, event: 'cover' | 'uncover') => {
    if (!page) return;
    const callbacks: Read[] = page[event];
    for (let i = 0; i < callbacks.length; i++) hsInvoke(callbacks[i], []);
  };
  const changed = (covered?: Page, revealed?: Page) => {
    update(value => value + 1);
    notify(covered, 'cover');
    notify(revealed, 'uncover');
  };
  // The provider owns exactly one stack. Standalone anchors have no BaseApp.
  const createStack = contextValue<HostedNavigation<T>>('hosted-navigation')?.createStack;
  const active = contextValue<Read<boolean>>('host-active');
  const options = transitionProps ? {
    transition: () => hsRead<NavigationTransition>(transitionProps, 'transition'),
    enabled: () => hsRead(transitionProps, 'motion') !== false && (!active || active()) &&
      (!selected || selected()) && (!parentVisible || parentVisible()),
  } : undefined;
  const { size, at, push, pop, replace, reset, release, present } = createStack
    ? createStack(changed, tabController, options) : standaloneStack(changed);
  // A stale callback must never operate on a controller returned to the pool.
  const lifetime = { active: true };
  // A null entry is a real stack slot, distinct from the empty-stack fallback.
  const pageFor = (factory?: ScreenFactory, transition?: NavigationTransition): Page =>
    ({ factory: factory ?? fallback, cover: [], uncover: [], transition });
  const pushScreen = (factory: ScreenFactory, transition?: NavigationTransition) => {
    if (lifetime.active) push(pageFor(factory, transition));
  };
  const popScreen = (transition?: NavigationTransition) => {
    if (!lifetime.active || size() <= (tabController ? 1 : 0)) return;
    if (transition) at(size() - 1)!.transition = transition;
    pop();
  };
  const setScreen = (factory: ScreenFactory, transition?: NavigationTransition) => {
    if (lifetime.active) replace(pageFor(factory, transition));
  };
  const resetScreen = (factory?: ScreenFactory) => { if (lifetime.active) reset(pageFor(factory)); };
  const register = (event: 'cover' | 'uncover', callback: Read) => {
    if (!lifetime.active || !size()) return;
    const page = at(size() - 1);
    if (!page) return;
    const callbacks: Read[] = page[event];
    callbacks.push(callback);
    onCleanup(() => {
      for (let i = 0; i < callbacks.length; i++) {
        if (solidValueEqual(callbacks[i], callback)) {
          callbacks.splice(i, 1);
          return;
        }
      }
    });
  };
  const onScreenCovered = (callback: Read) => { register('cover', callback); };
  const onScreenUncovered = (callback: Read) => { register('uncover', callback); };
  const renderPage = (page: Page) => {
    if (!page.dispose) {
      page.element = createRoot(release => {
        page.dispose = release;
        const render = () => hsInvoke<Child>(page.factory, []);
        if (!createStack) return render();
        // A selected page remains visible while its tab bar has focus.
        const top = () => {
          revision();
          return lifetime.active && size() > 0 && solidValueEqual(at(size() - 1), page);
        };
        // A popped page may still supply pixels for an exit animation. End its
        // visible interval before revealing the page beneath it.
        const [retired, retire] = createSignal(false);
        page.retire = () => { retire(true); };
        const shown = createMemo(() => !retired() && top() && (!selected || selected()) && (!parentVisible || parentVisible()));
        // Pop removes the entry before cleanup and before the revision signal
        // changes. Check the stack without subscribing to other pages' changes.
        const visible = () => shown() && untrack(top);
        const content = () => withContext('page-visible', visible, render);
        if (!tabController) return content();
        // Each page keeps its own focus path while covered or on a hidden tab.
        return boundary('FocusBoundary', { focusId: page, canReceiveFocus: top }, () =>
          withContext('page-active', useFocusActions().isActive, content));
      });
    }
    return page.element;
  };
  const getScreen = (): Child => {
    if (!lifetime.active) return undefined;
    revision();
    if (!size()) return hsInvoke<Child>(fallback, []);
    // The SDK provider supports transparent panels. Declarative controllers
    // detach covered pages, keeping their roots alive for a later pop.
    const elements: Child[] = [];
    for (let i = topOnly ? size() - 1 : 0; i < size(); i++) {
      const page = at(i)!;
      const element = renderPage(page);
      if (present) elements.push(present(page));
      else elements.push(element);
    }
    if (focusPage) untrack(() => focusPage(at(size() - 1)));
    return elements;
  };
  onCleanup(() => {
    lifetime.active = false;
    // Disposing a whole history must not reveal each covered page in turn.
    if (focusPage) focusPage(undefined);
    release();
  });
  return { pushScreen, popScreen, setScreen, resetScreen, getScreen, onScreenCovered, onScreenUncovered };
}
