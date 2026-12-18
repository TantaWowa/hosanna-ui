import { DirectTree, intern } from './DirectTree.mts';
export { intern };
import { FrameClock } from './FrameClock.mts';
import { objectFactory, type Host, type Launch } from './Objects.mts';
import type { Task } from './Task.mts';
import type { AnNodeRef, TmNodeRef, TmStringRef } from '@hs-platform/RokuTree';

declare global {
  const __HERMES_DIAGNOSTICS__: boolean;
  const hosannaNativeTaskPointers: Record<string, string>;
}

// Keep the normal JSON path for input, services and diagnostics. Task arguments
// can additionally carry an exported function that HSC marshals by module id.
function taskPointer(_key: string, value: unknown) {
  if (typeof value !== 'function') return value;
  if (!Object.prototype.hasOwnProperty.call(hosannaNativeTaskPointers, value.name)) {
    throw new Error('Missing HSC AsyncFunctionPointer for ' + value.name);
  }
  return hosannaNativeTaskPointers[value.name];
}

export function encodeMessages(seq: number, messages: object[]) {
  const hasCommands = messages.some(message => 'task' in message && 'command' in message);
  return JSON.stringify({ seq, messages }, hasCommands ? taskPointer : undefined);
}

interface App {
  onRokuSuspend?(args: object): void;
  onRokuResume?(args: object): void;
  tick(delta: number): void;
  onSystemEvent(event: object): unknown;
  onCurrentDesignResolutionChanged(resolution: object): void;
}

type Input =
  | { suspend: object }
  | { resume: object }
  | { service: number; field: string; value: unknown }
  | { key: string; pressed: boolean }
  | { task: string; event: Parameters<Task['receive']>[0] }
  | { resolution: object }
  | { system: object };

export function start(anchor: AnNodeRef, host: Host,
    classes: Record<string, unknown>, createApp: (scene: DirectTree['scene'], args: object) => App) {
  const effects = host.device?.graphicsPlatform === 'opengl' && Number(host.device.osVersion.major) >= 16;
  const tree = new DirectTree(anchor, send, host.metrics, effects);
  const tasks = new Map<string, Task>();
  const field = intern('outgoing');
  const outgoing: object[] = [];
  const queue: Array<() => void> = [];
  let sequence = 0;
  let received = 0;
  let app: App | undefined;
  let frame = 0;
  let failed = false;
  let inFrame = false;
  const clock = new FrameClock(advance);
  const globals = { __hs_container: {}, __hs_pre_init_commands: [], frameClock: clock, global: tree.services.global,
    HS_RokuGlobalInputManager: undefined as { onKeyEvent(key: string, down: boolean): void } | undefined };

  function send(message: object) {
    outgoing.push(message);
    if (!inFrame) clock.requestFrame();
  }

  function launch(payload: Launch) {
    tree.defaultFontSize = Number(payload.device?.defaultFontSize) || 0;
    const create = objectFactory(tree, tasks, send, payload, host);
    const noop = () => {};
    Object.assign(globalThis, {
      GetPlatform: () => 'Roku',
      GetGlobalAA: () => globals,
      CreateObject: create,
      ReadAsciiFile: (path: string) => payload.files[path] ?? '',
      hs_native_roku: noop, hs_native_log: noop,
      hs_console_time: noop, hs_console_timeEnd: noop,
      hs_GetRandomUUID: () => host.device.getRandomUUID(),
      hs_resolveAsyncFunctionPointer: (callback: unknown) => callback,
      hs_getBuildData: () => ({}),
      hs_getClassByName: (name: string) => {
        if (!classes[name]) throw new Error('Missing classMap entry for ' + name);
        return classes[name];
      },
    });
    app = createApp(tree.scene, payload.args);
    clock.start();
  }

  function handle(message: (Input | Launch) & { seq: number }) {
    if (__HERMES_DIAGNOSTICS__) received = message.seq;
    if ('args' in message) return launch(message);
    if (!app) throw new Error('Missing Hosanna application');
    if ('suspend' in message) { app.onRokuSuspend?.(message.suspend); clock.stop(); }
    else if ('resume' in message) { app.onRokuResume?.(message.resume); clock.start(); }
    else if ('service' in message) tree.services.notify(message.service, message.field, message.value);
    else if ('task' in message) tasks.get(message.task)?.receive(message.event);
    else if ('key' in message) {
      if (__HERMES_DIAGNOSTICS__) {
        const current = app as App & { focusManager?: { focusedView?: object }; rootView?: object };
        console.warn('HS_JS_INPUT ' + Boolean(globals.HS_RokuGlobalInputManager) + ' ' +
          current.rootView?.constructor.name + ' ' + current.focusManager?.focusedView?.constructor.name);
      }
      globals.HS_RokuGlobalInputManager?.onKeyEvent(message.key, message.pressed);
    }
    else if ('resolution' in message) app.onCurrentDesignResolutionChanged(message.resolution);
    else app.onSystemEvent(message.system);
  }

  function advance(delta: number) {
    if (failed) return;
    const tx = roku.Transaction;
    let start = 0;
    let writes = 0;
    let translations = 0;
    if (__HERMES_DIAGNOSTICS__) {
      start = performance.now();
      writes = tree.writes;
      translations = tree.translations;
    }
    inFrame = true;
    tx.start();
    try {
      for (const run of queue.splice(0)) run();
      app?.tick(delta);
      let submit = 0;
      if (__HERMES_DIAGNOSTICS__) submit = performance.now();
      tree.flush();
      if (__HERMES_DIAGNOSTICS__) {
        const end = performance.now();
        outgoing.push({ stats: [++frame, Math.round((submit - start) * 1000), Math.round((end - submit) * 1000),
          tree.created, tree.writes - writes, tree.moves, tree.orders, tree.translations - translations, received] });
      }
      if (outgoing.length) {
        const data = encodeMessages(++sequence, outgoing);
        roku.AnchorManipulationEventApi.onAnchorNodeStringPropChange(anchor, field, data);
        outgoing.length = 0;
      }
    } catch (error) {
      failed = true;
      clock.stop();
      console.error('HS_JS_ERROR ' + String(error) + ' ' + (error as Error).stack);
    } finally {
      inFrame = false;
      tx.end();
    }
  }

  return {
    input(raw: string) {
      if (!raw || failed) return;
      queue.push(() => handle(JSON.parse(raw)));
      clock.advance();
    },
    changed(ref: TmNodeRef, field: TmStringRef, value: unknown) {
      const listener = tree.subscriptions.get(ref)?.get(field);
      if (!listener || failed) return;
      queue.push(() => {
        if (tree.subscriptions.get(ref)?.get(field) === listener) listener(value);
      });
      clock.requestFrame();
    },
    dispose() {
      failed = true;
      clock.stop();
      tasks.clear();
      tree.subscriptions.clear();
      outgoing.length = 0;
      queue.length = 0;
    },
  };
}
