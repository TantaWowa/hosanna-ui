import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import type { IROSGNodeEvent, ISGNTask } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AbstractAsyncHandler } from '@hs-src/hosanna-ui/async/AbstractAsyncHandler';
import { AsyncCommandState, AsyncEventType, type IAsyncCommand, type IAsyncEvent } from '@hs-src/hosanna-ui/async/AsyncApi';
import { AsyncCommandHandler } from '@hs-src/hosanna-ui/async/AsyncCommandHandler';
import { AsyncManager } from '@hs-src/hosanna-ui/async/AsyncManager';
import { createRoot, createSignal, withContext } from './solid';
import { hsResourceField, useTransition } from './resources';
import { createTaskResource, useCommand, useTask } from './tasks';

vi.mock('@hs-generated-async/AsyncManager-generated-map', () => ({ __hosanna_integrateGeneratedInfo: vi.fn() }));

// Simulate just the SceneGraph fields. The real handler, queue, manager and
// command registry must agree on the request ID, pool and cancellation token.
class TaskNode {
  id = '';
  manager!: AsyncManager;
  private notify!: (event: { getData: () => IAsyncEvent<unknown> }) => void;
  observeFieldScoped(_field: string, callback: TaskNode['notify']) { this.notify = callback; }
  set control(_value: string) {
    this.manager = new AsyncManager(this as unknown as ISGNTask);
    this.event = { id: this.id, type: AsyncEventType.TaskReady, state: AsyncCommandState.Idle };
  }
  set command(data: IAsyncCommand<unknown>) {
    this.manager.onCommandChange({ getData: () => data } as IROSGNodeEvent<IAsyncCommand<unknown>>);
  }
  set event(data: IAsyncEvent<unknown>) { this.notify({ getData: () => data }); }
}

function mount<T>(render: () => T) {
  return createRoot(dispose => ({ dispose, value: withContext('hosanna', {}, render) }));
}

describe('hosted Solid Task ownership', () => {
  let handler: AsyncCommandHandler;
  let requests: IAsyncCommand<string>[];
  let movies: TaskNode;
  const tick = () => handler._tick(16);
  const finish = (index: number, data: unknown, state = AsyncCommandState.Completed) =>
    movies.manager.completeCommandWithEvent({ id: requests[index].id, data, state });

  beforeEach(() => {
    requests = [];
    class Movies extends AbstractAsyncHandler {
      load(command: IAsyncCommand<string>) {
        requests.push(command);
        command.cancellationToken!.onCancel = vi.fn();
        if (command.args === 'throw') throw new Error('Task unavailable');
      }
    }
    const container = { timerService: { registerTickable: vi.fn() }, systemService: {}, hsFetch: {}, developerUtils: {} };
    const globalAA = { __hs_container: container };
    vi.stubGlobal('GetGlobalAA', () => globalAA);
    Object.assign(AppUtils.instance, { __hs_global: globalAA });
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    vi.stubGlobal('hs_GetAsyncManagerGeneratedInfo', () => ({
      handlerMap: { Movies }, functionMap: { Movies: { LoadMovies: 'load' } },
    }));
    vi.stubGlobal('CreateObject', () => new TaskNode());
    handler = new AsyncCommandHandler();
    Object.assign(container, { asyncCommandHandler: handler });
    handler.start({ default: 1, movies: 1 });
    movies = handler['commandQueuesByTaskId'].get('movies')!.getTasks()[0] as unknown as TaskNode;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('cancels queued and assigned jobs, settles callers and leaves other owners on the pool alone', async () => {
    const first = mount(() => useTask('movies'));
    const second = mount(() => useCommand<string, string[]>('Movies.LoadMovies', 'movies'));
    const queued = first.value('Movies.LoadMovies', 'skip');
    queued.cancel();
    queued.cancel();
    await expect(Promise.resolve(queued.promise)).rejects.toThrow(/cancelled/i);
    const active = first.value('Movies.LoadMovies', 'old');
    const other = second.value('new');
    tick();
    expect(requests.map(item => item.args)).toEqual(['old', 'new']);
    expect(requests[0].taskId).toBe('movies');
    const onCancel = requests[0].cancellationToken!.onCancel;
    first.dispose();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(requests[0].cancellationToken!.onCancel).toBeUndefined();
    expect(requests[0].cancellationToken!.isCancellationRequested()).toBe(true);
    expect(requests[1].cancellationToken!.isCancellationRequested()).toBe(false);
    await expect(Promise.resolve(active.promise)).rejects.toThrow(/cancelled/i);
    await expect(Promise.resolve(first.value('Movies.LoadMovies').promise)).rejects.toThrow(/disposed/i);
    finish(0, ['stale']);
    finish(1, ['new']);
    expect(requests[1].cancellationToken!.onCancel).toBeUndefined();
    await expect(Promise.resolve(other.promise)).resolves.toEqual(['new']);
    second.dispose();
    expect(movies.manager['commandRegistry'].size).toBe(0);
  });

  it('keeps only the latest category and detaches on replacement, failure, retry and disposal', () => {
    const [categoryId, select] = createSignal('slow');
    const [pending] = useTransition();
    const screen = mount(() => {
      const Commands = { LoadMovies: useCommand<string, string[]>('Movies.LoadMovies', 'movies') };
      return createTaskResource(() => categoryId(), Commands.LoadMovies);
    });
    const [read, controls] = screen.value;
    const field = (key: string) => hsResourceField(read, key);
    const queue = handler['commandQueuesByTaskId'].get('movies')!;
    const listeners = () => {
      const request = Array.from(queue['runningCommandsById'].values())[0];
      return (request.promise as unknown as { hsResources: { listeners: unknown[] } }).hsResources.listeners;
    };
    expect(field('loading')).toBe(true);
    tick();
    const previous = listeners();
    expect(previous).toHaveLength(1);
    select('never dispatched');
    select('current');
    expect(previous).toHaveLength(0);
    expect(requests[0].cancellationToken!.isCancellationRequested()).toBe(true);
    tick();
    expect(requests.map(item => item.args)).toEqual(['slow', 'current']);
    finish(1, ['current']);
    // An already posted event can still arrive after the Task receives cancel.
    movies.event = { id: requests[0].id, state: AsyncCommandState.Completed, data: ['late'] };
    expect(read()).toEqual(['current']);
    select('empty');
    tick();
    finish(2, []);
    expect(read()).toEqual([]);
    expect(field('state')).toBe('ready');
    select('retry');
    tick();
    finish(3, 'offline', AsyncCommandState.Failed);
    expect(field('error')).toBe('offline');
    expect(requests[3].cancellationToken!.onCancel).toBeUndefined();
    expect(queue['runningCommandsById'].size).toBe(0);
    controls.refetch();
    tick();
    finish(4, ['recovered']);
    expect(read()).toEqual(['recovered']);
    expect(field('error')).toBeUndefined();
    expect(pending()).toBe(false);
    controls.refetch();
    tick();
    const last = listeners();
    screen.dispose();
    expect(last).toHaveLength(0);
    expect(pending()).toBe(false);
    finish(5, ['after disposal']);
    expect(read()).toEqual(['recovered']);
    expect(queue['runningCommandsById'].size).toBe(0);
  });

  it('pauses a direct command resource, recovers after a throwing handler and releases its listeners', () => {
    const [category, select] = createSignal<string | false>(false);
    const screen = mount(() => createTaskResource<string, string[]>(category, 'Movies.LoadMovies', 'movies'));
    const [read] = screen.value;
    tick();
    expect(requests).toEqual([]);
    select('throw');
    tick();
    expect(hsResourceField(read, 'state')).toBe('errored');
    expect(hsResourceField(read, 'error')).toContain('Movies.LoadMovies');
    expect(requests[0].cancellationToken!.onCancel).toBeUndefined();
    expect(movies.manager['commandRegistry'].size).toBe(0);
    select('next');
    tick();
    finish(1, ['success']);
    expect(read()).toEqual(['success']);
    select('slow');
    tick();
    select(false);
    expect(requests[2].cancellationToken!.isCancellationRequested()).toBe(true);
    expect(hsResourceField(read, 'state')).toBe('unresolved');
    expect(hsResourceField(read, 'loading')).toBe(false);
    screen.dispose();
  });

  it('reports missing commands and pools without using the default queue', async () => {
    expect(() => useTask()).toThrow(/hosted Solid/);
    const screen = mount(() => ({
      missing: useCommand('Movies.LoadMovies', 'missing'),
      dispatch: useTask('movies'),
      resource: createTaskResource(() => 'test', 'Movies.LoadMovies', 'missing')[0],
    }));
    expect(hsResourceField(screen.value.resource, 'state')).toBe('errored');
    expect(hsResourceField(screen.value.resource, 'error')).toMatchObject({ message: 'Unknown Task pool "missing"' });
    await expect(Promise.resolve(screen.value.missing('no pool').promise)).rejects.toThrow(/missing/);
    await expect(Promise.resolve(screen.value.dispatch('Movies').promise)).rejects.toThrow(/Category.Command/);
    for (const name of ['Unknown.LoadMovies', 'Movies.NoSuchCommand']) {
      const request = screen.value.dispatch(name, 'wrong');
      tick();
      await expect(Promise.resolve(request.promise)).rejects.toContain(name);
    }
    expect(requests).toEqual([]);
    expect(movies.manager['commandRegistry'].size).toBe(0);
    screen.dispose();
  });
});
