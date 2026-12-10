import { describe, expect, it, vi } from 'vitest';
import { GridFlowField, GridFlowFieldStep } from './GridFlowField';

// 7x5 grid; '#' blocked. Target marked during tests.
// . . . # . . .
// . . . # . . .
// . . . # # . .
// . . . . . . .
// . . . # . . .
const GRID = [
  '...#...',
  '...#...',
  '...##..',
  '.......',
  '...#...',
];

function createField(): GridFlowField {
  return new GridFlowField({
    width: 7,
    height: 5,
    isBlocked: (x, y) => GRID[y][x] === '#',
  });
}

describe('GridFlowField', () => {
  it('uses a row-major blocked-cell mask without invoking the callback path', () => {
    const blockedCells: number[] = [];
    for (let y = 0; y < GRID.length; y++) {
      for (let x = 0; x < GRID[y].length; x++) {
        blockedCells.push(GRID[y][x] === '#' ? 1 : 0);
      }
    }
    const isBlocked = vi.fn(() => true);
    const field = new GridFlowField({
      width: 7,
      height: 5,
      blockedCells,
      // Supplying both proves the indexed mask is the selected fast path.
      isBlocked,
    });

    expect(field.rebuild(5, 0)).toBe(true);
    expect(field.distanceAt(2, 0)).toBe(9);
    expect(field.distanceAt(3, 0)).toBe(-1);
    expect(isBlocked).not.toHaveBeenCalled();
  });

  it('rejects a blocked-cell mask whose length does not match the normalized grid', () => {
    expect(() => new GridFlowField({
      width: 3,
      height: 2,
      blockedCells: [0, 0, 0, 0, 0],
    })).toThrow('GridFlowField blockedCells length 5 does not match the 3x2 grid (6 cells).');
  });

  it('rebuilds the same target after a retained blocked-cell mask is invalidated', () => {
    const blockedCells = [0, 1, 0];
    const field = new GridFlowField({ width: 3, height: 1, blockedCells });

    expect(field.rebuild(2, 0)).toBe(true);
    expect(field.distanceAt(0, 0)).toBe(-1);

    blockedCells[1] = 0;
    field.invalidate();
    expect(field.distanceAt(2, 0)).toBe(-1);
    expect(field.rebuild(2, 0)).toBe(true);
    expect(field.distanceAt(0, 0)).toBe(2);
  });

  it('requires either a blocked-cell mask or the legacy callback', () => {
    // @ts-expect-error - compile-time callers must provide at least one source;
    // the runtime check remains for JavaScript and unsafely cast input.
    expect(() => new GridFlowField({ width: 2, height: 2 })).toThrow(
      'GridFlowField requires either blockedCells or isBlocked.'
    );
  });

  it('measures BFS distances around walls', () => {
    const field = createField();
    expect(field.rebuild(5, 0)).toBe(true);
    expect(field.distanceAt(5, 0)).toBe(0);
    expect(field.distanceAt(6, 0)).toBe(1);
    // Left of the wall: must route down through row 3 and back up.
    expect(field.distanceAt(2, 0)).toBe(9);
    expect(field.distanceAt(3, 0)).toBe(-1); // blocked cell
  });

  it('steps downhill toward the target and around walls', () => {
    const field = createField();
    field.rebuild(5, 0);
    const step: GridFlowFieldStep = { x: 0, y: 0 };
    // At (2,0), the direct route is blocked by the wall column; downhill is south.
    expect(field.stepToward(2, 0, step)).toBe(true);
    expect(step).toEqual({ x: 0, y: 1 });
    // At (4,3) the downhill route heads up the right-hand corridor.
    expect(field.stepToward(4, 3, step)).toBe(true);
    expect(step.x === 1 || step.y === -1).toBe(true);
  });

  it('reports no step at the target cell so callers steer directly', () => {
    const field = createField();
    field.rebuild(5, 0);
    const step: GridFlowFieldStep = { x: 0, y: 0 };
    expect(field.stepToward(5, 0, step)).toBe(false);
  });

  it('spreads a rebuild across calls under a cell budget', () => {
    const field = createField();
    let complete = field.rebuild(5, 0, 4);
    expect(complete).toBe(false);
    let guard = 0;
    while (!complete && guard < 32) {
      complete = field.rebuild(5, 0, 4);
      guard++;
    }
    expect(complete).toBe(true);
    expect(field.distanceAt(2, 0)).toBe(9);
  });

  it('restarts cleanly when the target moves', () => {
    const field = createField();
    field.rebuild(5, 0);
    field.rebuild(0, 0);
    expect(field.distanceAt(0, 0)).toBe(0);
    // (0,0)->(5,0) detours down and around the wall column: 11 steps.
    expect(field.distanceAt(5, 0)).toBe(11);
  });

  it('marks unreachable pockets and returns false from stepToward', () => {
    const walled = new GridFlowField({
      width: 3,
      height: 3,
      // Centre cell sealed by a ring of walls.
      isBlocked: (x, y) => !(x === 1 && y === 1) && !(x === 0 && y === 0),
    });
    walled.rebuild(0, 0);
    const step: GridFlowFieldStep = { x: 0, y: 0 };
    expect(walled.distanceAt(1, 1)).toBe(-1);
    expect(walled.stepToward(1, 1, step)).toBe(false);
  });
});
