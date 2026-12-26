import { describe, expect, it, vi } from 'vitest';
import { batch, createEffect, createMemo, createRoot, createSignal, onCleanup, untrack } from './solid';
import { createResource, hsResourceField, useTransition } from './resources';
import { HsPromise } from '../hosanna-bridge-core/Promises';
import { hsTakeText, hsWebApi, hsWebGlobals } from './fetch';
import { boundary, useFocusActions, useFocusable } from './navigation';

function deferred() {
  let resolve!: (value?: unknown) => void;
  let reject!: (reason: unknown) => void;
  const task = new HsPromise<unknown>((yes, no) => { resolve = yes; reject = no; }) as
    HsPromise<unknown> & { hsResources?: { listeners: unknown[] } };
  return { task, resolve, reject };
}

describe('Solid project lifetimes', () => {
  it('skips disabled targets when a pending request mounts and when a screen closes', () => {
    const stop = createRoot(dispose => {
      boundary('RootFocusBoundary', {}, () => {
        const focus = useFocusActions();
        const button = useFocusable({ focusId: 'button' });
        focus.setFocus('disabled');
        const disabled = useFocusable({ focusId: 'disabled', canReceiveFocus: () => false });
        const afterMount = focus.focusedId();
        const close = createRoot(remove => {
          useFocusable({ focusId: 'panel' }).focus();
          return remove;
        });
        expect(focus.focusedId()).toBe('panel');
        close();
        expect([afterMount, focus.focusedId()]).toEqual(['button', 'button']);
        expect(button.isFocused()).toBe(true);
        expect(disabled.isFocused()).toBe(false);
      });
      return dispose;
    });
    stop();
  });

  it('switches dependencies and detaches replaced effects and roots', () => {
    const [primary, select] = createSignal(true);
    const [first, setFirst] = createSignal(1);
    const [second, setSecond] = createSignal(2);
    const seen: string[] = [];
    const stop = createRoot(dispose => {
      const current = createMemo(() => primary() ? first() : second());
      createEffect(() => {
        const value = current();
        createEffect(() => { seen.push(value + '/' + untrack(second)); });
        onCleanup(() => { seen.push('end ' + value); });
      });
      return dispose;
    });
    setSecond(3);
    batch(() => { setFirst(4); select(false); setSecond(5); });
    setFirst(6);
    stop();
    stop();
    setSecond(7);
    expect(seen).toEqual(['1/2', 'end 1', '5/5', 'end 5']);
  });

  it('ignores out-of-order results, releases pending state and detaches abandoned loads', () => {
    const [key, setKey] = createSignal(0);
    const [pending] = useTransition();
    const requests = [deferred(), deferred(), deferred()];
    const seen: unknown[] = [];
    const stop = createRoot(dispose => {
      const [value] = createResource(key, id => requests[Number(id)].task);
      createEffect(() => { seen.push(value()); });
      return dispose;
    });
    expect(pending()).toBe(true);
    setKey(1);
    expect(requests[0].task.hsResources?.listeners).toHaveLength(0);
    requests[1].resolve('new');
    requests[0].resolve('stale');
    expect(pending()).toBe(false);
    setKey(2);
    expect(pending()).toBe(true);
    stop();
    expect(pending()).toBe(false);
    requests[2].reject('closed');
    expect(seen).toEqual([undefined, 'new']);
  });

  it('exposes loading, latest and error without carrying a manual refresh over to the next key', () => {
    const requests = [deferred(), deferred(), deferred()];
    const [key, setKey] = createSignal('first');
    const history: unknown[] = [];
    const root = createRoot(dispose => {
      const [item, { refetch }] = createResource(key, (id, info) => {
        history.push([id, info.value, info.refetching]);
        return requests[history.length - 1].task;
      });
      const [seeded] = createResource(() => requests[0].task, { initialValue: 'seed' });
      return { item, seeded, refetch, dispose };
    });
    expect(hsResourceField(root.item, 'loading')).toBe(true);
    expect(hsResourceField(root.seeded, 'state')).toBe('refreshing');
    expect(root.seeded()).toBe('seed');
    requests[0].resolve('one');
    root.refetch();
    expect(hsResourceField(root.item, 'latest')).toBe('one');
    setKey('second');
    requests[1].resolve('stale');
    requests[2].reject('offline');
    expect(hsResourceField(root.item, 'error')).toBe('offline');
    expect(hsResourceField(root.item, 'loading')).toBe(false);
    expect(history).toEqual([['first', undefined, false], ['first', 'one', true], ['second', 'one', false]]);
    root.dispose();
  });

  it('does not retain repeated screen mounts through a long-lived pending task', () => {
    const request = deferred();
    const then = vi.spyOn(request.task, 'then');
    for (let i = 0; i < 100; i++) {
      const stop = createRoot(dispose => {
        createResource(() => request.task);
        return dispose;
      });
      expect(request.task.hsResources?.listeners).toHaveLength(1);
      stop();
    }
    expect(request.task.hsResources?.listeners).toHaveLength(0);
    expect(then).toHaveBeenCalledTimes(1);
    const [pending] = useTransition();
    expect(() => createRoot(() => { createResource(() => { throw new Error('load failed'); }); })).toThrow('load failed');
    expect(pending()).toBe(false);
  });

  it('keeps delivering a shared result when its first listener unmounts a sibling', () => {
    const request = deferred();
    const seen: string[] = [];
    function mount(name: string) {
      return createRoot(dispose => {
        const [result] = createResource(() => request.task);
        createEffect(() => {
          if (!result()) return;
          seen.push(name);
          if (name === 'first') closeSecond();
        });
        return dispose;
      });
    }
    const closeFirst = mount('first');
    const closeSecond = mount('second');
    const closeThird = mount('third');
    request.resolve('ok');
    expect(seen).toEqual(['first', 'third']);
    expect(request.task.hsResources?.listeners).toHaveLength(0);
    closeFirst();
    closeThird();
  });

  it('observes a returned promise and detaches it after a key change or disposal', async () => {
    const [count, setCount] = createSignal(0);
    const events: string[] = [];
    const failure = new Error('failed to start');
    const host = {
      load: (id: number) => new Promise<string>(resolve => {
        events.push('load ' + id);
        if (id === 2) throw failure;
        resolve('title ' + id);
      }),
    };
    const root = createRoot(dispose => {
      const [title] = createResource(() => count() || false, id => host.load(id));
      createEffect(() => { if (title()) events.push(String(title())); });
      return { title, dispose };
    });
    expect(events).toEqual([]);
    setCount(1);
    expect(events).toEqual(['load 1']);
    await Promise.resolve();
    expect(events).toEqual(['load 1', 'title 1']);
    setCount(2);
    await Promise.resolve();
    expect(hsResourceField(root.title, 'error')).toBe(failure);
    setCount(3);
    setCount(4);
    root.dispose();
    await Promise.resolve();
    expect(events).toEqual(['load 1', 'title 1', 'load 2', 'load 3', 'load 4']);
    expect(root.title()).toBe('title 1');
  });

  it('adopts the result of an async fetcher and ignores its late rejection after disposal', async () => {
    const [pending] = useTransition();
    const [key, setKey] = createSignal(1);
    const root = createRoot(dispose => {
      const [item] = createResource(key, async n => {
        const id = await Promise.resolve(n);
        if (id === 2) throw new Error('closed');
        return id;
      });
      return { item, dispose };
    });
    expect(pending()).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(root.item()).toBe(1);
    expect(pending()).toBe(false);
    setKey(2);
    expect(pending()).toBe(true);
    root.dispose();
    await Promise.resolve();
    await Promise.resolve();
    expect(root.item()).toBe(1);
    expect(pending()).toBe(false);
  });

  it('keeps callable response factories and static helpers local to each catalog environment', () => {
    type Factory = ((body: string) => { body: string }) & { error: () => { status: number }; json: (value: unknown) => { body: string } };
    const first = hsWebGlobals().Response as Factory;
    const second = hsWebGlobals().Response as Factory;
    expect(first).not.toBe(second);
    expect(first('hello').body).toBe('hello');
    expect(first.error().status).toBe(0);
    expect(second.json({ id: 3 }).body).toBe('{"id":3}');
  });

  it('lets cloned responses be consumed independently and rejects a second read', async () => {
    type Response = { body: string; bodyUsed: boolean; clone: () => Response; json: () => HsPromise<unknown> };
    const response = hsWebApi<Response>('Response', ['{"total":2}']);
    const copy = response.clone();
    expect(hsTakeText(response)).toBe('{"total":2}');
    expect(() => hsTakeText(response)).toThrow();
    expect(() => response.clone()).toThrow();
    await expect(copy.json()).resolves.toEqual({ total: 2 });
    await expect(copy.json()).rejects.toMatchObject({ message: 'Body already consumed' });
  });
});
