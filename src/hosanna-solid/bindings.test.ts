import { expect, it, vi } from 'vitest';
import { hsView } from './bindings';
import { createRoot, createSignal } from './solid';

it('allocates a highlight Tween only when its size changes and stops it on interruption or disposal', () => {
  const anchor = { appendChild: vi.fn() };
  const animation = { appendChild: vi.fn(), setField: vi.fn(), update: vi.fn() };
  const interpolator = { update: vi.fn() };
  const nodes = { Group: anchor, Animation: animation, FloatFieldInterpolator: interpolator };
  const node = { id: 'frame', hasField: () => true, getField: vi.fn(() => 200), setField: vi.fn() };
  const [width, setWidth] = createSignal(200);
  const create = vi.fn((_type, kind: keyof typeof nodes) => nodes[kind]);
  vi.stubGlobal('CreateObject', create);
  try {
    const stop = createRoot(dispose => {
      hsView('Tween', { targetNode: node, field: 'width' }, { targetValue: width });
      return dispose;
    });
    expect(node.setField).toHaveBeenCalledWith('width', 200);
    expect(create).toHaveBeenCalledOnce();
    setWidth(350);
    expect(anchor.appendChild).toHaveBeenCalledWith(animation);
    expect(animation.appendChild).toHaveBeenCalledWith(interpolator);
    expect(interpolator.update).toHaveBeenCalledWith({ fieldToInterp: 'frame.width', key: [0, 1], keyValue: [200, 350] });
    node.getField.mockReturnValue(270);
    setWidth(270);
    expect(animation.setField).toHaveBeenLastCalledWith('control', 'stop');
    setWidth(380);
    expect(interpolator.update).toHaveBeenLastCalledWith({ fieldToInterp: 'frame.width', key: [0, 1], keyValue: [270, 380] });
    expect(animation.setField).toHaveBeenLastCalledWith('control', 'start');
    stop();
    setWidth(400);
    expect(animation.setField).toHaveBeenLastCalledWith('control', 'stop');
    expect(interpolator.update).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllGlobals();
  }
});
