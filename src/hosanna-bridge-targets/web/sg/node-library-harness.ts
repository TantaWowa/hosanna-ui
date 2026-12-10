/**
 * Test/simulator harness for generated node-library mocks.
 *
 * Call registerNodeLibraryMocks() (from @hs-generated/node-library) before
 * using these helpers, so CreateObject('roSGNode', '<Name>') can resolve the
 * generated wrappers.
 *
 * runLibraryTask drives the task lifecycle exactly the way a consumer would
 * on Roku — set args, set control = Run, observe state — and pumps
 * TimerService between microtask flushes so HsPromise/createPortPromise
 * timeout paths progress without a running app loop. Time advancement is
 * driven through TimerService._tick directly (never setTimeout), so the
 * helpers work under Vitest fake timers as well as real ones.
 */
import { ISGNTask, TaskControl } from '../../common/sg-api';

export interface RunLibraryTaskOptions {
  /** Virtual time budget; the task is stopped and an error thrown when exceeded. Default 30000. */
  timeoutMs?: number;
  /** Virtual milliseconds advanced per pump iteration. Default 16. */
  tickMs?: number;
  /** Additional fields to set on the task node before control = Run. */
  fields?: Record<string, unknown>;
  /**
   * Called before each TimerService tick with the tick size. TimerService
   * derives elapsed time from systemService.now(), so tests using a fake
   * clock should advance it here (e.g. `ms => { fakeNow += ms; }`).
   */
  onTick?: (tickMs: number) => void;
}

interface TickService {
  _tick(delta: number): void;
}

type LibraryTaskNode = ISGNTask & Record<string, unknown> & { state?: string };

export async function runLibraryTask<TOutput = unknown>(
  nodeName: string,
  args?: unknown,
  options: RunLibraryTaskOptions = {}
): Promise<TOutput> {
  const { timeoutMs = 30000, tickMs = 16, fields, onTick } = options;

  const task = CreateObject<LibraryTaskNode>('roSGNode', nodeName);
  if (!task) {
    throw new Error(`runLibraryTask: unknown node "${nodeName}" — did you call registerNodeLibraryMocks()?`);
  }

  if (fields) {
    for (const key of Object.keys(fields)) {
      task[key] = fields[key];
    }
  }
  if (args !== undefined) {
    task.args = args;
  }

  task.control = TaskControl.Run;

  const timerService = tryResolveTimerService();
  let elapsed = 0;

  // state transitions: 'run' (set synchronously on control = Run) → 'done' | 'stop'
  for (;;) {
    await flushMicrotasks();

    const state = task.state;
    if (state === 'done') {
      return task.output as TOutput;
    }
    if (state === 'stop') {
      throw new Error(`runLibraryTask: task "${nodeName}" stopped without completing`);
    }
    if (elapsed >= timeoutMs) {
      task.control = TaskControl.Stop;
      throw new Error(`runLibraryTask: task "${nodeName}" did not finish within ${timeoutMs}ms of virtual time`);
    }

    onTick?.(tickMs);
    timerService?._tick(tickMs);
    elapsed += tickMs;
  }
}

export function mountLibraryNode<TNode = Record<string, unknown>>(
  nodeName: string,
  fields?: Record<string, unknown>
): TNode {
  const node = CreateObject<TNode>('roSGNode', nodeName);
  if (!node) {
    throw new Error(`mountLibraryNode: unknown node "${nodeName}" — did you call registerNodeLibraryMocks()?`);
  }
  if (fields) {
    const writable = node as Record<string, unknown>;
    for (const key of Object.keys(fields)) {
      writable[key] = fields[key];
    }
  }
  return node;
}

function tryResolveTimerService(): TickService | undefined {
  const aa = typeof GetGlobalAA === 'function' ? (GetGlobalAA() as Record<string, unknown>) : undefined;
  const ioc = aa?.__hs_ioc as { resolve<T>(key: string): T } | undefined;
  if (!ioc) {
    return undefined;
  }
  try {
    return ioc.resolve<TickService>('timerService');
  } catch {
    return undefined;
  }
}

async function flushMicrotasks(): Promise<void> {
  // Each await yields to the back of the microtask queue; a handful of passes
  // drains chained HsPromise.then() continuations.
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
  }
}
