import { makeStructuredDataHandler } from '@roku-sdk/ts-core';
import type { AnNodeRef, TmNodeRef } from '@roku-sdk/interfaces/tm/v1';
import { DirectTree, intern, mount, remoteInput, TaskBridge } from './screen';

const tx = roku.Transaction;
const events = roku.AnchorManipulationEventApi;
const keys = ['', 'up', 'right', 'down', 'left', 'OK'];
const interval = 1000 / 60;
const noop = () => {};
let active: ReturnType<typeof createSession> | undefined;

function createSession(anchor: AnNodeRef) {
  const tree = new DirectTree(anchor);
  const applied = intern('applied');
  const command = intern('taskCommand');
  const task = new TaskBridge((json: string) => events.onAnchorNodeStringPropChange(anchor, command, json));
  let app: ReturnType<typeof mount>;
  let handle: number | undefined;
  let last = 0;
  let deadline = 0;
  let number = 0;
  let input = 0;
  let held = false;
  let quiet = 0;
  const notifications: (() => void)[] = [];

  function frame(code = 0, result = '', preparingRow = false) {
    if (handle !== undefined) clearTimeout(handle);
    handle = undefined;
    const start = performance.now();
    const delta = last ? Math.round(start - last) : 17;
    const writes = tree.writes;
    const translations = tree.translations;
    last = start;
    let startRow = false;
    tx.start();
    try {
      if (!app) app = mount(tree, () => task.createTask());
      if (result) task.receive(result);
      if (notifications.length) {
        for (const notify of notifications.splice(0)) notify();
      }
      const wasMoving = code >= 100 && app.screen?.collection()?.isAnimating;
      if (code >= 100) {
        input = Math.floor(code / 100);
        const key = Math.floor((code % 100) / 2);
        held = code % 2 === 1;
        if (key === 6) {
          if (held) app.closeScreen();
        } else if (app.screen) {
          app.systemService._tick(delta);
          remoteInput(keys[key], held);
        }
      }
      app.advance(delta);
      const cv = app.screen?.collection();
      const submit = performance.now();
      tree.flush();
      const end = performance.now();
      const changed = tree.writes - writes;
      startRow = code >= 100 && !held && !wasMoving && !!cv?.isAnimating && tree.translations === translations;
      quiet = held || cv?.isAnimating || changed || result || code ? 0 : quiet + 1;
      const sample = [++number, input, cv?.focusedIndices[0] ?? -1, cv?.focusedIndices[1] ?? -1,
        cv?.isAnimating ? 1 : 0, app.loaded ? 1 : 0, Math.round((submit - start) * 1000),
        Math.round((end - submit) * 1000), tree.created, changed, tree.moves, tree.orders,
        cv?.isFocused ? 1 : 0, quiet, tree.translations - translations].join('|');
      events.onAnchorNodeStringPropChange(anchor, applied, sample);
    } catch (error) {
      console.error('LIVE_JS_ERROR ' + String(error) + ' ' + (error as Error).stack);
      return;
    } finally {
      tx.end();
    }

    // An incoming key or Task result replaces the pending timer, including
    // row preparation. Nothing runs in the background while stationary.
    if (quiet >= 2 || !app.screen) return;
    // A tap starts motion on release, after TimerService has ticked. The next
    // tick configures the row without translating it. Keep the next 60 Hz
    // deadline from the real keydown rather than restarting on release.
    // Allow at least half a frame of elapsed time for the first movement.
    if (startRow) {
      deadline = Math.max(start + interval / 2, Math.min(deadline, start + interval));
      handle = setTimeout(() => frame(0, '', true), 1);
      return;
    }
    const now = performance.now();
    if (preparingRow) {
      deadline = Math.max(deadline, now + 1);
    } else {
      deadline = code || result ? start + interval : deadline + interval;
      if (deadline - now < interval / 2) deadline = now + interval;
    }
    handle = setTimeout(frame, Math.round(deadline - now));
  }

  return {
    frame,
    posterStatus(ref: TmNodeRef, status: string) {
      const listener = tree.posters.get(ref);
      if (!listener || !app?.screen) return;
      notifications.push(() => {
        if (tree.posters.get(ref) === listener) listener({ getData: () => status });
      });
      if (handle === undefined) handle = setTimeout(frame, 1);
    },
    dispose() {
      if (handle !== undefined) clearTimeout(handle);
      task.dispose();
    },
  };
}
function dispose() {
  active?.dispose();
  active = undefined;
}

roku.Setup.initApiObject({
  anchorNode: {
    createAnchorNode: (_, anchor) => { dispose(); active = createSession(anchor); },
    removeAnchorNode: dispose, removeAllAnchorNodes: dispose,
    updateAnchorNodePropInt: (_, __, code) => { if (code) active?.frame(code); },
    updateAnchorNodePropString: (_, __, data) => { if (data) active?.frame(0, data); },
    updateAnchorNodePropBool: noop, updateAnchorNodePropFloat: noop,
    updateAnchorNodePropArray: noop, updateAnchorNodePropObject: noop,
    registerAnchorNodeEventListener: noop, unregisterAnchorNodeEventListener: noop,
  },
  structuredData: makeStructuredDataHandler(),
  treeManipulation: {
    onNodeNullFieldChange: noop, onNodeBoolFieldChange: noop, onNodeIntFieldChange: noop,
    onNodeFloatFieldChange: noop, onNodeStringFieldChange: (_, ref, __, value) => active?.posterStatus(ref, value),
    onNodeObjectFieldChange: noop, onNodeArrayFieldChange: noop,
  },
});
tx.setErrorCallback?.((ref, count) => {
  for (let i = 0; i < count; i++) console.error('LIVE_TX_ERROR ' + tx.getErrorNodeId?.(ref, i) + '.' + tx.getErrorPropName?.(ref, i) + ' ' + tx.getErrorMessage?.(ref, i));
});
const declare = roku.ComponentDeclarationApi;
const name = intern('LiveHosanna');
declare.declareComponent(name, intern('Group'));
declare.addIntField(name, intern('input'), false, false);
declare.addStringField(name, intern('taskEvent'), false, false);
declare.addStringField(name, intern('taskCommand'), false, true);
declare.addStringField(name, intern('applied'), false, true);
declare.commit();
console.log('LIVE_JS_INIT');
