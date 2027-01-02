import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { animateFields, groupAnimations, SceneAnimationClock } from './sceneAnimation';

describe('SceneGraph animation controls', () => {
  let now: number;
  const frames = new Map<number, FrameRequestCallback>();
  const advance = (ms: number) => {
    now += ms;
    const callbacks = [...frames.values()];
    frames.clear();
    for (const frame of callbacks) frame(now);
  };
  const node = () => ({ state: 'stopped' as const, repeat: false, delay: 0 });
  let clock: SceneAnimationClock;
  beforeEach(() => {
    now = 0;
    let handle = 0;
    clock = new SceneAnimationClock();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      frames.set(++handle, fn);
      return handle;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  });

  afterEach(() => {
    clock.close();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // animation-control-probe, Roku OS 15.2. Pausing only affects
  // active children. Finishing writes even the not-yet-started ones.
  it.each([true, false])('pauses, resumes and finishes all children (sequential %s)', sequential => {
    const group = node();
    const children = [node(), node()];
    const values = [0, 0];
    const run = (command: string) => clock.control(group, command, () => groupAnimations(group,
      children.map((child, i) => animateFields(child, 2000, 'outCubic', [p => { values[i] = p; }])),
      sequential,
    ));
    run('start');
    advance(250);
    run('none');
    const paused = values.slice();
    expect(paused[0]).toBeCloseTo(0.33, 2);
    expect(paused[1]).toBe(sequential ? 0 : paused[0]);
    run('pause');
    expect(children.map(item => item.state)).toEqual(['paused', sequential ? 'stopped' : 'paused']);
    expect(frames.size).toBe(0);
    advance(1000);
    expect(values).toEqual(paused);
    run('resume');
    advance(250);
    expect(values[0]).toBeCloseTo(0.58, 2);
    run('finish');
    expect(values).toEqual([1, 1]);
    expect(children.map(item => item.state)).toEqual(['stopped', 'stopped']);
    expect(group.state).toBe('stopped');
    expect(frames.size).toBe(0);
  });

  it('delays the first write, restarts at the first key, and stops all work on close', () => {
    const leaf = { ...node(), repeat: true, delay: 1 };
    const paint = vi.fn();
    const run = (command: string) => clock.control(leaf, command, () => animateFields(leaf, 1000, 'inOutQuad', [paint]));
    run('start');
    advance(999);
    expect(leaf.state).toBe('stopped');
    expect(paint).not.toHaveBeenCalled();
    advance(251);
    expect(paint).toHaveBeenLastCalledWith(0.125);
    advance(1000);
    expect(paint.mock.calls.slice(-2)).toEqual([[1], [0.125]]);
    run('stop');
    expect(frames.size).toBe(0);
    leaf.delay = 0;
    run('start');
    expect(paint).toHaveBeenLastCalledWith(0);
    clock.close();
    advance(1000);
    expect(paint).toHaveBeenLastCalledWith(0);
    expect(frames.size).toBe(0);
  });
});
