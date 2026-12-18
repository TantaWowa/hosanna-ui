/** Experimental synchronous Solid 1.x primitives. One independent graph per HSC VM. */
export type Accessor<T> = () => T;
type Update<T> = (T extends (...args: never[]) => unknown ? never : T) | ((previous: T) => T);
export type Setter<T> = ((candidate: Update<T>) => T) & (undefined extends T ? () => undefined : unknown);
export type Signal<T> = [Accessor<T>, Setter<T>];
export interface SignalOptions<T> {
  name?: string;
  equals?: false | ((previous: T, candidate: T) => boolean);
}

type Cleanup = () => void;
type Compute = (previous: unknown) => unknown;
type Primitive = number | string | boolean | undefined;

export interface RenderContext {
  key: string;
  value: unknown;
  parent?: RenderContext;
}

interface Owner {
  context?: RenderContext;
  owned?: Computation[];
  cleanups?: Cleanup[];
  disposed?: boolean;
}

interface Source extends SignalOptions<unknown> {
  value: unknown;
  observers: Computation[];
  state?: number; // Only memos have upstream dependencies.
}

interface Computation extends Owner, Source {
  id: number;
  fn?: Compute;
  memo: boolean;
  sources: Source[];
  state: number;
  parent?: Computation;
}

const CLEAN = 0;
const CHECK = 1;
const STALE = 2;

// The owner, listener and pending queues are temporary roots shared by this VM.
const graph = {
  owner: undefined as Owner | undefined,
  listener: undefined as Computation | undefined,
  memos: [] as Computation[],
  effects: [] as Computation[],
  batching: false,
  roots: 0,
  nextId: 0,
  identity: undefined as typeof roUtils | undefined,
};

/** Capture provider scope when creating a computation, including deferred Show branches. */
export function withContext<T>(key: string, value: unknown, render: () => T): T {
  const owner = graph.owner;
  if (!owner) return render();
  const parent = owner.context;
  owner.context = { key, value, parent };
  let result: T;
  try {
    result = render();
  } catch (error) {
    owner.context = parent;
    throw error;
  }
  owner.context = parent;
  return result;
}

export function contextValue<T = unknown>(key: string): T | undefined {
  let current = graph.owner?.context;
  while (current) {
    if (current.key === key) return current.value as T;
    current = current.parent;
  }
  return undefined;
}

export function createSignal<T>(): Signal<T | undefined>;
export function createSignal<T>(value: T, options?: SignalOptions<T>): Signal<T>;
export function createSignal<T>(value?: T, options?: SignalOptions<T>): Signal<T> {
  const source: Source = { value, observers: [], equals: options?.equals as Source['equals'] };
  const get = () => read(source) as T;
  const set = (candidate: Update<T>): T => {
    const result = typeof candidate === 'function' ? (candidate as (previous: T) => T)(source.value as T) : candidate;
    write(source, result);
    flush();
    return result;
  };
  return [get, set as Setter<T>];
}

export function createMemo<T>(fn: (previous: T | undefined) => T): Accessor<T>;
export function createMemo<T>(fn: (previous: T) => T, initial: T, options?: SignalOptions<T>): Accessor<T>;
export function createMemo<T>(fn: (previous: T) => T, initial?: T, options?: SignalOptions<T>): Accessor<T> {
  const node = createComputation(fn as Compute, initial, true);
  node.equals = options?.equals as Source['equals'];
  evaluate(node, true);
  return () => read(node) as T;
}

export function createEffect<T>(fn: (previous: T | undefined) => T): void;
export function createEffect<T>(fn: (previous: T) => T, initial: T): void;
export function createEffect<T>(fn: (previous: T) => T, initial?: T): void {
  const node = createComputation(fn as Compute, initial, false);
  node.state = STALE;
  graph.effects.push(node);
  flush();
}

/** A deferred render inherits its providers, without retaining its parent computation. */
export function captureContext(): RenderContext | undefined {
  return graph.owner?.context;
}

export function createRoot<T>(fn: (dispose: Cleanup) => T, context?: RenderContext): T {
  const state = graph;
  const owner = state.owner;
  const listener = state.listener;
  const root: Owner = { context: context ?? owner?.context };
  state.owner = root;
  state.listener = undefined;
  state.roots++;
  let result: T;
  try {
    result = fn(() => disposeRoot(root));
  } catch (error) {
    state.roots--;
    restore(owner, listener);
    disposeRoot(root);
    flush();
    throw error;
  }
  state.roots--;
  restore(owner, listener);
  try {
    flush();
  } catch (error) {
    disposeRoot(root);
    throw error;
  }
  return result;
}

export function onCleanup<T extends Cleanup>(fn: T): T {
  const owner = graph.owner;
  if (owner && !owner.disposed) {
    if (!owner.cleanups) owner.cleanups = [];
    owner.cleanups.push(fn);
  }
  return fn;
}

export function batch<T>(fn: () => T): T {
  const state = graph;
  if (state.batching) return fn();
  state.batching = true;
  let result: T;
  try {
    result = fn();
  } catch (error) {
    state.batching = false;
    flush();
    throw error;
  }
  state.batching = false;
  flush();
  return result;
}

export function untrack<T>(fn: () => T): T {
  const listener = graph.listener;
  graph.listener = undefined;
  let result: T;
  try {
    result = fn();
  } catch (error) {
    graph.listener = listener;
    throw error;
  }
  graph.listener = listener;
  return result;
}

function createComputation(fn: Compute, value: unknown, memo: boolean): Computation {
  const state = graph;
  const owner = state.owner;
  state.nextId++;
  const node: Computation = {
    id: state.nextId, fn, value, memo, sources: [], observers: [], state: CLEAN, context: owner?.context,
  };
  if (owner && !owner.disposed) {
    if (!owner.owned) owner.owned = [];
    owner.owned.push(node);
    if ((owner as Computation).id !== undefined) node.parent = owner as Computation;
  }
  return node;
}

function read(source: Source): unknown {
  if (source.state) refresh(source as Computation);
  const listener = graph.listener;
  if (listener !== undefined && !listener.disposed) {
    const observers = source.observers;
    const count = observers.length;
    if (count === 0 || observers[count - 1].id !== listener.id) {
      observers.push(listener);
      listener.sources.push(source);
    }
  }
  return source.value;
}

// HSC's generic === can compare arrays and records structurally. A Solid write
// compares object identity, including two distinct records with equal fields.
export function solidValueEqual(previous: unknown, candidate: unknown): boolean {
  if (__ROKU__) {
    const kind = typeof previous;
    if (kind !== typeof candidate) return false;
    if (kind !== 'number' && kind !== 'string' && kind !== 'boolean' && kind !== 'undefined') {
      if (!graph.identity) graph.identity = CreateObject<typeof roUtils>('roUtils');
      return graph.identity.IsSameObject(previous, candidate);
    }
  }
  return (previous as Primitive) === (candidate as Primitive);
}

function write(source: Source, value: unknown): void {
  const equals = source.equals;
  if (equals === undefined) {
    if (solidValueEqual(source.value, value)) return;
  } else if (equals && equals(source.value, value)) {
    return;
  }
  source.value = value;
  invalidate(source, STALE);
}

// Direct consumers must run. Descendants only need checking until a memo
// actually changes. A read inside a batch pulls just its own dependencies.
function invalidate(source: Source, state: number): void {
  const observers = source.observers;
  for (let i = 0; i < observers.length; i++) {
    const node = observers[i];
    if (node.state === CLEAN) {
      node.state = state;
      if (node.memo) {
        graph.memos.push(node);
        invalidate(node, CHECK);
      } else {
        graph.effects.push(node);
      }
    } else if (state === STALE) {
      node.state = STALE;
    }
  }
}

function refresh(node: Computation, upstream = false): void {
  // A queued leaf might be replaced by a stale ancestor several owners up.
  // Following its sources back down must not re-enter the same owner.
  if (!upstream && node.parent !== undefined) refresh(node.parent);
  if (node.state === CHECK) {
    for (let i = 0; i < node.sources.length && node.state === CHECK; i++) {
      const source = node.sources[i];
      if (source.state) refresh(source as Computation, true);
    }
    if (node.state === CHECK) node.state = CLEAN;
  }
  if (node.state === STALE) evaluate(node, false);
}

function flush(): void {
  const state = graph;
  if (state.batching) return;
  const memos = state.memos;
  const effects = state.effects;
  const runEffects = state.roots === 0;
  if (memos.length === 0 && (!runEffects || effects.length === 0)) return;
  state.batching = true;
  try {
    let i = 0;
    let j = 0;
    while (i < memos.length || (runEffects && j < effects.length)) {
      while (i < memos.length) {
        refresh(memos[i]);
        i++;
      }
      if (runEffects && j < effects.length) {
        if (j >= 10000) throw new Error('Reactive update loop');
        refresh(effects[j]);
        j++;
      }
    }
  } catch (error) {
    for (let k = 0; k < effects.length; k++) effects[k].state = CLEAN;
    state.batching = false;
    memos.length = 0;
    effects.length = 0;
    throw error;
  }
  state.batching = false;
  memos.length = 0;
  if (runEffects) effects.length = 0;
}

// HSC 1.58 emits finally after a rethrow. Restore explicitly on both paths.
function restore(owner: Owner | undefined, listener: Computation | undefined): void {
  graph.owner = owner;
  graph.listener = listener;
}

function evaluate(node: Computation, initial: boolean): void {
  const state = graph;
  const owner = state.owner;
  const listener = state.listener;
  state.owner = undefined;
  state.listener = undefined;
  let result: unknown;
  try {
    if (!initial) reset(node);
    const fn = node.fn;
    if (fn) {
      state.owner = node;
      state.listener = node;
      result = fn(node.value);
    }
  } catch (error) {
    restore(owner, listener);
    throw error;
  }
  state.owner = owner;
  state.listener = listener;
  if (node.disposed) return;
  // Equality functions are outside the memo's tracking scope.
  if (node.memo && !initial) write(node, result);
  else node.value = result;
}

// Break both directions of every edge before callbacks can write again.
// Swap removal is sufficient for the small fan-outs in this experiment.
function reset(node: Computation): void {
  node.state = CLEAN;
  const sources = node.sources;
  while (sources.length > 0) {
    const source = sources.pop()!;
    const observers = source.observers;
    const last = observers.length - 1;
    for (let i = last; i >= 0; i--) {
      if (observers[i].id === node.id) {
        if (i !== last) observers[i] = observers[last];
        observers.pop();
        break;
      }
    }
  }
  if (node.owned !== undefined || node.cleanups !== undefined) cleanOwned(node);
}

function cleanOwned(owner: Owner): void {
  const owned = owner.owned;
  const cleanups = owner.cleanups;
  // Pop first so a thrown callback cannot leave sibling subscriptions alive.
  try {
    if (owned !== undefined) {
      while (owned.length > 0) {
        const node = owned.pop()!;
        node.disposed = true;
        node.fn = undefined;
        node.equals = undefined;
        node.parent = undefined;
        node.context = undefined;
        if (!node.memo) node.value = undefined;
        reset(node);
      }
    }
    if (cleanups !== undefined) {
      while (cleanups.length > 0) {
        const fn = cleanups.pop()!;
        fn();
      }
    }
  } catch (error) {
    cleanOwned(owner);
    throw error;
  }
}

function disposeRoot(root: Owner): void {
  if (root.disposed) return;
  root.disposed = true;
  root.context = undefined;
  const listener = graph.listener;
  const owner = graph.owner;
  graph.listener = undefined;
  graph.owner = undefined;
  try {
    cleanOwned(root);
  } catch (error) {
    restore(owner, listener);
    throw error;
  }
  restore(owner, listener);
}
