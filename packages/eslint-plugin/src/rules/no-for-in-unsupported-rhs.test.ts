import { describe, expect, it } from 'vitest';
import { lintForIn } from '../__test__/for-in-rhs-linter';

describe('no-for-in-unsupported-rhs (HS-1123)', () => {
  it('does nothing without type information', () => {
    expect(lintForIn('declare const values: Map<string, number>; for (const k in values) {}', false)).toEqual([]);
  });

  it('warns on Map and Set iteration even when the entries are nodes', () => {
    expect(lintForIn(`
      interface ISGNPoster { uri: string }
      declare const posters: Map<string, ISGNPoster>;
      declare const keys: Set<string>;
      for (const k in posters) {}
      for (const k in keys) {}
    `)).toEqual([5, 6].map(line => ['forInRhsUnsupportedType', line, 1]));
  });

  it('accepts plain records and node dictionaries with additional named properties', () => {
    expect(lintForIn(`
      interface ISGNPoster { uri: string }
      type Posters = Record<string, ISGNPoster> & { first: ISGNPoster };
      declare const posters: Posters;
      declare const data: Record<string, unknown>;
      for (const k in posters) {}
      for (const k in data) {}
    `)).toEqual([]);
  });
});
