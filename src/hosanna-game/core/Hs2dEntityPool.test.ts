import { describe, expect, it, vi } from 'vitest';
import { Hs2dEntityPool, type Hs2dEntity } from './Hs2dEntityPool';

interface TestEntity extends Hs2dEntity {
  x: number;
  ageMs: number;
}

function createPool(capacity: number, reuseOldestWhenFull = false): { pool: Hs2dEntityPool<TestEntity>; activated: number[]; deactivated: number[] } {
  const activated: number[] = [];
  const deactivated: number[] = [];
  const pool = new Hs2dEntityPool<TestEntity>({
    id: 'test',
    capacity,
    reuseOldestWhenFull,
    create: (index) => ({ index, active: false, x: 0, ageMs: 0 }),
    onActivate: (item) => activated.push(item.index),
    onDeactivate: (item) => deactivated.push(item.index),
  });
  return { pool, activated, deactivated };
}

describe('Hs2dEntityPool', () => {
  it('preallocates every slot at construction and never grows', () => {
    const create = vi.fn((index: number) => ({ index, active: false, x: 0, ageMs: 0 }));
    const pool = new Hs2dEntityPool<TestEntity>({ id: 'test', capacity: 3, create });

    expect(create).toHaveBeenCalledTimes(3);
    expect(pool.items).toHaveLength(3);
    expect(pool.capacity).toBe(3);

    pool.activate();
    pool.activate();
    pool.activate();
    expect(pool.activate()).toBeUndefined();
    expect(pool.items).toHaveLength(3);
    expect(create).toHaveBeenCalledTimes(3);
  });

  it('activates the first inactive slot and fires lifecycle hooks', () => {
    const { pool, activated, deactivated } = createPool(2);

    const first = pool.activate();
    const second = pool.activate();

    expect(first?.index).toBe(0);
    expect(second?.index).toBe(1);
    expect(first?.active).toBe(true);
    expect(activated).toEqual([0, 1]);

    pool.deactivate(first as TestEntity);
    expect(first?.active).toBe(false);
    expect(deactivated).toEqual([0]);
    expect(pool.activate()?.index).toBe(0);
  });

  it('ignores deactivating an already inactive slot', () => {
    const { pool, deactivated } = createPool(1);
    const item = pool.items[0];

    pool.deactivate(item);

    expect(deactivated).toEqual([]);
  });

  it('reuses the oldest slot when full and configured to do so', () => {
    const { pool, deactivated } = createPool(2, true);

    pool.activate();
    pool.activate();
    const reused = pool.activate();
    const reusedNext = pool.activate();

    expect(reused?.index).toBe(0);
    expect(reusedNext?.index).toBe(1);
    expect(reused?.active).toBe(true);
    // reuse releases the slot (hooks fire) before re-activating it
    expect(deactivated).toEqual([0, 1]);
    expect(pool.countActive()).toBe(2);
  });

  it('deactivates everything and reports stats', () => {
    const { pool } = createPool(3);

    pool.activate();
    pool.activate();
    expect(pool.countActive()).toBe(2);
    expect(pool.getStats()).toEqual({ id: 'test', capacity: 3, activeItems: 2 });

    pool.deactivateAll();
    expect(pool.countActive()).toBe(0);
  });
});
