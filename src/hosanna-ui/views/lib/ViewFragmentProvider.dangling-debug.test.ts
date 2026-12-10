import { describe, it, expect } from 'vitest';

/**
 * Mirrors ViewFragmentProvider.getDanglingFragmentsForDebug classification for unit testing without full SG bootstrap.
 */
function classifyFragmentForDebug(
  holderId: string,
  getParent: () => { id?: string } | undefined
): { parentId?: string; isDangling: boolean; danglingReason?: string } {
  const parent = getParent?.();
  const parentId = parent != null && parent.id != null ? String(parent.id) : undefined;
  let isDangling = false;
  let danglingReason = '';
  if (!parent) {
    isDangling = true;
    danglingReason = 'Fragment view has no SG parent';
  } else if (parentId === holderId) {
    isDangling = true;
    danglingReason = 'Fragment view still under fragmentHolder (not attached to row container)';
  }
  return { parentId, isDangling, danglingReason: danglingReason || undefined };
}

describe('ViewFragmentProvider dangling debug classification', () => {
  const holderId = 'fragmentHolder';

  it('flags no parent as dangling', () => {
    const r = classifyFragmentForDebug(holderId, () => undefined);
    expect(r.isDangling).toBe(true);
    expect(r.danglingReason).toContain('no SG parent');
  });

  it('flags fragmentHolder parent as dangling', () => {
    const r = classifyFragmentForDebug(holderId, () => ({ id: holderId }));
    expect(r.isDangling).toBe(true);
    expect(r.parentId).toBe(holderId);
  });

  it('does not flag row container parent', () => {
    const r = classifyFragmentForDebug(holderId, () => ({ id: 'rowContainer' }));
    expect(r.isDangling).toBe(false);
  });
});
