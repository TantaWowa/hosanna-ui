import { describe, expect, it } from 'vitest';
import { Hs2dTimedModifierSet } from './Hs2dTimedModifierSet';

describe('Hs2dTimedModifierSet', () => {
  it('applies, tracks, and expires timed modifiers', () => {
    const set = new Hs2dTimedModifierSet(4);
    expect(set.apply('rapid', 1000)).toBe(true);
    expect(set.has('rapid')).toBe(true);
    expect(set.count).toBe(1);
    // Not yet expired.
    expect(set.update(500)).toBe(false);
    expect(set.has('rapid')).toBe(true);
    // Expires -> signals change.
    expect(set.update(600)).toBe(true);
    expect(set.has('rapid')).toBe(false);
    expect(set.count).toBe(0);
  });

  it('refreshes an active modifier instead of stacking', () => {
    const set = new Hs2dTimedModifierSet(4);
    set.apply('wide', 1000);
    set.update(800);
    set.apply('wide', 1000); // refresh
    expect(set.count).toBe(1);
    expect(set.update(500)).toBe(false); // refreshed timer still alive
    expect(set.has('wide')).toBe(true);
  });

  it('treats duration 0 as permanent', () => {
    const set = new Hs2dTimedModifierSet(2);
    set.apply('shield', 0);
    expect(set.update(100000)).toBe(false);
    expect(set.has('shield')).toBe(true);
  });

  it('rejects new modifiers when full but still refreshes existing ones', () => {
    const set = new Hs2dTimedModifierSet(2);
    expect(set.apply('a', 1000)).toBe(true);
    expect(set.apply('b', 1000)).toBe(true);
    expect(set.apply('c', 1000)).toBe(false); // full
    expect(set.apply('a', 500)).toBe(true); // refresh works
    expect(set.count).toBe(2);
  });

  it('clear empties the set', () => {
    const set = new Hs2dTimedModifierSet(3);
    set.apply('a', 1000);
    set.apply('b', 1000);
    set.clear();
    expect(set.count).toBe(0);
    expect(set.has('a')).toBe(false);
  });
});
