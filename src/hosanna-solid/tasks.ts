import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import type { AsyncCommandHandler } from '@hs-src/hosanna-ui/async/AsyncCommandHandler';
import { useService } from './host';
import { createResource } from './resources';
import { onCleanup } from './solid';

type TaskRequest<T> = { promise: HsPromise<T>; cancel: () => void };
type TaskCommand<Input, Result> = (args: Input) => TaskRequest<Result>;

function rejected<T>(message: string): TaskRequest<T> {
  return { promise: HsPromise.reject<T>(new Error(message)), cancel: () => {} };
}

/** Borrow a pool. Only the requests started by this owner are cancelled on disposal. */
export function useTask(taskId = 'default') {
  const handler = useService<AsyncCommandHandler>('asyncCommandHandler');
  const pending = new Map<string, AsyncCommand>();
  const owner = { disposed: false };
  onCleanup(() => {
    owner.disposed = true;
    // Rejection can synchronously remove a request from pending.
    for (const request of Array.from(pending.values())) request.cancel();
  });
  return <T>(name: string, args?: unknown): TaskRequest<T> => {
    if (owner.disposed) return rejected<T>('Task owner disposed');
    if (!handler.hasTaskPool(taskId)) return rejected<T>(`Unknown Task pool "${taskId}"`);
    if (!name) return rejected<T>('Missing Task command. Expected Category.Command');
    const parts = name.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1] || parts[0].startsWith('$hs$')) {
      return rejected<T>(`Invalid Task command "${name}". Expected Category.Command`);
    }
    const request = new AsyncCommand();
    request.taskId = taskId;
    request.dispatch(name, args);
    pending.set(request.id, request);
    const release = () => { pending.delete(request.id); };
    const promise = request.promise as HsPromise<T>;
    promise.then(release, release);
    return { promise, cancel: () => request.cancel() };
  };
}

/** Bind a generated command name to its input, result and named pool. */
export function useCommand<Input, Result>(name: string, taskId = 'default'): TaskCommand<Input, Result> {
  const dispatch = useTask(taskId);
  return (args: Input) => dispatch<Result>(name, args);
}

/** Reuse the Solid resource's effect, subscription and stale-completion guard. */
export function createTaskResource<Input, Result>(
  source: () => Input | false | undefined, command: TaskCommand<Input, Result> | string, taskId = 'default',
) {
  const load = typeof command === 'string' ? useCommand<Input, Result>(command, taskId) : command;
  return createResource(source, (input: unknown) => {
    const request = load(input as Input);
    // Cleanup is LIFO. The resource first detaches its listener, then cancellation
    // can safely reject the underlying command, even with synchronous HsPromise.
    onCleanup(request.cancel);
    return request.promise;
  });
}
