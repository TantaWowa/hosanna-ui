import { solidValueEqual, batch, createEffect, createSignal, onCleanup, untrack } from '@hs-src/hosanna-solid/solid';
import { hsInvoke, type Read, type Props } from '@hs-src/hosanna-solid/properties';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

type Listener = { ready: (value: unknown) => void; failed: (reason: unknown) => void };
type Subscription = { attached: boolean; listeners: Listener[] };
type RequestTask = HsPromise<unknown> & { hsResources?: Subscription };

function isRequestTask(value: unknown): value is RequestTask {
  if (!__ROKU__) {
    if (value instanceof Promise) return true;
  }
  return value instanceof HsPromise;
}

function notify(subscription: Subscription, value: unknown, failed: boolean) {
  const listeners = subscription.listeners;
  subscription.listeners = [];
  subscription.attached = false;
  for (let i = 0; i < listeners.length; i++) {
    const callback = failed ? listeners[i].failed : listeners[i].ready;
    callback(value);
  }
}

// HSC owns promise settlement. Keep just one reaction on a shared pending
// promise so repeated mounts can remove their listeners even if it never settles.
function observe(task: RequestTask, listener: Listener) {
  const subscription: Subscription = task.hsResources ?? { attached: false, listeners: [] };
  task.hsResources = subscription;
  subscription.listeners.push(listener);
  onCleanup(() => {
    const listeners = subscription.listeners;
    for (let i = 0; i < listeners.length; i++) {
      if (solidValueEqual(listeners[i], listener)) {
        listeners.splice(i, 1);
        return;
      }
    }
  });
  if (subscription.attached) return;
  subscription.attached = true;
  task.then(value => notify(subscription, value, false), reason => notify(subscription, reason, true));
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

type Fetcher<Source = unknown, Result = unknown> = (source: Source, context: { value: unknown; refetching: boolean }) => Result;
type Resource = Read & { hsInfo?: Read<Props> };

export function hsResourceField(resource: Resource, key: string): unknown {
  const info = resource.hsInfo;
  if (!info) return undefined;
  const current = info();
  if (key === 'latest') return resource();
  return current[key];
}

export function createResource<T>(key: Fetcher<unknown, T | false | undefined>, loadOrOptions?: Fetcher<T> | Props, options?: Props): [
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
  let seenVersion = 0;
  createEffect(() => {
    const attempt = version();
    const refetching = attempt !== seenVersion;
    seenVersion = attempt;
    const source = load ? hsInvoke(key, []) : true;
    if (source === undefined || (typeof source === 'boolean' && !source)) {
      update({ state: 'unresolved', loading: false });
      return;
    }
    let active = true;
    untrack(() => {
      const previous = value();
      update({ state: previous === undefined ? 'pending' : 'refreshing', loading: true });
      countPending(1);
      const release = () => {
        if (!active) return;
        active = false;
        countPending(-1);
      };
      onCleanup(release);
      const ready = (data: unknown) => {
        if (!active) return;
        batch(() => {
          release();
          write(() => data);
          update({ state: 'ready', loading: false });
        });
      };
      const failed = (reason: unknown) => {
        if (!active) return;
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
      if (isRequestTask(data)) observe(data, { ready, failed });
      else ready(data);
    });
  });
  return [resource, { refetch, mutate: write }];
}
