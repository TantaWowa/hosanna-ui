import { describe, expect, it } from 'vitest';
import { lintForIn } from '../__test__/for-in-rhs-linter';

describe('no-for-in-over-scenegraph-node (HS-1122)', () => {
  it('does nothing without type information', () => {
    expect(lintForIn('for (const k in obj) {} for (const k in unknownVar) {}', false)).toEqual([]);
  });

  it('warns on the node entry and leaves the dictionary alone', () => {
    expect(lintForIn(`
      interface ISGROSGNode { id: string }
      declare const posters: Record<string, ISGROSGNode>;
      for (const k in posters) {}
      for (const k in posters.featured) {}
    `)).toEqual([['forInOverSceneGraphNode', 5, 1]]);
  });

  it('accepts plain records, nested node dictionaries, views and mapped keys', () => {
    expect(lintForIn(`
      interface ISGNPoster { uri: string }
      interface View<T> { node: T }
      type ISGNPosters = Record<'left' | 'right', ISGNPoster>;
      interface ISGNIndex { [id: string]: ISGNPoster; first: ISGNPoster }
      declare const plain: Record<string, unknown>;
      declare const views: Record<string, View<ISGNPoster>>;
      declare const sections: Record<string, Record<string, ISGNPoster>>;
      declare const index: ISGNIndex;
      declare const pair: ISGNPosters;
      declare const mixed: ISGNIndex | Record<string, string>;
      for (const k in plain) {}
      for (const k in views) {}
      for (const k in sections.featured) {}
      for (const k in index) {}
      for (const k in pair) {}
      for (const k in mixed) {}
    `)).toEqual([]);
  });

  it('warns on inherited, indexed and possible nodes while excluding generic BrightScript objects', () => {
    expect(lintForIn(`
      interface IBrsNode {}
      interface Dictionary extends IBrsNode { Count(): number }
      interface ISGROSGNode extends Dictionary { getFields(): object }
      interface Poster extends ISGROSGNode { uri: string }
      interface ISGNIndexed { [key: string]: unknown; id: string }
      declare const poster: Poster;
      declare const data: Dictionary;
      declare const indexed: ISGNIndexed;
      declare const choice: Poster | Record<string, Poster>;
      declare const selected: Poster & { selected: boolean };
      for (const k in data) {}
      for (const k in poster) {}
      for (const k in indexed) {}
      for (const k in choice) {}
      for (const k in selected) {}
    `)).toEqual([13, 14, 15, 16].map(line => ['forInOverSceneGraphNode', line, 1]));
  });
});
