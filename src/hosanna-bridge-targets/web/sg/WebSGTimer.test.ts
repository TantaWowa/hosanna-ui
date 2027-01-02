import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IROSGNodeEvent, ISGNTimer } from '../../common/sg-api';
import { addWebGlobals, runWithGlobalAA } from './sg-global-functions-web';
import { WebSGScene } from './WebSGScene';

function makeTimer() {
  const node = CreateObject<ISGNTimer>('roSGNode', 'Timer');
  const log: string[] = [];
  node.observeField('control', (event: IROSGNodeEvent<string>) => log.push('control:' + event.getData()));
  node.observeField('fire', (event: IROSGNodeEvent<undefined>) => {
    expect(event.getRoSGNode()).toBe(node);
    expect(event.getData()).toBeUndefined();
    expect(node.fire).toBeUndefined();
    log.push('fire:' + node.control);
  });
  return { node, log };
}

describe('Timer in the JavaScript SceneGraph registry', () => {
  beforeEach(() => {
    addWebGlobals();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('publishes every normalized command, even repeated stops, and cancels on none or an unknown value', () => {
    const { node, log } = makeTimer();
    expect(node.subtype()).toBe('Timer');
    expect(node.isSubtype('Node')).toBe(true);
    expect([node.control, node.duration, node.repeat, node.focusable]).toEqual(['none', 1, false, false]);
    for (const value of ['STOP', 'stop', 'START', 'none', 'start', 'foo']) node.setField('control', value);
    expect(node.control).toBe('');
    expect(log).toEqual(['control:stop', 'control:stop', 'control:start', 'control:none', 'control:start', 'control:']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('restarts a running countdown and lets a fire observer replace its deadline', () => {
    const { node, log } = makeTimer();
    node.duration = 0.5;
    let fires = 0;
    node.observeField('fire', () => {
      if (++fires === 1) node.control = 'start';
    });
    node.control = 'start';
    vi.advanceTimersByTime(300);
    node.control = 'start';
    vi.advanceTimersByTime(499);
    expect(log).toEqual(['control:start', 'control:start']);
    vi.advanceTimersByTime(1);
    expect(node.control).toBe('start');
    vi.advanceTimersByTime(500);
    expect(log).toEqual(['control:start', 'control:start', 'fire:start', 'control:start', 'fire:start', 'control:stop']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('defers zero, cancels within the turn and coalesces two starts', () => {
    const { node, log } = makeTimer();
    node.duration = 0;
    node.control = 'start';
    node.control = 'stop';
    expect(vi.getTimerCount()).toBe(0);
    node.control = 'start';
    node.control = 'start';
    expect(log).toEqual(['control:start', 'control:stop', 'control:start', 'control:start']);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersToNextFrame();
    expect(log.slice(4)).toEqual(['fire:start', 'control:stop']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([0, 1])('keeps a zero restart only if the clock advanced during the callback by %i ms', elapsed => {
    const { node, log } = makeTimer();
    node.duration = 0;
    let calls = 0;
    node.observeField('fire', () => {
      if (++calls > 1) return;
      if (elapsed) vi.advanceTimersByTime(elapsed);
      node.control = 'stop';
      node.control = 'start';
      log.push('returned');
    });
    node.control = 'start';
    vi.advanceTimersByTime(60);
    expect(log).toEqual([
      'control:start', 'fire:start', 'control:stop', 'control:start', 'returned',
      ...(elapsed ? ['fire:start'] : []), 'control:stop',
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([0, 0.03])('stops a repeating timer in its second fire callback at %s seconds', duration => {
    const { node, log } = makeTimer();
    node.duration = duration;
    node.repeat = true;
    let fires = 0;
    node.observeField('fire', () => {
      if (++fires === 2) node.control = 'stop';
    });
    node.control = 'start';
    vi.advanceTimersByTime(150);
    expect(log).toEqual(['control:start', 'fire:start', 'fire:start', 'control:stop']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels the closing scene’s detached, pending and repeating timers only', () => {
    const scene = new WebSGScene();
    const other = new WebSGScene();
    const first = runWithGlobalAA({ scene }, makeTimer);
    const second = runWithGlobalAA({ scene }, makeTimer);
    const third = runWithGlobalAA({ scene: other }, makeTimer);
    scene.removeChild(first.node);
    first.node.duration = 0;
    second.node.repeat = true;
    for (const { node } of [first, second, third]) node.control = 'start';
    scene.unmount();
    // Retained handles cannot re-arm work for a closed scene.
    first.node.control = 'start';
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(2000);
    expect(first.log).toEqual(['control:start']);
    expect(second.log).toEqual(['control:start']);
    expect(third.log).toEqual(['control:start', 'fire:start', 'control:stop']);
    expect(vi.getTimerCount()).toBe(0);
    other.unmount();
  });
});
