import type { ISGRODeviceInfo, ISGROFont, ISGROFontRegistry } from '@hs-src/hosanna-bridge-core/brs-api';
import type { ISGNNode, IROSGNodeEvent } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { withContext, contextValue, type RenderContext, solidValueEqual, createEffect, createMemo, createRoot, createSignal, onCleanup, untrack } from '@hs-src/hosanna-solid/solid';

import { hsAppScope, hsRead, hsInvoke, type Child, type Component, type Props, type Read } from '@hs-src/hosanna-solid/properties';
import { boundary, useFocusable } from '@hs-src/hosanna-solid/navigation';

type Tag = string | Component;
type Match = { props: Props; render?: Read };
type NativeListener = (value: unknown, node: ISGNNode, event: IROSGNodeEvent<unknown>) => void;
type Button = string | { text: string };
type Field = { name: string; type: string; initial?: unknown };

export function hsSeries<T>(size: number, fillItem: (item: undefined, index: number) => T): T[];
export function hsSeries(size: number): undefined[];
export function hsSeries(size: number, fillItem?: (item: undefined, index: number) => unknown): unknown[] {
  const result: unknown[] = [];
  for (let i = 0; i < size; i++) result.push(fillItem ? fillItem(undefined, i) : undefined);
  return result;
}

export function useUiResolution() {
  const resolution = CreateObject<ISGRODeviceInfo>('roDeviceInfo').GetUIResolution();
  const value = { width: resolution.width, height: resolution.height, res: resolution.name };
  return { uiResolution: () => value };
}

export function useLaunchConfig() {
  const hosted = contextValue<{ screen: { launchArgs: Props } }>('hosanna');
  if (hosted) return { launchParams: () => hosted.screen.launchArgs };
  const scope = hsAppScope();
  const [launchParams, update] = createSignal<Props>({});
  if (scope) {
    if (!scope.hasField('hsLaunchArgs')) scope.addField('hsLaunchArgs', 'assocarray', false);
    update(scope.getField('hsLaunchArgs') ?? {});
    observe(scope, 'hsLaunchArgs', value => { update(value as Props); });
  }
  return { launchParams };
}

export function createContext<T = undefined>(initial?: T) {
  const key = createUniqueId();
  const Provider = (props: Props) => withContext(key, hsRead(props, 'value'), () => hsRead<Child>(props, 'children'));
  return { key, initial, Provider };
}

export function useContext<T = unknown>(context: { key: string; initial?: T }) {
  return contextValue<T>(context.key) ?? context.initial;
}

function observe(node: ISGNNode, key: string, listener: NativeListener) {
  node.observeFieldScoped(key, (event: IROSGNodeEvent<unknown>) => {
    listener(event.getData(), node, event);
  });
  onCleanup(() => { node.unobserveFieldScoped(key); });
}

function input(node: ISGNNode, key: string): Read {
  const [get, update] = createSignal(node.getField(key));
  observe(node, key, value => { update(value); });
  return get;
}

function output(node: ISGNNode, key: string) {
  return (value: unknown) => { node.setField(key, value); };
}

function declareField(node: ISGNNode, spec: Field) {
  if (!node.hasField(spec.name)) {
    node.addField(spec.name, spec.type, false);
    if (spec.initial !== undefined) node.setField(spec.name, spec.initial);
  }
}

// Descendants of a mounted anchor carry their host in the reactive owner context.

export function hsMount(host: ISGNNode, component: (inputs: Props, outputs: Props) => Child, inputs: Field[], outputs: Field[], context?: RenderContext): () => void {
  return createRoot(dispose => {
    const bindings: Record<string, Read> = {};
    const events: Props = {};
    for (let i = 0; i < inputs.length; i++) {
      const spec = inputs[i];
      declareField(host, spec);
      bindings[spec.name] = input(host, spec.name);
    }
    for (let i = 0; i < outputs.length; i++) {
      const spec = outputs[i];
      declareField(host, spec);
      events[spec.name] = output(host, spec.name);
    }
    const roots = withContext('host', host, () => component({ hsBindings: bindings }, events));
    append(host, roots);
    onCleanup(() => { detach(host, roots); });
    return dispose;
  }, context);
}

function append(parent: ISGNNode, child: Child) {
  if (!child) return;
  if (Array.isArray(child)) {
    for (let i = 0; i < child.length; i++) append(parent, child[i]);
  } else parent.appendChild(child);
}

function detach(parent: ISGNNode, child: Child) {
  if (!child) return;
  if (Array.isArray(child)) {
    for (let i = 0; i < child.length; i++) detach(parent, child[i]);
  } else parent.removeChild(child);
}

export function getSignalBeacon() {
  const host = contextValue<ISGNNode>('host');
  return { signal: (event: string) => {
    const scene = host?.getScene();
    if (scene) scene.signalBeacon(event);
  } };
}

export function onMount(fn: () => void): void {
  createEffect(() => { untrack(fn); });
}

export function hsSetTimeout(callback: (value?: undefined) => void, ms: number): ISGNNode {
  return schedule(callback, ms, false);
}

export function hsSetInterval(callback: () => void, ms: number): ISGNNode {
  return schedule(callback, ms, true);
}

// A BrightScript component can guard entry and timers. It cannot install a VM-wide JS handler.
const errors: Props = {};
export function enableExceptionTagging() {
  errors.enabled = true;
}

export function setUncaughtExceptionHandler(callback: (error: unknown) => void, options?: Props) {
  errors.callback = callback;
  errors.timeout = options?.timeout;
}

function trap(reason: unknown): boolean {
  const error = reason as { message?: string; name?: string; backtrace?: unknown };
  const message = error?.message ?? String(reason);
  if (!errors.callback) {
    console.info('[solid] unhandled before registration', message);
    return false;
  }
  hsInvoke(errors.callback, [{ name: error?.name ?? 'Error', message, stack: error?.backtrace ? JSON.stringify(error.backtrace) : undefined }]);
  return true;
}

export function hsBeginApp(main: () => void) {
  try {
    main();
    return true;
  } catch (error) {
    trap(error);
    return false;
  }
}

function schedule(callback: () => void, ms: number, repeat: boolean): ISGNNode {
  const timer = CreateObject<ISGNNode>('roSGNode', 'Timer');
  // A computed delay may be a LongInteger. Timer.duration needs float seconds.
  timer.update({ duration: Math.max(0.001, ms * 0.001), repeat });
  timer.observeFieldScoped('fire', () => {
    if (!repeat) hsClearTimeout(timer);
    try {
      callback();
    } catch (error) {
      if (!errors.callback || !trap(error)) throw error;
    }
  });
  timer.setField('control', 'start');
  return timer;
}

export function hsClearTimeout(timer: ISGNNode): void {
  if (!timer) return;
  timer.setField('control', 'stop');
  timer.unobserveFieldScoped('fire');
}

export function hsClearInterval(timer: ISGNNode): void {
  hsClearTimeout(timer);
}

function requestFocus(node: ISGNNode) {
  const hosted = contextValue<{ requestFocus: (node: ISGNNode) => void }>('hosanna');
  if (hosted) {
    const focus = hosted.requestFocus;
    focus(node);
    return;
  }
  // Roku calls the parent Scene's init after its children. Defer through one SG tick.
  const timer = hsSetTimeout(() => { node.setFocus(true); }, 1);
  const host = contextValue<ISGNNode>('host');
  onCleanup(() => {
    hsClearTimeout(timer);
    // A parent already in the focus chain ignores setFocus(true) while a
    // native child still holds focus. Release the child before detaching it.
    if (host && (node.hasFocus() || node.isInFocusChain())) {
      node.setFocus(false);
      host.setFocus(true);
    }
  });
}

export function hsEnum(group: string, name: string): string {
  if (group === 'RemoteKey' && name === 'Select') return 'OK';
  if (group === 'LoadStatus') return name.toLowerCase();
  if (group === 'SystemFont') return 'font:' + name + 'SystemFont';
  return name.charAt(0).toLowerCase() + name.slice(1);
}

function playbackRef(node: ISGNNode) {
  const control = (command: string) => { node.setField('control', command); };
  return {
    play: () => control('play'), pause: () => control('pause'), resume: () => control('resume'),
    stop: () => control('stop'), replay: () => control('replay'), prebuffer: () => control('prebuffer'),
    skipcontent: () => control('skipcontent'),
    seekTo: (seconds: number) => { node.setField('seek', seconds); },
    setNextContentIndex: (index: number) => { node.setField('nextContentIndex', index); },
  };
}

function setOne(node: ISGNNode, key: string, value: unknown, media = false) {
  if (key === 'gainFocus') {
    if (value) requestFocus(node);
    return;
  }
  if (key === 'ref') {
    if (typeof value === 'function') {
      hsInvoke(value, [media ? playbackRef(node) : node]);
    } else if (value) (value as Props).current = media ? playbackRef(node) : node;
    return;
  }
  if (key.startsWith('on') && key.length > 2 && typeof value === 'function') {
    const field = key.charAt(2).toLowerCase() + key.substring(3);
    if (!node.hasField(field)) return;
    if (media && (field === 'position' || field === 'duration')) {
      // SDK media events report milliseconds. The underlying SG fields are seconds.
      observe(node, field, (seconds, target, event) => {
        hsInvoke(value, [(seconds as number) * 1000, target, event]);
      });
    } else observe(node, field, value as NativeListener);
    return;
  }
  if (value === undefined || !node.hasField(key)) return;
  if (typeof value === 'string' && value.startsWith('#')) {
    node.setField(key, '0x' + value.slice(1) + (value.length === 7 ? 'FF' : ''));
    return;
  }
  if (__ROKU__) {
    // HSC widens integer products to avoid overflow. SceneGraph rejects those
    // LongIntegers in vectors and TimeGrid fields. Keep epoch seconds exact.
    if (key === 'translation' && Array.isArray(value) && value.length === 2) {
      hs_native_roku(`
        if type(value[0]) = "LongInteger" or type(value[1]) = "LongInteger"
          fieldX! = value[0]
          fieldY! = value[1]
          value = [fieldX!, fieldY!]
        end if
      `);
    }
    if ((key === 'contentStartTime' || key === 'leftEdgeTargetTime') && typeof value === 'number') {
      hs_native_roku('value = value + 0#');
    }
  }
  node.setField(key, value);
}

function bindOne(node: ISGNNode, key: string, reader: Read, media: boolean) {
  createEffect(() => { setOne(node, key, reader(), media); });
}

function intrinsic(kind: string, props: Props, live?: Record<string, Read>, children?: Read): ISGNNode {
  const node = CreateObject<ISGNNode>('roSGNode', kind);
  if (!node) throw new Error('Cannot create SceneGraph node ' + kind);
  const media = kind === 'Video' || kind === 'Audio';
  const names = Object.keys(props);
  for (let i = 0; i < names.length; i++) {
    const key = names[i];
    if (key === 'hsBindings' || (media && key === 'control')) continue;
    setOne(node, key, props[key], media);
  }
  if (live) {
    const keys = Object.keys(live);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (media && key === 'control') continue;
      bindOne(node, key, live[key], media);
    }
  }
  if (media) {
    // Play only after binding the content and listeners. A ref can also start
    // playback without a control attribute, so every media node needs teardown.
    if (live?.control) bindOne(node, 'control', live.control, true);
    else if (props.control !== undefined) createEffect(() => { setOne(node, 'control', props.control); });
    onCleanup(() => { node.setField('control', 'stop'); });
  }
  if (children && kind.toLowerCase() === 'layoutgroup') {
    // LayoutGroup positions its immediate children. A Group around an entire
    // For makes all rows occupy one slot. Let this parent own the list update.
    createEffect(() => {
      const items = withContext('directItems', true, children) as Child;
      append(node, items);
      onCleanup(() => { detach(node, items); });
    });
  } else if (children) {
    const contents = (kind.toLowerCase() === 'contentnode' ? withContext('directItems', true, children) : children()) as (Child | Read)[];
    if (kind === 'managedListPanel') {
      // The SDK's XML component moves a direct Panel child into nextPanel.
      // A Group between the list and the dynamic child prevents that operation.
      for (let i = 0; i < contents.length; i++) panelChild(node, contents[i] as Child | Read<Child>);
    } else append(node, contents as Child);
    if (kind === 'panelSet' && props.focusable) requestFocus(node);
  }
  return node;
}

function panelChild(panel: ISGNNode, value: Child | Read<Child>) {
  if (typeof value !== 'function') {
    append(panel, value);
    return;
  }
  const read: Read<Child> = value;
  createEffect(() => {
    const child = read();
    if (child) {
      append(panel, child);
      onCleanup(() => { detach(panel, child); });
    }
  });
}

function region(read: Read): ISGNNode {
  const group = CreateObject<ISGNNode>('roSGNode', 'Group');
  createEffect(() => {
    const child = read() as Child;
    if (!child) return;
    append(group, child);
    onCleanup(() => { detach(group, child); });
  });
  return group;
}

export function hsChild(read: Read): ISGNNode {
  return region(read);
}

function show(props: Props, render?: Read): ISGNNode {
  const keyed = !!hsRead(props, 'keyed');
  const active = createMemo(() => keyed ? hsRead(props, 'when') : !!hsRead(props, 'when'));
  return region(() => {
    const visible = active();
    return untrack(() => {
      if (!visible) return hsRead(props, 'fallback');
      const child = render ? render() : hsRead(props, 'children');
      if (typeof child === 'function') {
        if (keyed) return hsInvoke(child, [visible]);
        return hsInvoke(child, [() => hsRead(props, 'when')]);
      }
      return child;
    });
  });
}

function switchBranch(props: Props, children?: Read): ISGNNode {
  const choices = children ? children() as Match[] : [];
  const matchIndex = createMemo(() => {
    for (let i = 0; i < choices.length; i++) {
      if (hsRead(choices[i].props, 'when')) return i;
    }
    return -1;
  });
  return region(() => {
    const index = matchIndex();
    if (index < 0) return hsRead(props, 'fallback');
    const branch = choices[index];
    return untrack(() => {
      const view = hsInvoke(branch.render, []);
      if (typeof view === 'function') return hsInvoke(view, [() => hsRead(branch.props, 'when')]);
      return view;
    });
  });
}

function indexOfItem(index: number) {
  return () => index;
}

function eachItem(props: Props, render: Read | undefined, indexed: boolean): Child {
  const items = hsRead<unknown[]>(props, 'each');
  if (!items || items.length === 0) return hsRead(props, 'fallback');
  const row = (render ? render() : hsRead(props, 'children')) as (item: unknown, index: unknown) => Child;
  const children: Child[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const child = indexed ? row(() => item, i) : row(item, indexOfItem(i));
    children.push(child);
  }
  return children;
}

function dynamic(props: Props, bindings?: Record<string, Read>, children?: Read): ISGNNode {
  const kind = createMemo(() => hsRead<Tag>(props, 'component'));
  return region(() => {
    const tag = kind();
    if (!tag) return undefined;
    return untrack(() => hsView(tag, props, bindings, children));
  });
}

const ids = { nextValue: 0 };
export function createUniqueId(): string {
  // Avoid HSC's postfix lowering on a module property. That form compares instead of assigning.
  const state = ids;
  state.nextValue = state.nextValue + 1;
  return 'hsSolid' + state.nextValue.toString();
}

/** Bind a Solid tween to the platform's Animation and field interpolator. */
function tween(props: Props): ISGNNode {
  // A shelf can mount a Tween with a fixed card size. That first write needs
  // no animation node, and an unchanged target must never start one.
  const anchor = CreateObject<ISGNNode>('roSGNode', 'Group');
  const tweenNodes: { animation?: ISGNNode; interpolator?: ISGNNode } = {};
  const field = hsRead<string>(props, 'field') ?? 'translation';
  const axis = hsRead<string>(props, 'axis');
  const vector = field === 'translation' || field === 'scale' || field === 'scaleRotateCenter';
  const kind = vector ? 'Vector2DFieldInterpolator' : 'FloatFieldInterpolator';
  let initialized = false;
  createEffect(() => {
    const target = hsRead<Read<ISGNNode>>(props, 'targetRef') ?? hsRead<ISGNNode>(props, 'targetNode');
    const node: ISGNNode = typeof target === 'function' ? hsInvoke(target, []) : target;
    if (!node) return;
    const value = hsRead(props, 'targetValue');
    if (value === undefined || !node.hasField(field)) return;
    const current = node.getField<number[]>(field);
    let goal = value;
    if (axis === 'x') goal = [value, current[1]];
    if (axis === 'y') goal = [current[0], value];
    const duration = hsRead<number>(props, 'duration') ?? 0.3;
    tweenNodes.animation?.setField('control', 'stop');
    if (!initialized || duration <= 0) {
      initialized = true;
      node.setField(field, goal);
      return;
    }
    if (solidValueEqual(current, goal)) return;
    if (!node.id) node.id = createUniqueId();
    if (!tweenNodes.animation || !tweenNodes.interpolator) {
      tweenNodes.animation = CreateObject<ISGNNode>('roSGNode', 'Animation');
      tweenNodes.interpolator = CreateObject<ISGNNode>('roSGNode', kind);
      tweenNodes.animation.appendChild(tweenNodes.interpolator);
      anchor.appendChild(tweenNodes.animation);
    }
    const { animation, interpolator } = tweenNodes;
    animation.update({ duration, easeFunction: hsRead(props, 'easeFunction') ?? 'linear' });
    interpolator.update({ fieldToInterp: node.id + '.' + field, key: [0, 1], keyValue: [current, goal] });
    animation.setField('control', 'start');
  });
  onCleanup(() => { tweenNodes.animation?.setField('control', 'stop'); });
  return anchor;
}

function rowButton(props: Props, index: number, count: number, prefix: string): ISGNNode {
  const button = CreateObject<ISGNNode>('roSGNode', 'Button');
  button.id = prefix + index.toString();
  button.update({ iconUri: '', focusedIconUri: '', minWidth: hsRead(props, 'minWidth') ?? 196 });
  createEffect(() => {
    const item = hsRead<Button[]>(props, 'buttons')[index];
    if (typeof item === 'string') button.setField('text', item);
    else if (item) button.update(item);
  });
  observe(button, 'buttonSelected', () => { hsInvoke(hsRead(props, 'onButtonSelected'), [index]); });
  observe(button, 'focusedChild', () => {
    if (button.hasFocus()) hsInvoke(hsRead(props, 'onButtonFocused'), [index]);
  });
  const item = CreateObject<ISGNNode>('roSGNode', 'focusable');
  item.appendChild(button);
  if (index > 0) item.setField('nextFocusLeft', prefix + (index - 1).toString());
  if (index + 1 < count) item.setField('nextFocusRight', prefix + (index + 1).toString());
  if (index === (hsRead<number>(props, 'focusIdx') ?? 0)) item.setField('hasPreferredFocus', true);
  return item;
}

function buttonRow(props: Props): ISGNNode {
  const group = CreateObject<ISGNNode>('roSGNode', 'focusable-group');
  const row = CreateObject<ISGNNode>('roSGNode', 'LayoutGroup');
  const prefix = hsRead<string>(props, 'id') ?? createUniqueId();
  group.id = prefix;
  group.appendChild(row);
  row.update({ layoutDirection: 'horiz', horizAlignment: 'left', translation: hsRead(props, 'translation') ?? [0, 0],
    itemSpacings: [hsRead(props, 'itemSpacing') ?? 32] });
  const count = createMemo(() => hsRead<Button[]>(props, 'buttons')?.length ?? 0);
  createEffect(() => {
    const n = count();
    const nodes: ISGNNode[] = [];
    for (let i = 0; i < n; i++) nodes.push(rowButton(props, i, n, prefix));
    append(row, nodes);
    onCleanup(() => { detach(row, nodes); });
  });
  createEffect(() => { if (hsRead(props, 'gainFocus')) requestFocus(group); });
  return group;
}

// The pre-JS runtime exposes dialogs on Scene.dialog rather than as visual children.
function dialog(props: Props) {
  const host = contextValue<ISGNNode>('host');
  const marker = CreateObject<ISGNNode>('roSGNode', 'Group');
  createEffect(() => {
    if (!host || !hsRead(props, 'show')) return;
    const scene = host.getScene();
    if (!scene) return;
    const popup = CreateObject<ISGNNode>('roSGNode', 'Dialog');
    const buttons = hsRead<Button[]>(props, 'buttons') ?? [];
    const names: string[] = [];
    for (let i = 0; i < buttons.length; i++) {
      const button = buttons[i];
      names.push(typeof button === 'string' ? button : button.text);
    }
    popup.update({ title: hsRead(props, 'title') ?? '', message: hsRead(props, 'text') ?? '', buttons: names });
    let selected = false;
    observe(popup, 'buttonSelected', index => {
      selected = true;
      hsInvoke(hsRead(props, 'onButtonSelected'), [index]);
      popup.setField('close', true);
    });
    observe(popup, 'wasClosed', closed => {
      if (!closed) return;
      if (!selected) hsInvoke(hsRead(props, 'onDismiss'), []);
      hsInvoke(hsRead(props, 'onClosed'), []);
    });
    scene.setField('dialog', popup);
    onCleanup(() => { popup.setField('close', true); });
  });
  return marker;
}

/** The JSX adapter calls one factory for both native elements and function components. */
export function hsView(tag: 'Match', props: Props, bindings?: Record<string, Read>, children?: Read): Match;
export function hsView<P extends Props>(tag: string | ((props: P) => Child), props: P, bindings?: Record<string, Read>, children?: Read): Child;
export function hsView(tag: Tag, props: Props, bindings?: Record<string, Read>, children?: Read): Child | Match {
  if (typeof tag === 'function') {
    const component: Component = tag;
    // Spreading a component's props forwards its lazy reads. Copy the map so
    // the child's own attributes and children cannot replace the parent's.
    const reactive: Record<string, Read> = props.hsBindings ? { ...props.hsBindings, ...bindings } : bindings ?? {};
    if (children) reactive.children = children;
    props.hsBindings = reactive;
    return untrack(() => component(props));
  }
  // This host reads the UI dimensions directly from the device in useUiResolution().
  if (tag === 'ResolutionProvider') return children ? children() as Child : undefined;
  if (tag === 'Suspense' || tag === 'ErrorBoundary') {
    props.hsBindings = bindings;
    try {
      return children ? children() as Child : undefined;
    } catch (error) {
      if (tag === 'Suspense') throw error;
      const fallback = hsRead<Child | Read<Child>>(props, 'fallback');
      if (typeof fallback === 'function') return hsInvoke(fallback, [error]);
      return fallback;
    }
  }
  if (tag === 'StandardDialogNext') {
    props.hsBindings = bindings;
    return dialog(props);
  }
  if (tag === 'FocusableSlide') {
    props.hsBindings = bindings;
    if (!contextValue('slideWindow')) {
      useFocusable({ focusId: hsRead(props, 'slideFocusId'), onFocusGained: hsRead(props, 'onFocused') });
    }
    return children ? children() as Child : undefined;
  }
  if (tag === 'Tween' || tag === 'ButtonRow') {
    props.hsBindings = bindings;
    return tag === 'Tween' ? tween(props) : buttonRow(props);
  }
  if (tag === 'VideoContentNode') return intrinsic('ContentNode', props, bindings, children);
  if (tag === 'RootFocusBoundary' || tag === 'FocusBoundary' || tag === 'ModalBoundary') {
    props.hsBindings = bindings;
    return boundary(tag, props, children);
  }
  if (tag === 'Match' || tag === 'Switch') {
    props.hsBindings = bindings;
    if (tag === 'Match') return { props, render: children };
    return switchBranch(props, children);
  }
  if (tag === 'Show' || tag === 'For' || tag === 'Index' || tag === 'Dynamic') {
    props.hsBindings = bindings;
    if (tag === 'Show') return show(props, children);
    if (tag === 'Dynamic') return dynamic(props, bindings, children);
    if (bindings?.each && !contextValue('directItems')) return region(() => eachItem(props, children, tag === 'Index'));
    return eachItem(props, children, tag === 'Index');
  }
  return intrinsic(tag, props, bindings, children);
}

export function createFontReady(ref: Read) {
  return () => !!ref();
}

export function getFontMeasure() {
  const registry = CreateObject<ISGROFontRegistry>('roFontRegistry');
  const font = (ref: ISGNNode): ISGROFont => {
    const size = ref.getField<number>('size');
    const uri = ref.getField<string>('uri');
    const effectiveSize = size > 0 ? size : registry.GetDefaultFontSize();
    return registry.GetDefaultFont(effectiveSize, !!uri && uri.toLowerCase().includes('bold'), false);
  };
  const getOneLineWidth = (ref: ISGNNode, value: string, maxWidth: number) => font(ref).GetOneLineWidth(value, maxWidth);
  const getOneLineHeight = (ref: ISGNNode) => font(ref).GetOneLineHeight();
  const getAscent = (ref: ISGNNode) => font(ref).GetAscent();
  const getDescent = (ref: ISGNNode) => font(ref).GetDescent();
  const getMaxAdvance = (ref: ISGNNode) => font(ref).GetMaxAdvance();
  return { getOneLineWidth, getOneLineHeight, getAscent, getDescent, getMaxAdvance };
}

export function createSelector(read: Read) {
  return (key: unknown) => solidValueEqual(read(), key);
}

export function on(read: Read, effect: (value: unknown, previous: unknown) => unknown, options?: Props) {
  let started = false;
  let previous: unknown;
  return () => {
    const value = read();
    if (started || !options?.defer) untrack(() => hsInvoke(effect, [value, previous]));
    previous = value;
    started = true;
  };
}

/** Small mutable record store. Invalidate reads of the store on each path update. */
export function createStore(initial: Props | unknown[]) {
  const [read, write] = createSignal<Props>(initial as Props, { equals: false });
  type Key = string | number;
  const mutate = (key: Key | ((previous: Props) => Props), second?: unknown, third?: unknown, fourth?: unknown) => {
    const state = untrack(read);
    if (typeof key === 'function') {
      write(hsInvoke<Props>(key, [state]));
      return;
    }
    let target = state;
    let field = key;
    let change = second;
    if (third !== undefined) {
      target = state[key] as Props;
      field = second as Key;
      change = third;
    }
    if (fourth !== undefined) {
      target = target[second as Key] as Props;
      field = third as Key;
      change = fourth;
    }
    target[field] = typeof change === 'function' ? hsInvoke(change, [target[field]]) : change;
    write(state);
  };
  return [read, mutate];
}

export function useInput() {
  const { launchParams } = useLaunchConfig();
  return { inputParams: launchParams };
}

export function hsGlyphs(): Props {
  return JSON.parse(ReadAsciiFile('pkg:/data/roku-glyphs.json'));
}
