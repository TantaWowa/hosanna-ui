import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addImageRetryObserver, removeImageRetryObserver } from '../../src/hosanna-ui/lib/image-retry-utils';
import type { ISGNPoster } from '../../src/hosanna-bridge-targets/common/sg-api';
import { ViewManager } from '../../src/hosanna-ui/lib/ViewManager';
import { NodePool } from '../../src/hosanna-ui/lib/NodePool';
import { NODE_POOL_REQUIRED_FIELD_FALLBACKS } from '../../src/hosanna-ui/lib/node-pool-pristine-schema';
import { ViewPhase } from '../../src/hosanna-ui/lib/renderer-api';
import { ByteArray } from '../../src/hosanna-bridge-targets/roku/hermes/ByteArray.mts';
import { RendererViewManager } from '../../src/hosanna-bridge-targets/roku/hermes/RendererViewManager.mts';
import { DirectTree } from '../../src/hosanna-bridge-targets/roku/hermes/DirectTree.mts';
import { FrameClock } from '../../src/hosanna-bridge-targets/roku/hermes/FrameClock.mts';
import { Task } from '../../src/hosanna-bridge-targets/roku/hermes/Task.mts';
import { encodeMessages, start } from '../../src/hosanna-bridge-targets/roku/hermes/Runtime.mts';

const tm = {
  createNode: vi.fn((_anchor, type) => ({ type })),
  appendNode: vi.fn(), insertNodeBefore: vi.fn(), removeNode: vi.fn(),
  setNodePropArray: vi.fn(), setNodePropInt: vi.fn(), setNodePropString: vi.fn(), setNodePropNull: vi.fn(),
  setNodePropNodeRef: vi.fn(), setNodePropFloat: vi.fn(), setNodePropBool: vi.fn(),
  registerFieldChangeHandler: vi.fn(), unregisterFieldHandler: vi.fn(),
};
const transaction = { start: vi.fn(), end: vi.fn() };
const outgoing = vi.fn();
const send = vi.fn();
const metrics = {
  getOneLineHeight: vi.fn(() => 20),
  getOneLineWidth: vi.fn((_font, text: string) => text.length * 10),
  getAscent: vi.fn(),
  getDescent: vi.fn(),
};
const anchor = {};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('__HERMES_DIAGNOSTICS__', false);
  vi.stubGlobal('roku', {
    Transaction: transaction,
    InternStringApi: { internString: (name: string) => name },
    StructuredDataApi: {
      createArray: () => [],
      appendFloat: (a: number[], n: number) => a.push(n),
      appendString: (a: string[], n: string) => a.push(n),
    },
    TreeManipulationApi: tm,
    AnchorManipulationEventApi: { onAnchorNodeStringPropChange: outgoing },
  });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('direct SceneGraph rendering', () => {
  it('does not render state cleared by an earlier release in the same input transaction', () => {
    const manager = new ViewManager();
    manager.frameClock = new FrameClock(vi.fn());
    const child = {
      _hid: 'old', viewPhase: ViewPhase.Mounted,
      onWillApplyStateChanges: vi.fn(), applyStateChanges: vi.fn(),
    };
    const owner = {
      _hid: 'parent', viewPhase: ViewPhase.Mounted, onWillApplyStateChanges: vi.fn(),
      applyStateChanges() { child.viewPhase = ViewPhase.Unmounted; },
    };
    type View = Parameters<typeof manager.invalidateViewState>[0];
    manager.invalidateViewState(owner as unknown as View);
    manager.invalidateViewState(child as unknown as View);
    manager._tick();
    expect(child.applyStateChanges).not.toHaveBeenCalled();
    child.viewPhase = ViewPhase.Mounted;
    manager.invalidateViewState(child as unknown as View);
    manager._tick();
    expect(child.applyStateChanges).toHaveBeenCalledOnce();
  });

  it('clears a missing visibility binding on a reused fragment but leaves unbound nodes visible', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const badge = tree.scene.createChild('Poster');
    tree.flush();
    expect(tm.setNodePropBool).not.toHaveBeenCalled();
    badge.setField('visible', undefined);
    tree.flush();
    expect(tm.setNodePropBool).toHaveBeenCalledExactlyOnceWith(anchor, badge.ref, 'visible', false);
    badge.setField('visible', true);
    tree.flush();
    expect(tm.setNodePropBool).toHaveBeenLastCalledWith(anchor, badge.ref, 'visible', true);
  });

  it('accepts SceneGraph subtypes without regard to case in nested fragment definitions', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const parent = tree.scene.createChild('GROUP');
    parent.update({ children: [{ subType: 'label', text: 'First film' }] });
    tree.flush();
    const child = parent.getChild(0);
    expect(child.subtype()).toBe('Label');
    expect(tm.createNode).toHaveBeenCalledWith(anchor, 'HosannaLabel');
    expect(tm.setNodePropString).toHaveBeenCalledWith(anchor, child.ref, 'text', 'First film');
    expect(() => parent.createChild('constructor')).toThrow('Unsupported SceneGraph subtype');
  });

  it('keeps the native label font on read and binds a new reference only on mutation', () => {
    const tree = new DirectTree(anchor, send, metrics);
    tree.defaultFontSize = 34;
    const label = tree.scene.createChild('Label');
    label.update({ text: 'Default caption', wrap: true, width: 1800 });
    const font = Reflect.get(label, 'font');
    expect(Reflect.get(label, 'font')).toBe(font);
    expect(font.size).toBe(34);
    tree.flush();
    expect(tm.setNodePropNodeRef).not.toHaveBeenCalled();
    font.size = 26;
    tree.flush();
    expect(tm.setNodePropInt).toHaveBeenCalledWith(anchor, font.ref, 'size', 26);
    expect(tm.setNodePropNodeRef).toHaveBeenCalledExactlyOnceWith(anchor, label.ref, 'font', font.ref);
    font.size = 32;
    tree.flush();
    expect(tm.setNodePropNodeRef).toHaveBeenCalledTimes(1);
  });

  it('measures a Group used as a fragment anchor from its current children before committing', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const group = tree.scene.createChild('Group');
    group.update({ translation: [90, 45] });
    const poster = group.createChild('Poster');
    poster.update({ width: 510, height: 288 });
    const badge = group.createChild('Group');
    badge.update({ translation: [480, 12] });
    badge.createChild('Rectangle').update({ width: 45, height: 24 });
    expect(group.localBoundingRect()).toEqual({ x: 0, y: 0, width: 525, height: 288 });
    badge.update({ visible: false });
    expect(group.localBoundingRect()).toEqual({ x: 0, y: 0, width: 510, height: 288 });
    poster.update({ width: 340, height: 192 });
    expect(group.localBoundingRect()).toMatchObject({ width: 340, height: 192 });
    group.removeChild(poster);
    expect(group.localBoundingRect()).toMatchObject({ width: 0, height: 0 });
    expect(tm.appendNode).not.toHaveBeenCalled();
  });

  it('sends native gradients, radii and the clear operation when a pooled poster loses its style', () => {
    const tree = new DirectTree(anchor, send, metrics, true);
    const poster = tree.scene.createChild('Poster');
    const effect = tree.scene.createChild('Effect');
    expect(poster.hasField('effect')).toBe(true);
    effect.update({ gradientColors: ['#00ff00', 0x00000000], borderRadius: [12, 12, 12, 12], borderColor: '#AABBCCDD' });
    poster.update({ effect, shaderCompatible: true });
    tree.flush();
    expect(tm.setNodePropArray).toHaveBeenCalledWith(anchor, effect.ref, 'gradientColors', ['0x00ff00ff', '0x00000000']);
    expect(tm.setNodePropArray).toHaveBeenCalledWith(anchor, effect.ref, 'borderRadius', [12, 12, 12, 12]);
    expect(tm.setNodePropInt).toHaveBeenCalledWith(anchor, effect.ref, 'borderColor', 0xaabbccdd | 0);
    expect(tm.setNodePropNodeRef).toHaveBeenCalledWith(anchor, poster.ref, 'effect', effect.ref);
    poster.update({ effect: undefined });
    tree.flush();
    tree.flush();
    expect(tm.setNodePropNull).toHaveBeenCalledExactlyOnceWith(anchor, poster.ref, 'effect');
    const fallback = new DirectTree(anchor, send, metrics, false);
    expect(fallback.scene.createChild('Rectangle').hasField('effect')).toBe(false);
  });

  it('sends explicit zero line spacing once so two measured lines fit on the Ultra', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const label = tree.scene.createChild('Label');
    const font = tree.scene.createChild('Font');
    label.update({ text: 'one two', font, width: 40, wrap: true, maxLines: 2 });
    expect(label.localBoundingRect().height).toBe(52);
    label.update({ lineSpacing: 0 });
    expect(label.localBoundingRect().height).toBe(40);
    tree.flush();
    label.update({ lineSpacing: 0 });
    tree.flush();
    expect(tm.setNodePropFloat.mock.calls.filter(call => call[2] === 'lineSpacing'))
      .toEqual([[anchor, label.ref, 'lineSpacing', 0]]);
  });

  it('uses the native Font for measured labels and respects word wrapping and fixed extents', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const label = tree.scene.createChild('Label');
    const font = tree.scene.createChild('Font');
    font.update({ uri: 'pkg:/font.ttf', size: 20 });
    label.update({ text: 'one two three', font });
    expect(label.localBoundingRect()).toMatchObject({ width: 130, height: 20 });
    expect(metrics.getOneLineHeight).toHaveBeenCalledWith(font.ref);
    label.update({ wrap: true, width: 53, lineSpacing: 2, maxLines: 2 });
    expect(label.localBoundingRect()).toMatchObject({ width: 53, height: 42 });
    label.update({ width: 97, height: 45 });
    expect(label.localBoundingRect()).toMatchObject({ width: 97, height: 45 });
    tree.flush();
    expect(tm.setNodePropInt).toHaveBeenCalledWith(anchor, font.ref, 'size', 20);
  });

  it('loads the system font used for measurement once for both dialog labels', () => {
    const tree = new DirectTree(anchor, send, {
      ...metrics,
      getOneLineHeight(ref) {
        // The Ultra needs both a font URI and a Label that loads that reference.
        const configured = tm.setNodePropString.mock.calls.some(([, node, field, value]) =>
          node === ref && field === 'uri' && value === 'font:MediumSystemFont');
        const loaded = tm.setNodePropNodeRef.mock.calls.some(([, , key, font]) => key === 'measureFont' && font === ref);
        if (!configured || !loaded) throw new Error('Font is not yet loaded');
        return 38;
      },
    });
    const scratch = tree.scene.createChild('Label');
    scratch.update({ font: 'font:MediumSystemFont' });
    const font = Reflect.get(scratch, 'font');
    font.size = 36;
    const label = tree.scene.createChild('Label');
    label.update({ font, width: 504, text: 'Hosanna dialog' });
    expect(label.localBoundingRect().height).toBe(38);
    label.update({ wrap: true, text: 'Close to return to Solid' });
    expect(label.localBoundingRect().height).toBe(38);
    tree.flush();
    expect(tm.setNodePropNodeRef).toHaveBeenCalledTimes(1);
    expect(tm.setNodePropString).toHaveBeenCalledWith(anchor, label.ref, 'systemFontSpec', 'font:MediumSystemFont,36');
  });

  function deferredText(initialSize: number) {
    let line = initialSize;
    const height = vi.fn(() => {
      if (line < 0) throw new TypeError('Font has no native metrics yet');
      return line;
    });
    const tree = new DirectTree(anchor, send, { ...metrics, getOneLineHeight: height });
    const font = tree.scene.createChild('Font');
    font.update({ uri: 'pkg:/text.ttf', size: 28 });
    const label = tree.scene.createChild('Label');
    const manager = new RendererViewManager(tree);
    const clock = new FrameClock(() => { manager._tick(); tree.flush(); });
    manager.frameClock = clock;
    function place(text: string, width: number, numLines: number) {
      const measure = vi.fn(() => {
        label.update({ text, font, width, numLines });
        return label.localBoundingRect();
      });
      const view = {
        _hid: text, viewPhase: ViewPhase.Mounted, parent: {},
        onWillApplyStateChanges: vi.fn(), markStateDirtyForViewManager: vi.fn(), applyStateChanges: measure,
      };
      manager.invalidateViewState(view as unknown as Parameters<ViewManager['invalidateViewState']>[0]);
      return { view, measure };
    }
    clock.start();
    return { place, label, height, ready() { line = 34; } };
  }

  it('remeasures the requesting controls once a shared font becomes readable, then sleeps', () => {
    const scene = deferredText(-1);
    const description = scene.place('Description', 801, 3);
    const badge = scene.place('CC', 0, 1);
    const detached = scene.place('Old', 0, 1);
    vi.advanceTimersByTime(20);
    expect(description.measure).toHaveLastReturnedWith(expect.objectContaining({ height: 0 }));
    detached.view.viewPhase = ViewPhase.Unmounted;
    scene.height.mockClear();
    vi.advanceTimersByTime(16);
    expect(scene.height).toHaveBeenCalledTimes(1);
    expect(description.measure).toHaveBeenCalledTimes(1);
    scene.ready();
    vi.advanceTimersByTime(120);
    expect(description.measure).toHaveLastReturnedWith(expect.objectContaining({ width: 801, height: 126 }));
    expect(badge.measure).toHaveLastReturnedWith(expect.objectContaining({ width: 20 }));
    expect(description.measure).toHaveBeenCalledTimes(2);
    expect(detached.view.markStateDirtyForViewManager).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives up on unavailable fonts without rescheduling an idle app', () => {
    const scene = deferredText(0);
    const { measure } = scene.place('Missing font', 0, 1);
    vi.advanceTimersByTime(1000);
    expect(scene.height.mock.calls.length).toBeGreaterThan(1);
    expect(scene.height.mock.calls.length).toBeLessThanOrEqual(9);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not attribute out-of-band measurements to the previous view', () => {
    const scene = deferredText(-1);
    const { measure } = scene.place('', 0, 1);
    vi.advanceTimersByTime(40);
    scene.label.update({ text: 'Measured outside layout' });
    scene.label.localBoundingRect();
    scene.ready();
    vi.advanceTimersByTime(100);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('writes each changed field once and preserves refs through pool round trips', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const row = tree.scene.createChild('Group');
    const holder = tree.scene.createChild('Group');
    const cell = row.createChild('Group');
    const ref = cell.ref;
    const position = [5, 10];
    cell.update({ translation: [0, 2] });
    cell.update({ translation: position });
    position[0] = 74;
    tree.flush();
    expect(tm.setNodePropArray).toHaveBeenCalledExactlyOnceWith(anchor, ref, 'translation', [5, 10]);
    cell.reparent(holder);
    cell.reparent(row);
    cell.update({ translation: [1, 3] });
    cell.update({ translation: [5, 10] });
    tree.flush();
    expect(cell.ref).toBe(ref);
    expect(tm.setNodePropArray).toHaveBeenCalledTimes(1);
    expect(tm.removeNode).not.toHaveBeenCalled();
    expect(tm.createNode).toHaveBeenCalledTimes(3);
    expect(tm.appendNode).toHaveBeenCalledTimes(3);
  });

  it('removes the collection clip when its pooled Group is reused for a dialog', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const holder = tree.scene.createChild('Group');
    vi.stubGlobal('CreateObject', () => holder);
    const pool = new NodePool();
    const grid = pool.get('Group');
    const group = holder.getChild(0);
    tree.scene.appendChild(group);
    group.update({ clippingRect: [0, 0, 0, 0] });
    tree.flush();
    expect(tm.setNodePropArray).not.toHaveBeenCalled();

    group.update({ clippingRect: [0, 0, 1680, 620] });
    tree.flush();
    expect(tm.setNodePropArray).toHaveBeenLastCalledWith(anchor, group.ref, 'clippingRect', [0, 0, 1680, 620]);

    pool.release(grid);
    expect(pool.get('Group')).toBe(grid);
    tree.scene.appendChild(group);
    tree.flush();
    expect(tm.setNodePropArray).toHaveBeenLastCalledWith(anchor, group.ref, 'clippingRect',
      NODE_POOL_REQUIRED_FIELD_FALLBACKS['*'].clippingRect);

    // Reapplying the layout default is a no-op. Other zero-area clips remain intentional.
    expect(group.values.clippingRect).toEqual([0, 0, 0, 0]);
    group.update({ clippingRect: [0, 0, 0, 0] });
    tree.flush();
    expect(tm.setNodePropArray).toHaveBeenCalledTimes(2);
    group.update({ clippingRect: [0, 0, 1680, 0] });
    tree.flush();
    expect(tm.setNodePropArray).toHaveBeenLastCalledWith(anchor, group.ref, 'clippingRect', [0, 0, 1680, 0]);
  });

  it('detaches before reparenting and only edits native order when the order changes', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const first = tree.scene.createChild('Group');
    const second = tree.scene.createChild('Group');
    const a = first.createChild('Poster');
    const b = first.createChild('Label');
    tree.flush();
    first.insertChild(b, 0);
    tree.flush();
    expect(tm.insertNodeBefore).toHaveBeenCalledExactlyOnceWith(anchor, first.ref, b.ref, a.ref);
    expect(tree.orders).toBe(1);
    first.insertChild(b, 0);
    second.appendChild(a);
    tree.flush();
    expect(tm.removeNode).toHaveBeenCalledTimes(2);
    expect(tm.removeNode).toHaveBeenLastCalledWith(anchor, first.ref, a.ref);
    expect(tm.appendNode).toHaveBeenLastCalledWith(anchor, second.ref, a.ref);
    expect(tree.moves).toBe(1);
    expect(a.getParent()).toBe(second);
  });

  it('moves only the raised node when siblings shift by one position', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const row = tree.scene.createChild('Group');
    const [a, b, c, d] = Array.from({ length: 4 }, () => row.createChild('Poster'));
    tree.flush();
    row.appendChild(a);
    tree.flush();
    expect(row.attached).toEqual([b, c, d, a]);
    expect(tm.removeNode).toHaveBeenCalledExactlyOnceWith(anchor, row.ref, a.ref);
    expect(tm.appendNode).toHaveBeenLastCalledWith(anchor, row.ref, a.ref);
    expect(tree.moves).toBe(0);
    expect(tree.orders).toBe(1);
    const e = row.createChild('Label');
    row.insertChild(e, 1);
    row.insertChild(a, 0);
    tree.flush();
    expect(row.attached).toEqual([a, b, e, c, d]);
    expect(tree.orders).toBe(2);
  });

  it('configures a custom font before sharing it across native labels', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const font = tree.scene.createChild('Font');
    font.update({ uri: 'pkg:/font.ttf', size: 42 });
    const a = tree.scene.createChild('Label');
    const b = tree.scene.createChild('Label');
    a.update({ font });
    b.update({ font });
    tree.flush();
    expect(tm.setNodePropInt.mock.invocationCallOrder[0]).toBeLessThan(tm.setNodePropNodeRef.mock.invocationCallOrder[0]);
    expect(tm.setNodePropNodeRef).toHaveBeenCalledWith(anchor, b.ref, 'font', font.ref);
  });

  it('releases a replaced theme’s metric refs without invalidating the new font', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const old = tree.scene.createChild('Font');
    const fresh = tree.scene.createChild('Font');
    for (const font of [old, fresh]) {
      font.update({ uri: 'cachefs:/theme/text.ttf', size: 28 });
      font.rememberFont();
    }
    old.forgetFont();
    tree.flush();
    expect(tm.setNodePropNodeRef).toHaveBeenCalledExactlyOnceWith(anchor, expect.anything(), 'measureFont', fresh.ref);
    expect(tree.measuredFonts.get('cachefs:/theme/text.ttf,28')).toBe(fresh.ref);
    fresh.forgetFont();
    expect(tree.measuredFonts.size).toBe(0);
  });

  it('keeps Image and retry observers active and wakes a sleeping tree for a native retry', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const clock = new FrameClock(() => tree.flush());
    vi.stubGlobal('GetGlobalAA', () => ({ frameClock: clock }));
    const node = tree.scene.createChild('Poster');
    const poster = node as unknown as ISGNPoster;
    const onChange = vi.fn();
    node.observeFieldScoped('loadStatus', event => onChange(event.getData()));
    poster.uri = 'tmp:/poster.jpg';
    addImageRetryObserver(poster, 1, 100);
    clock.start();
    try {
      vi.advanceTimersByTime(20);
      const notify = [...tree.subscriptions.get(node.ref)!.values()][0];
      expect(tm.registerFieldChangeHandler).toHaveBeenCalledExactlyOnceWith(anchor, node.ref, 'loadStatus');
      notify('failed');
      expect(onChange).toHaveBeenCalledWith('failed');
      vi.advanceTimersByTime(120);
      expect(tm.setNodePropString.mock.calls.map(call => call[3])).toEqual([
        'tmp:/poster.jpg', 'tmp:/poster.jpg__hs_image_retry_broken_1', 'tmp:/poster.jpg',
      ]);
      notify('ready');
      expect(onChange).toHaveBeenLastCalledWith('ready');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      removeImageRetryObserver(poster, true);
      clock.stop();
    }
    expect(tree.subscriptions.size).toBe(0);
    expect(tm.unregisterFieldHandler).toHaveBeenCalledExactlyOnceWith(anchor, node.ref, 'loadStatus');
  });

  it('drops an outstanding image retry when the poster is reused before the next frame', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const node = tree.scene.createChild('Poster');
    const poster = node as unknown as ISGNPoster;
    vi.stubGlobal('GetGlobalAA', () => ({ frameClock: { requestFrame: vi.fn() } }));
    poster.uri = 'tmp:/first.jpg';
    tree.flush();
    addImageRetryObserver(poster, 1, 100, 50);
    vi.advanceTimersByTime(155);
    removeImageRetryObserver(poster, true);
    poster.uri = '';
    poster.uri = 'tmp:/second.jpg';
    tree.flush();
    expect(tm.setNodePropString.mock.calls.map(call => call[3])).toEqual(['tmp:/first.jpg', 'tmp:/second.jpg']);
  });

  it('unsubscribes before a pooled poster is assigned a different item', () => {
    const tree = new DirectTree(anchor, send, metrics);
    const poster = tree.scene.createChild('Poster');
    const onChange = vi.fn();
    poster.observeFieldScoped('loadStatus', onChange);
    const handler = [...tree.subscriptions.get(poster.ref)!.values()][0];
    handler('ready');
    expect(onChange.mock.calls[0][0].getData()).toBe('ready');
    poster.unobserveFieldScoped('loadStatus');
    expect(tree.subscriptions.size).toBe(0);
    expect(tm.unregisterFieldHandler).toHaveBeenCalledExactlyOnceWith(anchor, poster.ref, 'loadStatus');
  });
});

describe('JS clock and HSC Task boundary', () => {
  it('accepts the Main timer stop confirmation without driving a second frame clock', () => {
    const path = resolve(__dirname, '../../src/hosanna-bridge-targets/roku/hermes');
    const host = readFileSync(resolve(path, 'HosannaHermes.brs.template'), 'utf8');
    const xml = readFileSync(resolve(path, 'HosannaApp.xml.template'), 'utf8');
    const scene = new DOMParser().parseFromString(xml, 'application/xml');
    expect(host).toContain('command: "UseSceneClock"');
    const signal = scene.querySelector('interface > field[id="hsMainClock"]');
    expect(signal?.getAttribute('type')).toBe('boolean');
    expect(signal?.hasAttribute('onChange')).toBe(false);
    expect(scene.querySelector('Timer')).toBeNull();
  });

  it('encodes callbacks using the HSC build without executing them on the UI thread', () => {
    const run = vi.fn();
    function applyCatalog() { run(); }
    vi.stubGlobal('hosannaNativeTaskPointers', { applyCatalog: 'MyAdapter_43.applyCatalog' });
    const command = { args: { postProcessFunction: applyCatalog, count: 3 } };
    const raw = encodeMessages(4, [{ task: 'http-0', command }]);
    expect(JSON.parse(raw)).toEqual({
      seq: 4, messages: [{ task: 'http-0', command: { args: { postProcessFunction: 'MyAdapter_43.applyCatalog', count: 3 } } }],
    });
    expect(run).not.toHaveBeenCalled();
    expect(command.args.postProcessFunction).toBe(applyCatalog);
    expect(() => encodeMessages(5, [{ task: 'http-1', command: { fn: function toString() {} } }]))
      .toThrow('Missing HSC AsyncFunctionPointer');
  });

  it('drops late input and native callbacks after the anchor is removed', () => {
    const session = start(anchor, {} as never, {}, vi.fn());
    session.dispose();
    session.input('{"seq":1,"args":{},"files":{},"device":{}}');
    session.changed({} as never, 'loadStatus' as never, 'ready');
    expect(transaction.start).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('consumes each timer slot once even when Roku fires a frame early', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(100);
    const tick = vi.fn();
    const clock = new FrameClock(tick);
    clock.timers = { nextFrameDelay: () => 0 } as typeof clock.timers;
    try {
      clock.start();
      // A requested 17 ms timer can arrive at t+15 on the Ultra.
      now.mockReturnValue(115);
      vi.advanceTimersByTime(17);
      expect(tick).toHaveBeenCalledTimes(1);
      now.mockReturnValue(117);
      vi.advanceTimersByTime(2);
      expect(tick).toHaveBeenCalledTimes(1);
      now.mockReturnValue(133);
      vi.advanceTimersByTime(16);
      expect(tick).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(1);
    } finally {
      clock.stop();
      now.mockRestore();
    }
  });

  it('preserves the pending frame when input arrives between timer callbacks', () => {
    const tick = vi.fn();
    const clock = new FrameClock(tick);
    clock.timers = { nextFrameDelay: () => 0 } as typeof clock.timers;
    clock.start();
    vi.advanceTimersByTime(17);
    vi.advanceTimersByTime(8);
    clock.advance();
    expect(tick).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(9);
    expect(tick).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(1);
    clock.stop();
  });

  it('sleeps without work and preempts a distant timer once for input', () => {
    const tick = vi.fn();
    const clock = new FrameClock(tick);
    let delay = 9000;
    clock.timers = { nextFrameDelay: () => delay } as typeof clock.timers;
    clock.start();
    clock.requestFrame();
    vi.advanceTimersByTime(18);
    expect(tick).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    delay = -1;
    clock.advance();
    expect(tick).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
    clock.requestFrame();
    clock.requestFrame();
    expect(vi.getTimerCount()).toBe(1);
    clock.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('pairs every transaction, including an exception, and stops on a fatal error', () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const session = start(anchor, {} as never, {}, () => { throw new Error('launch'); });
      session.input('{"seq":1,"args":{},"files":{},"device":{}}');
      session.input('{"seq":2,"pressed":true,"key":"right"}');
      expect(transaction.start).toHaveBeenCalledTimes(1);
      expect(transaction.end).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledWith(expect.stringContaining('launch'));
      expect(vi.getTimerCount()).toBe(0);
      session.dispose();
    } finally {
      report.mockRestore();
    }
  });

  it('routes ready, request, completion and shutdown to the originating pool only', () => {
    const pool = new Map<string, Task>();
    const task = new Task(pool, send);
    const other = new Task(pool, send);
    task.id = 'primary-0';
    other.id = 'secondary-0';
    const result = vi.fn();
    task.observeFieldScoped('event', event => result(event.getData()));
    task.control = 'RUN';
    other.control = 'RUN';
    const command = { id: 'one', scope: 'File', handler: 'ReadFile', args: { path: 'pkg:/index' } };
    task.command = command;
    expect(send).toHaveBeenLastCalledWith({ task: task.id, command });
    const event = { id: command.id, state: 'completed', data: { nested: [2, 3] } };
    pool.get(task.id)!.receive(event as never);
    expect(result).toHaveBeenCalledExactlyOnceWith(event);
    task.control = 'STOP';
    expect(pool.get(task.id)).toBeUndefined();
    expect(pool.get(other.id)).toBe(other);
  });

  it('preserves UTF-8 and base64 bytes for the native device APIs', () => {
    const original = 'Roku — café テスト';
    const bytes = new ByteArray().FromAsciiString(original);
    const base64 = bytes.ToBase64String();
    expect(base64).toBe(Buffer.from(original).toString('base64'));
    expect(new ByteArray().FromBase64String(base64).ToAsciiString()).toBe(original);
  });
});
