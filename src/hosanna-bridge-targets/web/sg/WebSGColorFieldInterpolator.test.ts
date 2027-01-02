import { beforeAll, describe, expect, it } from 'vitest';
import type { ISGNColorFieldInterpolator, ISGNNode, ISGNRectangle } from '../../common/sg-api';
import { addWebGlobals } from './sg-global-functions-web';

function track(values: (number | string)[], keys = [0, 1]) {
  const root = CreateObject<ISGNNode>('roSGNode', 'Group');
  const tile = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
  tile.id = 'tile';
  const node = CreateObject<ISGNColorFieldInterpolator>('roSGNode', 'ColorFieldInterpolator');
  root.appendChild(tile);
  root.appendChild(node);
  node.fieldToInterp = 'tile.color';
  node.key = keys;
  node.keyValue = values;
  return { root, node, tile };
}

describe('ColorFieldInterpolator in the JavaScript factory', () => {
  beforeAll(() => addWebGlobals());

  // Direct fraction writes on an Ultra 4850X, OS 16.0.4. The first
  // segment ran from 0 to 0.25. Compare the packed fields before paint.
  it.each([
    [0xee004400, 0xfa310fab, 0.5, '#07f4e355'],
    [0x646464e3, 0xff00ff36, 0.5, '#58b1858c'],
    [0xd1bc30bb, 0x2e43cfff, 0.5, '#2ed06add'],
    [0x1010ebff, 0x10101fff, 0.5, '#262685ff'],
    [0xff0000ff, 0x00ffffff, 0.5, '#7fff00ff'],
    [0xff00ff21, 0xffff00fd, 0.5, '#00ffff8f'],
    [0xea101022, 0xea1010ef, 0.5, '#ea101088'],
    [0x000000ff, 0xff0000ff, 0.875, '#000000ff'],
  ] as const)('matches %i to %i at %f', (from, to, t, expected) => {
    const { node, tile } = track([from | 0, to | 0]);
    node.fraction = t;
    expect(tile.color).toBe(expected);
  });

  it('keeps declared endpoints and reverses on the local interval between uneven keys', () => {
    const { node, tile } = track(['#1010ebff', '0x10101fff', 0x1010ebff], [0, 0.25, 1]);
    expect(node.subtype()).toBe('ColorFieldInterpolator');
    const sample = (fraction: number) => {
      node.fraction = fraction;
      return tile.color;
    };
    expect([-1, 0, 0.125, 0.25, 0.625, 1, 2].map(sample)).toEqual([
      '#1010ebff',
      '#1010ebff',
      '#262685ff',
      '#10101fff',
      '#262685ff',
      '#1010ebff',
      '#1010ebff',
    ]);
    node.keyValue = [0xff0000ff, 0x00ffffff, 0xff0000ff];
    expect(sample(0.125)).toBe('#7fff00ff');
  });

  it('uses single precision for the fraction and keys before finding the local interval', () => {
    const { node, tile } = track([0x000000ff, 0xff0000ff, 0x00ff00ff], [0, 0.25, 1]);
    node.fraction = 0;
    expect(tile.color).toBe('#000000ff');
    node.fraction = 0.7;
    expect(tile.color).toBe('#ccff00ff');
    node.fraction = 0.9;
    expect(tile.color).toBe('#44ff00ff');
    node.key = [0, 0.7, 1];
    node.fraction = 0.7;
    expect(tile.color).toBe('#ff0000ff');
  });

  it('rebinds to the local target after reparenting', () => {
    const colors = [0xff0000ff, 0x00ffffff];
    const first = track(colors);
    const second = track(colors);
    first.node.fraction = 0.5;
    second.root.appendChild(first.node);
    first.node.fraction = 1;
    expect(first.tile.color).toBe('#7fff00ff');
    expect(second.tile.color).toBe('#00ffffff');
  });

  it('rejects unordered or unpaired keys before painting', () => {
    const { node, tile } = track([0xff0000ff, 0x00ffffff], [0, 0]);
    const previous = tile.color;
    expect(() => (node.fraction = 0.5)).toThrow('Invalid animation keys');
    node.key = [0, 0.5, 1];
    expect(() => (node.fraction = 0.5)).toThrow('Invalid animation keys');
    expect(tile.color).toBe(previous);
  });
});
