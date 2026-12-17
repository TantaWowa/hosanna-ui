import { solidValueEqual, batch, createEffect, createSignal, onCleanup, untrack } from '@hs-src/hosanna-solid/solid';
import { hsInvoke, type Read, type Props } from '@hs-src/hosanna-solid/properties';

type Pending = { hsPending: boolean; settled: boolean; failed: boolean; value?: unknown; observers: Continuation[] };
type Handler = (value: unknown) => unknown;
type Continuation = { child: Pending; success?: Handler; failure?: Handler };

function makePending(): Pending {
  return { hsPending: true, settled: false, failed: false, observers: [] };
}

function consume(task: Pending, observer: Continuation) {
  const child = observer.child;
  const callback = task.failed ? observer.failure : observer.success;
  if (!callback) {
    finish(child, task.value, task.failed);
    return;
  }
  let value;
  try {
    value = hsInvoke(callback, [task.value]);
  } catch (reason) {
    console.info('[solid] continuation threw', reason);
    finish(child, reason, true);
    return;
  }
  finish(child, value, false);
}

// Drain a FIFO instead of recursively resolving chains on the limited render-thread stack.
const jobs: { draining: boolean; list: { task: Pending; observer: Continuation }[] } = { draining: false, list: [] };

function enqueue(task: Pending, observers: Continuation[]) {
  for (let i = 0; i < observers.length; i++) jobs.list.push({ task, observer: observers[i] });
  if (jobs.draining) return;
  jobs.draining = true;
  for (let i = 0; i < jobs.list.length; i++) {
    const job = jobs.list[i];
    consume(job.task, job.observer);
  }
  jobs.list = [];
  jobs.draining = false;
}

function watch(task: Pending, observer: Continuation) {
  if (task.settled) enqueue(task, [observer]);
  else task.observers.push(observer);
}

function isPending(value: unknown): value is Pending {
  return !!value && typeof value === 'object' && !Array.isArray(value) && (value as Props).hsPending === true;
}

function finish(task: Pending, value: unknown, failed: boolean) {
  if (task.settled) return;
  if (!failed && isPending(value)) {
    if (solidValueEqual(task, value)) {
      finish(task, new Error('A continuation cannot resolve to itself'), true);
      return;
    }
    watch(value, { child: task });
    return;
  }
  task.settled = true;
  task.failed = failed;
  task.value = value;
  const listeners = task.observers;
  task.observers = [];
  if (listeners.length) enqueue(task, listeners);
}

export function hsPromise(executor: (resolve: (value?: unknown) => void, reject: (error: unknown) => void) => void): Pending {
  const task = makePending();
  // Adopting an unfinished task still consumes the first resolution.
  const executorState = { called: false };
  const settle = (result: unknown, failed: boolean) => {
    if (executorState.called) return;
    executorState.called = true;
    finish(task, result, failed);
  };
  const resolve = (result?: unknown) => settle(result, false);
  const reject = (reason: unknown) => settle(reason, true);
  try {
    hsInvoke(executor, [resolve, reject]);
  } catch (reason) {
    reject(reason);
  }
  return task;
}

export function hsAttempt(work: Read): Pending {
  const task = makePending();
  try {
    finish(task, untrack(work), false);
  } catch (reason) {
    console.info('[solid] asynchronous failure', reason);
    finish(task, reason, true);
  }
  return task;
}

export function hsResolved(value?: unknown): Pending {
  const task = makePending();
  finish(task, value, false);
  return task;
}

export function hsThen<T = unknown, E = unknown>(source: unknown, success?: (value: T) => unknown, failure?: (reason: E) => unknown): Pending {
  const child = makePending();
  const observer = { child, success: success as Handler, failure: failure as Handler };
  if (isPending(source)) watch(source, observer);
  else watch(hsResolved(source), observer);
  return child;
}

export function hsAfterTry(source: unknown, marker: Props, proceed: Read): Pending {
  return hsThen(source, (value: unknown) => {
    if (solidValueEqual(marker, value)) return proceed();
    return value;
  });
}

const transition = createSignal(0);
const isPendingTransition = () => {
  const read = transition[0];
  return read() > 0;
};

function countPending(count: number) {
  const change = transition[1];
  change(previous => previous + count);
}

export function startTransition(fn: () => void) {
  return batch(fn);
}

export function useTransition(): [Read<boolean>, typeof startTransition] {
  return [isPendingTransition, startTransition];
}

type Fetcher = (source: unknown, context: { value: unknown; refetching: boolean }) => unknown;
type Resource = Read & { hsInfo?: Read<Props> };

export function hsResourceField(resource: Resource, key: string): unknown {
  const info = resource.hsInfo;
  if (!info) return undefined;
  const current = info();
  if (key === 'latest') return resource();
  return current[key];
}

export function createResource(key: Fetcher, loadOrOptions?: Fetcher | Props, options?: Props): [
  Read, { refetch: () => void; mutate: (value: unknown) => unknown },
] {
  const load = typeof loadOrOptions === 'function' ? loadOrOptions : undefined;
  const initial = typeof loadOrOptions === 'object' ? loadOrOptions.initialValue : options?.initialValue;
  const [value, write] = createSignal<unknown>(initial);
  const [info, update] = createSignal<Props>({ state: initial === undefined ? 'unresolved' : 'ready', loading: false });
  const resource = value as Resource;
  resource.hsInfo = info;
  const [version, refresh] = createSignal(0);
  const refetch = () => refresh(previous => previous + 1);
  const seen = { version: 0 };
  createEffect(() => {
    const attempt = version();
    const refetching = attempt !== seen.version;
    seen.version = attempt;
    const source = load ? hsInvoke(key, []) : true;
    if (source === undefined || (typeof source === 'boolean' && !source)) {
      update({ state: 'unresolved', loading: false });
      return;
    }
    const request = { active: true };
    untrack(() => {
      const previous = value();
      update({ state: previous === undefined ? 'pending' : 'refreshing', loading: true });
      countPending(1);
      const release = () => {
        if (!request.active) return;
        request.active = false;
        countPending(-1);
      };
      onCleanup(release);
      const ready = (data: unknown) => {
        if (!request.active) return;
        batch(() => {
          release();
          write(() => data);
          update({ state: 'ready', loading: false });
        });
      };
      const failed = (reason: unknown) => {
        if (!request.active) return;
        batch(() => {
          release();
          update({ state: 'errored', loading: false, error: reason });
        });
      };
      let data: unknown;
      try {
        data = hsInvoke(load ?? key, [source, { value: previous, refetching }]);
      } catch (error) {
        release();
        throw error;
      }
      if (!isPending(data)) {
        ready(data);
        return;
      }
      // The request can be shared and may never settle. Detach the closures
      // from it as soon as this key changes or the screen goes away.
      const task = data;
      const observer: Continuation = { child: makePending(), success: ready, failure: failed };
      if (!task.settled) onCleanup(() => {
        observer.success = undefined;
        observer.failure = undefined;
        const listeners = task.observers;
        for (let i = 0; i < listeners.length; i++) {
          if (solidValueEqual(listeners[i], observer)) {
            listeners.splice(i, 1);
            return;
          }
        }
      });
      watch(task, observer);
    });
  });
  return [resource, { refetch, mutate: write }];
}

// Each continuation retains the cursor, never a reference back to itself.
function advance(items: unknown[], work: Handler, index: number): Pending | undefined {
  if (index >= items.length) return undefined;
  return hsThen(hsInvoke(work, [items[index]]), () => advance(items, work, index + 1));
}

export function hsSequential<T>(items: T[], work: (item: T) => unknown): Pending {
  return hsAttempt(() => advance(items, work as Handler, 0));
}
