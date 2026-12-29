/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/FragmentComputed', async importOriginal => {
  const actual = await importOriginal<typeof import('../../lib/FragmentComputed')>();
  return {
    ...actual,
    applyFragmentComputed: vi.fn((...args: Parameters<typeof actual.applyFragmentComputed>) =>
      actual.applyFragmentComputed(...args),
    ),
  };
});

import { ViewStatus } from '../../hosanna-api';
import { ViewPhase } from '../../lib/renderer-api';
import { ComputedFunctionName, ConstraintFunctionName, ConstraintProperty } from '../lib/AppConfig';
import { applyFragmentComputed } from '../../lib/FragmentComputed';
import { prepareUITestEnv } from '../../lib/test-utils';
import { FragmentViewView } from './FragmentView';

beforeEach(() => {
  prepareUITestEnv({
    __hs_container: {
      viewFragmentProvider: {
        getViewFragmentByStyleKey: vi.fn(),
        releaseFragment: vi.fn(),
        applyViewStatus: vi.fn(),
      },
    },
  });
  vi.mocked(applyFragmentComputed).mockClear();
});

function createParent(id: string) {
  return {
    id,
    isSameNode(other: unknown) {
      return other === this;
    },
  };
}

/** FragmentView resolves fragment JSON via injected AppConfig (content-height anchor, styles). */
function mockFragmentViewAppConfig(view: FragmentViewView): void {
  (view as any).appConfig = {
    get: vi.fn().mockReturnValue(undefined),
    getStyleLayoutRevision: vi.fn(() => 0),
  };
}

function createNode(id: string, bounds: { x?: number; y?: number; width?: number; height?: number }, parent: unknown) {
  const node: any = {
    id,
    translation: [bounds.x ?? 0, bounds.y ?? 0],
    width: bounds.width ?? 0,
    height: bounds.height ?? 0,
    visible: true,
    getParent: vi.fn(() => parent),
    localBoundingRect: vi.fn(() => ({ x: 0, y: 0, width: node.width, height: node.height })),
    boundingRect: vi.fn(() => ({ x: node.translation[0], y: node.translation[1], width: node.width, height: node.height })),
    update: vi.fn((fields: { translation?: [number, number]; width?: number; height?: number }) => {
      if (fields.translation) node.translation = fields.translation;
      if (fields.width !== undefined) node.width = fields.width;
      if (fields.height !== undefined) node.height = fields.height;
    }),
  };
  return node;
}

describe('FragmentViewView applyViewStatus computed dedupe', () => {
  it('calls applyFragmentComputed once when itemContent is set and fragment has constraints', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      badge: createNode('badge', { x: 10, width: 40, height: 20 }, parent),
      label: createNode('label', { width: 50, height: 20 }, parent),
    };
    const fragment = {
      id: 'fragment-dedupe',
      styleKey: 'fragment.style',
      view: nodes.root,
      viewStatus: ViewStatus.Normal,
      callbacks: {},
      $supportsDataMap: true,
      dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'label', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['badge', 'left', 'right', 4] },
        ],
      },
      viewsById: nodes,
      dataMapViewsById: nodes,
    };
    const viewFragmentProvider = {
      applyViewStatus: vi.fn((target: { viewStatus: ViewStatus }, status: ViewStatus) => {
        target.viewStatus = status;
      }),
    };

    const view = new FragmentViewView();
    mockFragmentViewAppConfig(view);
    (view as any).viewFragment = fragment;
    (view as any).viewFragmentProvider = viewFragmentProvider;
    // Avoid `view.itemContent = …` — @state setter runs setField → updateData → extra computed pass before applyViewStatus.
    (view as any).state.itemContent = { id: 'row-1' };

    view.applyViewStatus(ViewStatus.Focused);

    expect(applyFragmentComputed).toHaveBeenCalledTimes(1);
    expect(nodes.label.translation[0]).toBe(54);
  });
});

describe('FragmentViewView lifecycle', () => {
  it('returns its fragment to ViewFragmentProvider without releasing the fragment renderer to nodePool', () => {
    (globalThis as any).hs_native_roku = vi.fn();
    const fragmentRenderer = {
      id: 'fragment-renderer',
      getParent: vi.fn(),
      unmount: vi.fn(),
      mount: vi.fn(),
    };
    const fragment = {
      id: 'fragment-1',
      styleKey: 'fragment.style',
      view: fragmentRenderer,
      viewStatus: ViewStatus.Normal,
      callbacks: {},
    };
    const viewFragmentProvider = {
      markFragmentForRemoval: vi.fn(),
      releaseFragment: vi.fn(),
    };
    const nodePool = {
      release: vi.fn(),
    };
    const parent = {
      removeSubView: vi.fn((child: FragmentViewView) => {
        child.parent = undefined;
      }),
    };

    const view = new FragmentViewView();
    mockFragmentViewAppConfig(view);
    (view as any).viewFragmentProvider = viewFragmentProvider;
    (view as any).nodePool = nodePool;
    (view as any).viewFragment = fragment;
    view.parent = parent as any;
    view.renderer = fragmentRenderer as any;

    view.onUnmount();

    expect(viewFragmentProvider.markFragmentForRemoval).toHaveBeenCalledWith(fragment);
    expect(viewFragmentProvider.releaseFragment).toHaveBeenCalledWith(fragment);
    expect(parent.removeSubView).toHaveBeenCalledWith(view);
    expect(nodePool.release).not.toHaveBeenCalled();
    expect(view.renderer).toBeUndefined();
    expect(view.viewPhase).toBe(ViewPhase.Unmounted);
  });

  it('applies explicit fragment constraints without requiring data-map support', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      badge: createNode('badge', { x: 20, width: 50, height: 20 }, parent),
      label: createNode('label', { width: 100, height: 20 }, parent),
    };
    const fragment = {
      id: 'fragment-1',
      styleKey: 'fragment.style',
      view: nodes.root,
      viewStatus: ViewStatus.Normal,
      callbacks: {},
      $supportsDataMap: false,
      dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'label', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['badge', 'left', 'right', 8] },
        ],
      },
      viewsById: nodes,
      dataMapViewsById: nodes,
    };

    const view = new FragmentViewView();
    mockFragmentViewAppConfig(view);
    (view as any).viewFragment = fragment;

    view.updateData({ id: 'content-1' });

    expect(nodes.label.translation).toEqual([78, 0]);
  });

  it('recomputes computed view-map fields when fragment dimensions change', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      descriptionLabel: createNode('descriptionLabel', { width: 100, height: 20 }, parent),
    };
    const fragment = {
      id: 'fragment-1',
      styleKey: 'fragment.style',
      view: nodes.root,
      viewStatus: ViewStatus.Normal,
      callbacks: {},
      $supportsDataMap: true,
      dataMap: {
        view: {
          descriptionLabel: { visible: 'computed.descriptionVisible' },
        },
        data: {},
        fn: {},
        computed: [
          { name: 'isShort', fn: ComputedFunctionName.Compare, args: ['cell.height', 'lt', 300] },
          { name: 'descriptionVisible', fn: ComputedFunctionName.Select, args: ['computed.isShort', false, true] },
        ],
      },
      viewsById: nodes,
      dataMapViewsById: nodes,
    };

    const view = new FragmentViewView();
    mockFragmentViewAppConfig(view);
    (view as any).viewFragment = fragment;
    view.applyInitialState({ width: 200, height: 320 });

    view.setField('height' as any, 280);
    expect(nodes.descriptionLabel.update).toHaveBeenLastCalledWith({ visible: false }, true);

    view.setField('height' as any, 320);
    expect(nodes.descriptionLabel.update).toHaveBeenLastCalledWith({ visible: true }, true);
  });

  it('recomputes focus-driven view-map fields before applying a view status', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { width: 100, height: 100 }, parent),
    };
    const fragment = {
      id: 'fragment-1',
      styleKey: 'fragment.style',
      view: nodes.root,
      viewStatus: ViewStatus.Normal,
      callbacks: {},
      $supportsDataMap: true,
      dataMap: {
        view: {
          poster: { visible: 'computed.posterVisible' },
        },
        data: {},
        fn: {},
        computed: [
          { name: 'posterVisible', fn: ComputedFunctionName.Select, args: ['focus', true, false] },
        ],
      },
      viewsById: nodes,
      dataMapViewsById: nodes,
    };
    const viewFragmentProvider = {
      applyViewStatus: vi.fn((target: { viewStatus: ViewStatus }, status: ViewStatus) => {
        target.viewStatus = status;
      }),
    };

    const view = new FragmentViewView();
    mockFragmentViewAppConfig(view);
    (view as any).viewFragment = fragment;
    (view as any).viewFragmentProvider = viewFragmentProvider;
    view.applyInitialState({ width: 200, height: 260, itemContent: { id: 'content-1' } });

    view.applyViewStatus(ViewStatus.Focused, true);
    expect(nodes.poster.update).toHaveBeenLastCalledWith({ visible: true }, true);

    view.applyViewStatus(ViewStatus.Normal);
    expect(nodes.poster.update).toHaveBeenLastCalledWith({ visible: false }, true);
  });

  it('restores the correct cached position when a computed constraint changes with focus', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      badge: createNode('badge', { x: 10, width: 40, height: 20 }, parent),
      label: createNode('label', { width: 50, height: 20 }, parent),
    };
    const view = new FragmentViewView();
    const fragment = {
      view: nodes.root,
      viewStatus: ViewStatus.Normal,
      dataMap: {
        view: {}, data: {}, fn: {},
        computed: [{ name: 'gap', fn: ComputedFunctionName.Select, args: ['focus', 12, 4] }],
        constraints: [
          { viewId: 'label', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['badge', 'left', 'right', 'computed.gap'] },
        ],
      },
      viewsById: nodes,
      dataMapViewsById: nodes,
    };
    (view as any).currentStyle = 'test.focusConstraint';
    (view as any).viewFragment = fragment;
    (view as any).appConfig = {
      get: () => ({ cacheFragmentConstraintLayout: true }),
      getStyleLayoutRevision: () => 1,
    };
    (view as any).viewFragmentProvider = {
      applyViewStatus: (target: typeof fragment, status: ViewStatus) => { target.viewStatus = status; },
    };

    view.applyViewStatus(ViewStatus.Focused);
    expect(nodes.label.translation[0]).toBe(62);
    view.applyViewStatus(ViewStatus.Normal);
    expect(nodes.label.translation[0]).toBe(54);
    view.applyViewStatus(ViewStatus.Focused);
    expect(nodes.label.translation[0]).toBe(62);
  });

  it('reuses one constraintSession across passes and clears cached node bounds after resolution', () => {
    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 500, height: 300 }, parent),
      poster: createNode('poster', { x: 10, y: 20, width: 100, height: 80 }, parent),
      title: createNode('title', { width: 150, height: 30 }, parent),
    };
    const fragment = {
      id: 'fragment-session',
      styleKey: 'fragment.style',
      view: nodes.root,
      viewStatus: ViewStatus.Normal,
      callbacks: {},
      $supportsDataMap: true,
      dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          {
            viewId: 'title',
            property: ConstraintProperty.X,
            fn: ConstraintFunctionName.Pin,
            args: ['poster', 'left', 'right', 12],
          },
        ],
      },
      viewsById: nodes,
      dataMapViewsById: nodes,
    };

    const view = new FragmentViewView();
    mockFragmentViewAppConfig(view);
    (view as any).viewFragment = fragment;
    (view as any).viewFragmentProvider = { applyViewStatus: vi.fn() };
    view.applyInitialState({ width: 500, height: 300, itemContent: { id: 'item-1' } });

    const firstSession = (view as any).constraintSession;
    expect(firstSession).toBeDefined();
    expect(Object.keys(firstSession.boundsCacheByNodeId)).toHaveLength(0);

    view.setField('width' as any, 600);
    expect((view as any).constraintSession).toBe(firstSession);
    expect(Object.keys(firstSession.boundsCacheByNodeId)).toHaveLength(0);
  });
});
