import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyFragmentConstraints, applyFragmentConstraintsWithContentHeight, applyFragmentConstraintsWithLayoutCache, clearFragmentConstraintLayoutCache, getFragmentSubviewBottomY } from './FragmentConstraints';
import { applyDataMap } from './FragmentUtils';
import { compileConstraintPlan } from './FragmentConstraintPlan';
import { AppConfig, CompiledConstraintOpKind, ConstraintFunctionName, ConstraintProperty, IViewFragment } from '../views/lib/AppConfig';
import { ViewStatus } from '../hosanna-api';

function createParent(id: string) {
  return {
    id,
    isSameNode(other: unknown) {
      return other === this;
    },
  };
}

function createNode(id: string, bounds: { x?: number; y?: number; width?: number; height?: number; visible?: boolean }, parent: unknown) {
  const node: {
    id: string;
    translation: [number, number];
    width: number;
    height: number;
    visible: boolean;
    getParent: ReturnType<typeof vi.fn>;
    localBoundingRect: ReturnType<typeof vi.fn>;
    boundingRect: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    setField: ReturnType<typeof vi.fn>;
  } = {
    id,
    translation: [bounds.x ?? 0, bounds.y ?? 0] as [number, number],
    width: bounds.width ?? 0,
    height: bounds.height ?? 0,
    visible: bounds.visible ?? true,
    getParent: vi.fn(() => parent),
    localBoundingRect: vi.fn(() => ({ x: 0, y: 0, width: node.width, height: node.height })),
    boundingRect: vi.fn(() => ({ x: node.translation[0], y: node.translation[1], width: node.width, height: node.height })),
    update: vi.fn((fields: { translation?: [number, number]; width?: number; height?: number }) => {
      if (fields.translation) node.translation = fields.translation;
      if (fields.width !== undefined) node.width = fields.width;
      if (fields.height !== undefined) node.height = fields.height;
    }),
    setField: vi.fn((field: string, value: unknown) => {
      Object.assign(node, { [field]: value });
    }),
  };
  return node;
}

describe('constraint cache with bound geometry', () => {
  beforeEach(clearFragmentConstraintLayoutCache);

  function badgeFragment(binding: 'data' | 'callback' = 'data') {
    const parent = createParent('badge-parent');
    const nodes = {
      root: createNode('root', { width: 400, height: 220 }, parent),
      badge: createNode('badge', { width: 0, height: 36 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'badge', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'right', 'right', -8] },
      { viewId: 'badge', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'bottom', 'bottom', -8] },
    ]);
    fragment.dataMap.data.badge = { height: 'height', color: 'color' };
    if (binding === 'data') {
      fragment.dataMap.data.badge.width = 'width';
    } else {
      fragment.dataMap.fn.badge = { width: { funcName: 'badgeWidth', args: [] } };
      fragment.specificViewCallbacks = { badgeWidth: data => data.width };
    }
    return { fragment, badge: nodes.badge };
  }

  function bind(fragment: IViewFragment, width: number, height = 36, color = 'white') {
    applyDataMap(fragment, { width, height, color });
    return applyFragmentConstraintsWithLayoutCache(fragment, { cellWidth: 400, cellHeight: 220 }, 'badge-style');
  }

  it.each(['data', 'callback'] as const)('keeps %s-bound widths distinct across cached fragment instances', binding => {
    const short = badgeFragment(binding);
    const long = badgeFragment(binding);
    bind(short.fragment, 72);
    bind(long.fragment, 120);

    expect(short.badge.width).toBe(72);
    expect(long.badge.width).toBe(120);
    expect(short.badge.translation).toEqual([320, 176]);
    expect(long.badge.translation).toEqual([272, 176]);
  });

  it('recomputes right and bottom pins when a fragment is rebound and reuses the original dimensions', () => {
    const { fragment, badge } = badgeFragment('callback');
    bind(fragment, 72);
    bind(fragment, 120, 48);
    expect([badge.width, badge.height, ...badge.translation]).toEqual([120, 48, 272, 164]);
    bind(fragment, 72);
    expect([badge.width, badge.height, ...badge.translation]).toEqual([72, 36, 320, 176]);
  });

  it('still hits the cache for matching bound geometry when paint changes', () => {
    const first = badgeFragment();
    const second = badgeFragment();
    expect(bind(first.fragment, 72)).toBe(false);
    expect(bind(second.fragment, 72, 36, 'blue')).toBe(true);
    expect(second.badge.width).toBe(72);
    expect(second.badge.translation).toEqual([320, 176]);
    expect(second.badge.setField).toHaveBeenCalledWith('color', 'blue');
  });

  it('recomputes a dependent pin when its bound target moves', () => {
    const { fragment, badge } = badgeFragment();
    fragment.dataMap.data.root = { translation: 'position' };
    fragment.dataMap.constraints = [
      { viewId: 'badge', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['root', 'left', 'right', 12] },
    ];
    applyDataMap(fragment, { width: 72, height: 36, position: [10, 0] });
    applyFragmentConstraintsWithLayoutCache(fragment, undefined, 'target-style');
    applyDataMap(fragment, { width: 72, height: 36, position: [40, 0] });
    applyFragmentConstraintsWithLayoutCache(fragment, undefined, 'target-style');
    expect(badge.translation).toEqual([452, 0]);
  });
});

function createFragment(nodes: Record<string, ReturnType<typeof createNode>>, constraints: IViewFragment['dataMap']['constraints']): IViewFragment {
  return {
    id: 'fragment',
    styleKey: 'cells.test',
    view: nodes.root as unknown as IViewFragment['view'],
    viewStatus: ViewStatus.Normal,
    dataMap: { view: {}, data: {}, fn: {}, constraints },
    dataMapViewsById: nodes as unknown as IViewFragment['dataMapViewsById'],
    viewsById: nodes as unknown as IViewFragment['viewsById'],
    $supportsDataMap: true,
  };
}

describe('applyFragmentConstraints', () => {
  it('pins a child edge to another child edge', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { x: 10, y: 20, width: 100, height: 50 }, parent),
      title: createNode('title', { width: 200, height: 40 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.title.translation).toEqual([122, 0]);
  });

  it('does not measure explicit-size nodes when resolving bounds', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { x: 10, y: 20, width: 100, height: 50 }, parent),
      title: createNode('title', { width: 200, height: 40 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.poster.localBoundingRect).not.toHaveBeenCalled();
    expect(nodes.title.localBoundingRect).not.toHaveBeenCalled();
  });

  it('reuses cached layout writes without remeasuring constraint inputs', () => {
    const parent = createParent('parent');
    const constraints: IViewFragment['dataMap']['constraints'] = [
      { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
    ];
    const firstNodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { x: 10, y: 20, width: 100, height: 50 }, parent),
      title: createNode('title', { width: 200, height: 40 }, parent),
    };
    const secondNodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { x: 999, y: 20, width: 100, height: 50 }, parent),
      title: createNode('title', { width: 200, height: 40 }, parent),
    };

    expect(applyFragmentConstraintsWithLayoutCache(createFragment(firstNodes, constraints), undefined, 'cache-test')).toBe(false);
    expect(applyFragmentConstraintsWithLayoutCache(createFragment(secondNodes, constraints), undefined, 'cache-test')).toBe(true);

    expect(firstNodes.title.translation).toEqual([122, 0]);
    expect(secondNodes.title.translation).toEqual([122, 0]);
    expect(secondNodes.poster.localBoundingRect).not.toHaveBeenCalled();
  });

  it('fills x and width between two anchors', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      left: createNode('left', { x: 20, width: 80, height: 20 }, parent),
      bg: createNode('bg', { width: 1, height: 40 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'bg', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['left', 'right', 'cell', 'right', 10, 30] },
    ]);

    applyFragmentConstraints(fragment, { cellWidth: 400, cellHeight: 200 });

    expect(nodes.bg.translation[0]).toBe(110);
    expect(nodes.bg.width).toBe(260);
  });

  it('clamps fill outputs with explicit constraint options', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      panel: createNode('panel', { width: 1, height: 1 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'panel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0], options: { max: 260 } },
      { viewId: 'panel', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0], options: { min: 240 } },
    ]);

    applyFragmentConstraints(fragment, { cellWidth: 400, cellHeight: 160 });

    expect(nodes.panel.width).toBe(260);
    expect(nodes.panel.height).toBe(240);
  });

  it('does not clamp fill anchor positions when clamping dimensions', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      panel: createNode('panel', { width: 1, height: 1 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'panel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 18, 18], options: { min: 120 } },
      { viewId: 'panel', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 20, 20], options: { max: 80 } },
    ]);

    applyFragmentConstraints(fragment, { cellWidth: 100, cellHeight: 200 });

    expect(nodes.panel.translation).toEqual([18, 20]);
    expect(nodes.panel.width).toBe(120);
    expect(nodes.panel.height).toBe(80);
  });

  it('insets with negative values for background padding', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      label: createNode('label', { x: 100, y: 50, width: 120, height: 30 }, parent),
      bg: createNode('bg', { width: 1, height: 1 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'bg', property: ConstraintProperty.X, fn: ConstraintFunctionName.Inset, args: ['label', -10, -5, -10, -5] },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.bg.translation).toEqual([90, 45]);
    expect(nodes.bg.width).toBe(140);
    expect(nodes.bg.height).toBe(40);
  });

  it('matches size from cell bounds in one constraint update', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      bg: createNode('bg', { width: 1, height: 1 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'bg', property: ConstraintProperty.Width, fn: ConstraintFunctionName.MatchSize, args: ['cell'] },
    ]);

    applyFragmentConstraints(fragment, { cellWidth: 400, cellHeight: 240 });

    expect(nodes.bg.translation).toEqual([0, 0]);
    expect(nodes.bg.width).toBe(400);
    expect(nodes.bg.height).toBe(240);
    expect(nodes.bg.update).toHaveBeenCalledTimes(1);
  });

  it('matches frame from another view with insets', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      label: createNode('label', { x: 100, y: 50, width: 120, height: 30 }, parent),
      bg: createNode('bg', { width: 1, height: 1 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'bg', property: ConstraintProperty.X, fn: ConstraintFunctionName.MatchFrame, args: ['label', -10, -5, -10, -5] },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.bg.translation).toEqual([90, 45]);
    expect(nodes.bg.width).toBe(140);
    expect(nodes.bg.height).toBe(40);
    expect(nodes.bg.update).toHaveBeenCalledTimes(1);
  });

  it('invalidates per-pass bounds memo after a match frame write', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      anchor: createNode('anchor', { x: 30, y: 40, width: 100, height: 50 }, parent),
      bg: createNode('bg', { width: 1, height: 1 }, parent),
      badge: createNode('badge', { width: 20, height: 10 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'bg', property: ConstraintProperty.X, fn: ConstraintFunctionName.MatchFrame, args: ['anchor', 0, 0, 0, 0] },
      { viewId: 'badge', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['bg', 'left', 'right', 6] },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.badge.translation[0]).toBe(136);
  });

  it('computes aspect ratio height from width by default', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { width: 160, height: 0 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: [2] },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.poster.height).toBe(80);
  });

  it('clamps aspect ratio outputs', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { width: 800, height: 0 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: [2], options: { max: 300 } },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.poster.height).toBe(300);
  });

  it('treats hidden references as zero-size at their position', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      hidden: createNode('hidden', { x: 40, y: 5, width: 100, height: 20, visible: false }, parent),
      label: createNode('label', { width: 50, height: 20 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'label', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['hidden', 'left', 'right', 10] },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.label.translation[0]).toBe(50);
  });

  it('uses boundingRect layout origin when logical width/height are zero (falls back past localBoundingRect)', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      anchor: createNode('anchor', { x: 25, y: 30, width: 100, height: 20 }, parent),
      label: createNode('label', { width: 50, height: 20 }, parent),
    };
    nodes.anchor.translation = [25, 30];
    nodes.anchor.width = 0;
    nodes.anchor.height = 0;
    nodes.anchor.localBoundingRect = vi.fn(() => ({ x: 0, y: 0, width: 0, height: 0 }));
    nodes.anchor.boundingRect.mockReturnValue({ x: 0, y: 0, width: 100, height: 20 });
    const fragment = createFragment(nodes, [
      { viewId: 'label', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['anchor', 'left', 'left', 0] },
      { viewId: 'label', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['anchor', 'top', 'top', 0] },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.label.translation).toEqual([0, 0]);
  });

  it('throws for missing references and cross-parent references', () => {
    const parentA = createParent('a');
    const parentB = createParent('b');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parentA),
      label: createNode('label', { width: 50, height: 20 }, parentA),
      other: createNode('other', { width: 50, height: 20 }, parentB),
    };

    expect(() => applyFragmentConstraints(createFragment(nodes, [
      { viewId: 'label', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['missing', 'left', 'right', 0] },
    ]))).toThrow(/missing view/);

    expect(() => applyFragmentConstraints(createFragment(nodes, [
      { viewId: 'label', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['other', 'left', 'right', 0] },
    ]))).toThrow(/outside the same parent/);
  });

  it('resolves computed numeric args for margins, insets, and aspect ratio', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      anchor: createNode('anchor', { x: 20, y: 10, width: 100, height: 50 }, parent),
      label: createNode('label', { width: 50, height: 20 }, parent),
      bg: createNode('bg', { width: 1, height: 1 }, parent),
      poster: createNode('poster', { width: 160, height: 0 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'label', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['anchor', 'left', 'right', 'computed.margin'] },
      { viewId: 'bg', property: ConstraintProperty.X, fn: ConstraintFunctionName.Inset, args: ['anchor', 'computed.inset', 'computed.inset', 'computed.inset', 'computed.inset'] },
      { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: ['computed.ratio'] },
    ]);

    applyFragmentConstraints(fragment, { computed: { margin: 12, inset: 5, ratio: 2 } });

    expect(nodes.label.translation[0]).toBe(132);
    expect(nodes.bg.translation).toEqual([25, 15]);
    expect(nodes.bg.width).toBe(90);
    expect(nodes.bg.height).toBe(40);
    expect(nodes.poster.height).toBe(80);
  });

  it('rejects computed refs in string-only argument positions', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      label: createNode('label', { width: 50, height: 20 }, parent),
    };

    expect(() => applyFragmentConstraints(createFragment(nodes, [
      { viewId: 'label', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['computed.target', 'left', 'right', 0] },
    ]), { computed: { target: 10 } })).toThrow(/does not allow computed arg 0/);
  });

  it('invalidates per-pass bounds memo after a write so later rules see updated geometry', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { x: 0, y: 0, width: 80, height: 50 }, parent),
      title: createNode('title', { x: 0, y: 0, width: 50, height: 20 }, parent),
      badge: createNode('badge', { x: 0, y: 0, width: 30, height: 10 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
      { viewId: 'badge', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['title', 'left', 'left', 0] },
    ]);

    applyFragmentConstraints(fragment);

    expect(nodes.title.translation[0]).toBe(92);
    expect(nodes.badge.translation[0]).toBe(92);
  });
});

describe('compiled constraint plans', () => {
  it('fuses adjacent full-frame fill pairs into one compact frame op', () => {
    const constraints: NonNullable<IViewFragment['dataMap']['constraints']> = [
      { viewId: 'bg', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 8, 12], options: { min: 100 } },
      { viewId: 'bg', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 4, 6], options: { max: 90 } },
    ];

    const plan = compileConstraintPlan(constraints);

    expect(plan.compactOps).toHaveLength(1);
    expect(plan.compactOps?.[0]).toMatchObject({
      kind: CompiledConstraintOpKind.MatchFrame,
      viewId: 'bg',
      fn: ConstraintFunctionName.MatchFrame,
      n0: 8,
      n1: 4,
      n2: 12,
      n3: 6,
      widthMin: 100,
      heightMax: 90,
    });
  });

  it('does not fuse fill pairs when the rules are not the canonical width and height pair', () => {
    const constraints: NonNullable<IViewFragment['dataMap']['constraints']> = [
      { viewId: 'bg', property: ConstraintProperty.X, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
      { viewId: 'bg', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
    ];

    const plan = compileConstraintPlan(constraints);

    expect(plan.compactOps).toHaveLength(2);
    expect(plan.compactOps?.map(op => op.kind)).toEqual([
      CompiledConstraintOpKind.FillX,
      CompiledConstraintOpKind.FillY,
    ]);
  });

  it('matches the interpreter path for computed args and clamps', () => {
    const parent = createParent('parent');
    const mkNodes = () => ({
      root: createNode('root', { width: 400, height: 200 }, parent),
      anchor: createNode('anchor', { x: 20, y: 10, width: 100, height: 50 }, parent),
      bg: createNode('bg', { width: 1, height: 1 }, parent),
    });
    const constraints: NonNullable<IViewFragment['dataMap']['constraints']> = [
      {
        viewId: 'bg',
        property: ConstraintProperty.X,
        fn: ConstraintFunctionName.MatchFrame,
        args: ['anchor', 'computed.padX', 'computed.padY', 'computed.padX', 'computed.padY'],
        options: { min: 30, max: 60 },
      },
      {
        viewId: 'bg',
        property: ConstraintProperty.Width,
        fn: ConstraintFunctionName.FillX,
        args: ['cell', 'left', 'cell', 'right', 'computed.padX', 'computed.padX'],
        options: { max: 220 },
      },
    ];
    const plainNodes = mkNodes();
    const compiledNodes = mkNodes();
    const plainFragment = createFragment(plainNodes, constraints);
    const compiledFragment = createFragment(compiledNodes, constraints);
    compiledFragment.compiledConstraintPlan = compileConstraintPlan(constraints);

    const ctx = { cellWidth: 400, cellHeight: 200, computed: { padX: 12, padY: 4 } };
    applyFragmentConstraints(plainFragment, ctx);
    applyFragmentConstraints(compiledFragment, ctx);

    expect(compiledNodes.bg.translation).toEqual(plainNodes.bg.translation);
    expect(compiledNodes.bg.width).toBe(plainNodes.bg.width);
    expect(compiledNodes.bg.height).toBe(plainNodes.bg.height);
  });

  it('matches the interpreter path when compiledConstraintPlan is attached', () => {
    const parent = createParent('parent');
    const mkNodes = () => ({
      root: createNode('root', { width: 400, height: 200 }, parent),
      left: createNode('left', { x: 20, width: 80, height: 20 }, parent),
      bg: createNode('bg', { width: 1, height: 40 }, parent),
      panel: createNode('panel', { width: 1, height: 1 }, parent),
      poster: createNode('poster', { width: 160, height: 0 }, parent),
      title: createNode('title', { width: 50, height: 20 }, parent),
      label: createNode('label', { x: 60, y: 30, width: 100, height: 24 }, parent),
      padBg: createNode('padBg', { width: 1, height: 1 }, parent),
    });
    const constraints: NonNullable<IViewFragment['dataMap']['constraints']> = [
      { viewId: 'bg', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['left', 'right', 'cell', 'right', 10, 30] },
      { viewId: 'panel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 18, 18], options: { min: 120 } },
      { viewId: 'panel', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 20, 20], options: { max: 80 } },
      { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: [2] },
      { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster.dot', 'left', 'right', 12] },
      { viewId: 'padBg', property: ConstraintProperty.X, fn: ConstraintFunctionName.Inset, args: ['label.dot', -8, -8, -8, -8] },
    ];
    const plainNodes = mkNodes();
    const compiledNodes = mkNodes();
    const plainFragment = createFragment(plainNodes, constraints);
    const compiledFragment = createFragment(compiledNodes, constraints);
    compiledFragment.compiledConstraintPlan = compileConstraintPlan(constraints);

    const ctx = { cellWidth: 400, cellHeight: 200 };
    applyFragmentConstraints(plainFragment, ctx);
    applyFragmentConstraints(compiledFragment, ctx);

    expect(compiledNodes.bg.translation).toEqual(plainNodes.bg.translation);
    expect(compiledNodes.bg.width).toBe(plainNodes.bg.width);
    expect(compiledNodes.panel.translation).toEqual(plainNodes.panel.translation);
    expect(compiledNodes.panel.width).toBe(plainNodes.panel.width);
    expect(compiledNodes.panel.height).toBe(plainNodes.panel.height);
    expect(compiledNodes.poster.height).toBe(plainNodes.poster.height);
    expect(compiledNodes.title.translation).toEqual(plainNodes.title.translation);
    expect(compiledNodes.padBg.translation).toEqual(plainNodes.padBg.translation);
    expect(compiledNodes.padBg.width).toBe(plainNodes.padBg.width);
    expect(compiledNodes.padBg.height).toBe(plainNodes.padBg.height);
  });
});

describe('getFragmentSubviewBottomY', () => {
  it('returns bottom = y + height for a fragment subview', () => {
    const parent = createParent('parent-a');
    const child = createNode('child', { x: 0, y: 100, width: 200, height: 40 }, parent);
    const root = createNode('root', { width: 800, height: 600 }, parent);
    const nodes = { root, child };
    const fragment = createFragment(nodes, []);

    expect(getFragmentSubviewBottomY(fragment, 'child')).toBe(140);
  });
});

describe('applyFragmentConstraintsWithContentHeight', () => {
  it('delegates to a single constraint pass when contentHeightAnchorViewId is absent', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { x: 10, y: 20, width: 100, height: 50 }, parent),
      title: createNode('title', { width: 200, height: 40 }, parent),
    };
    const fragment = createFragment(nodes, [
      { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
    ]);

    const resolvedHeight = applyFragmentConstraintsWithContentHeight(fragment, undefined, undefined);

    expect(nodes.title.translation).toEqual([122, 0]);
    expect(resolvedHeight).toBeUndefined();
  });

  it('uses logical anchor bounds for contentHeightAnchorViewId instead of forcing DOM measurement', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 400, height: 300 }, parent),
      anchor: createNode('anchor', { x: 0, y: 100, width: 100, height: 40 }, parent),
    };
    nodes.anchor.translation = [0, 100];
    nodes.anchor.localBoundingRect = vi.fn(() => ({ x: 0, y: 0, width: 100, height: 33.7 }));

    const fragment = createFragment(nodes, []);

    const resolvedHeight = applyFragmentConstraintsWithContentHeight(fragment, { cellWidth: 400 }, 'anchor');

    expect(resolvedHeight).toBe(140);
    expect(nodes.anchor.localBoundingRect).not.toHaveBeenCalled();
  });

  it('final pass uses resolved cellHeight so constraints see tightened cell.bottom', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 400, height: 300 }, parent),
      /** Content whose bottom sets measured cell height */
      anchor: createNode('anchor', { x: 0, y: 0, width: 200, height: 80 }, parent),
      /** Pinned to cell bottom; vertical position reflects cellHeight after each pass */
      footer: createNode('footer', { x: 0, y: 0, width: 400, height: 20 }, parent),
    };
    const fragment = createFragment(nodes, [
      {
        viewId: 'footer',
        property: ConstraintProperty.Y,
        fn: ConstraintFunctionName.Pin,
        args: ['cell', 'bottom', 'bottom', 0],
      },
    ]);

    const resolvedHeight = applyFragmentConstraintsWithContentHeight(fragment, { cellWidth: 400, cellHeight: 200 }, 'anchor');

    expect(resolvedHeight).toBe(80);
    expect(nodes.footer.translation[1]).toBe(60);
  });

  it('clears transient pass bounds cache after resolution and restores context cellHeight', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 400, height: 300 }, parent),
      anchor: createNode('anchor', { x: 0, y: 0, width: 200, height: 80 }, parent),
      footer: createNode('footer', { x: 0, y: 0, width: 400, height: 20 }, parent),
    };
    const fragment = createFragment(nodes, [
      {
        viewId: 'footer',
        property: ConstraintProperty.Y,
        fn: ConstraintFunctionName.Pin,
        args: ['cell', 'bottom', 'bottom', 0],
      },
    ]);

    const context: { cellWidth: number; cellHeight: number; boundsCacheByNodeId?: Record<string, unknown> } = {
      cellWidth: 400,
      cellHeight: 200,
    };
    const resolvedHeight = applyFragmentConstraintsWithContentHeight(fragment, context, 'anchor');

    expect(resolvedHeight).toBe(80);
    expect(context.cellHeight).toBe(200);
    expect(context.boundsCacheByNodeId).toBeUndefined();
  });

  it('mirrors AppConfig logical start/end pin and fillX geometry cleanly between LTR and RTL', () => {
    const appConfig = new AppConfig();
    appConfig.setConfig({
      translations: { en: {}, ar: {} },
      cell: {
        $supportsDataMap: true,
        views: {
          base: [
            { id: 'icon', width: 40, height: 40, translation: ['{{constraint.pin(start, cell.start, 20)}}', 30] },
            { id: 'title', width: '{{constraint.fillX(cell.start, cell.end, 80, 152)}}', height: 36, translation: [0, 32] },
            { id: 'chevron', width: 24, height: 24, translation: ['{{constraint.pin(end, cell.end, -16)}}', 38] },
            { id: 'toggle', width: 52, height: 32, translation: ['{{constraint.pin(start, cell.end, -64)}}', 34] },
            { id: 'anchor', width: 100, height: 20, translation: [100, 0] },
            { id: 'mixed', width: '{{constraint.fillX(cell.left, anchor.end, 5, 10)}}', height: 20 },
            { id: 'mediaMask', width: 600, height: 338, translation: [0, 0] },
            { id: 'time', width: 72, height: 36, translation: ['{{constraint.pin(end, mediaMask.end, -8)}}', 294] },
          ],
          normal: {},
        },
      },
    });

    const measureLocale = (locale: string) => {
      appConfig.setLocale(locale);
      const resolved = appConfig.get<{ _dataMap: { constraints: IViewFragment['dataMap']['constraints'] } }>('cell')!;
      const parent = createParent('cell');
      const nodes = {
        icon: createNode('icon', { width: 40, height: 40 }, parent),
        title: createNode('title', { width: 0, height: 36 }, parent),
        chevron: createNode('chevron', { width: 24, height: 24 }, parent),
        toggle: createNode('toggle', { width: 52, height: 32 }, parent),
        anchor: createNode('anchor', { x: 100, y: 0, width: 100, height: 20 }, parent),
        mixed: createNode('mixed', { width: 0, height: 20 }, parent),
        mediaMask: createNode('mediaMask', { x: 0, y: 0, width: 600, height: 338 }, parent),
        time: createNode('time', { width: 72, height: 36 }, parent),
      };
      const fragment = createFragment(nodes, resolved._dataMap.constraints ?? []);
      applyFragmentConstraints(fragment, { cellWidth: 800, cellHeight: 400 });
      return nodes;
    };

    const ltr = measureLocale('en');
    expect(ltr.icon.translation[0]).toBe(20);
    expect(ltr.title.translation[0]).toBe(80);
    expect(ltr.title.width).toBe(568);
    expect(ltr.chevron.translation[0]).toBe(760);
    expect(ltr.toggle.translation[0]).toBe(736);
    expect(ltr.time.translation[0]).toBe(520);
    expect(ltr.mixed.translation[0]).toBe(5);
    expect(ltr.mixed.width).toBe(185);

    const rtl = measureLocale('ar');
    expect(rtl.icon.translation[0]).toBe(740);
    expect(rtl.title.translation[0]).toBe(152);
    expect(rtl.title.width).toBe(568);
    expect(rtl.chevron.translation[0]).toBe(16);
    expect(rtl.toggle.translation[0]).toBe(12);
    expect(rtl.time.translation[0]).toBe(8);
    expect(rtl.mixed.translation[0]).toBe(5);
    expect(rtl.mixed.width).toBe(85);
  });
});
