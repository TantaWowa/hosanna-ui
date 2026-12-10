import { describe, expect, it } from 'vitest';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { RepeaterView } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { ScrollViewView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { SafeAreaView } from '@hs-src/hosanna-ui/views/groups/SafeArea';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { findCollectionViewAtCoordinates, findCollectionViewForPointer, findCollectionViewFromHit, findScrollController } from './scroll-utils';
import { RepeaterScrollController } from './RepeaterScrollController';
import { ScrollViewScrollController } from './ScrollViewScrollController';

function createView(bounds: { x: number; y: number; width: number; height: number }): IHosannaView<ViewState> {
  return {
    visible: true,
    children: [],
    subViews: [],
    getBoundsInApp: () => bounds,
  } as unknown as IHosannaView<ViewState>;
}

function createCollectionView(bounds: { x: number; y: number; width: number; height: number }): CollectionViewView {
  const cv = Object.create(CollectionViewView.prototype) as CollectionViewView;
  Object.defineProperties(cv, {
    visible: { value: true, configurable: true },
    children: { value: [], writable: true, configurable: true },
    subViews: { value: [], writable: true, configurable: true },
    getBoundsInApp: { value: () => bounds, configurable: true },
  });
  return cv;
}

function createRepeaterView(): RepeaterView {
  const repeater = Object.create(RepeaterView.prototype) as RepeaterView;
  Object.defineProperties(repeater, {
    visible: { value: true, configurable: true },
    children: { value: [], writable: true, configurable: true },
    subViews: { value: [], writable: true, configurable: true },
    updateLayout: { value: () => undefined, configurable: true },
  });
  return repeater;
}

function createScrollView(): ScrollViewView {
  const scrollView = Object.create(ScrollViewView.prototype) as ScrollViewView;
  Object.defineProperties(scrollView, {
    visible: { value: true, configurable: true },
    children: { value: [], writable: true, configurable: true },
    subViews: { value: [], writable: true, configurable: true },
    currentScrollPosition: { value: [0, 0], writable: true, configurable: true },
    getPointInLocalCoordinates: { value: (point: { x: number; y: number }) => point, configurable: true },
    setExternalScrollOffset: { value: () => undefined, configurable: true },
  });
  return scrollView;
}

describe('scroll-utils', () => {
  it('finds a collection view by point even when hit testing resolves to an inner SG node', () => {
    const root = createView({ x: 0, y: 0, width: 1920, height: 1080 });
    const collectionView = createCollectionView({ x: 100, y: 400, width: 1200, height: 500 });
    root.children = [collectionView];

    expect(findCollectionViewAtCoordinates(250, 500, root)).toBe(collectionView);
  });

  it('finds a collection view by point using row extents when view bounds are zero', () => {
    const root = createView({ x: 0, y: 0, width: 1920, height: 1080 });
    const collectionView = createCollectionView({ x: 0, y: 37, width: 0, height: 0 });
    (collectionView as unknown as {
      rows: Array<{ xOffset: number; viewportWidth: number; renderedListPosition: number; getHeight: () => number }>;
      viewportHeight: number;
    }).rows = [
      { xOffset: 0, viewportWidth: 1920, renderedListPosition: 0, getHeight: () => 762 },
      { xOffset: 255, viewportWidth: 1710, renderedListPosition: 783, getHeight: () => 317 },
    ];
    root.children = [collectionView];

    expect(findCollectionViewAtCoordinates(500, 860, root)).toBe(collectionView);
  });

  it('prefers the topmost collection view in sibling order', () => {
    const root = createView({ x: 0, y: 0, width: 1920, height: 1080 });
    const behind = createCollectionView({ x: 100, y: 400, width: 1200, height: 500 });
    const inFront = createCollectionView({ x: 100, y: 400, width: 1200, height: 500 });
    root.children = [behind, inFront];

    expect(findCollectionViewAtCoordinates(250, 500, root)).toBe(inFront);
  });

  it('finds a collection view through an SG node bound view', () => {
    const collectionView = createCollectionView({ x: 100, y: 400, width: 1200, height: 500 });
    const cellView = createView({ x: 120, y: 420, width: 300, height: 200 });
    cellView.parent = collectionView;
    const sgHit = { boundView: cellView };

    expect(findCollectionViewFromHit(sgHit)).toBe(collectionView);
  });

  it('finds a collection view through a dynamic cell fragment owner', () => {
    const collectionView = createCollectionView({ x: 100, y: 400, width: 1200, height: 500 });
    const fragmentView = {
      ...createView({ x: 120, y: 420, width: 300, height: 200 }),
      fragmentOwner: {
        row: {
          parent: collectionView,
        },
      },
    };
    const sgHit = { boundView: fragmentView };

    expect(findCollectionViewFromHit(sgHit)).toBe(collectionView);
  });

  it('walks SG parents to find a bound dynamic cell fragment owner', () => {
    const collectionView = createCollectionView({ x: 100, y: 400, width: 1200, height: 500 });
    const fragmentView = {
      ...createView({ x: 120, y: 420, width: 300, height: 200 }),
      fragmentOwner: {
        row: {
          parent: collectionView,
        },
      },
    };
    const sgParent = { boundView: fragmentView, getParent: () => undefined };
    const sgChild = { getParent: () => sgParent };

    expect(findCollectionViewFromHit(sgChild)).toBe(collectionView);
  });

  it('finds a scroll controller exposed by a custom view', () => {
    const controller = {
      isActive: false,
      beginScroll: () => true,
      updateScroll: () => true,
      endScroll: () => undefined,
      cancelScroll: () => undefined,
      beginPointerDrag: () => undefined,
      updatePointerDrag: () => undefined,
      endPointerDrag: () => undefined,
      cancelPointerDrag: () => undefined,
      tick: () => undefined,
    };
    const customView = {
      ...createView({ x: 0, y: 0, width: 300, height: 600 }),
      getScrollController: () => controller,
    };

    expect(findScrollController(customView)).toBe(controller);
  });

  it('adapts a custom pointer-drag controller to the shared scroll lifecycle', () => {
    const calls: Array<[string, unknown]> = [];
    let isActive = false;
    const pointerDragController = {
      get isActive() {
        return isActive;
      },
      beginPointerDrag: (point: unknown) => {
        calls.push(['beginPointerDrag', point]);
        isActive = true;
      },
      updatePointerDrag: (delta: unknown) => {
        calls.push(['updatePointerDrag', delta]);
      },
      endPointerDrag: (point: unknown) => {
        calls.push(['endPointerDrag', point]);
        isActive = false;
      },
      cancelPointerDrag: () => {
        calls.push(['cancelPointerDrag', undefined]);
        isActive = false;
      },
      handleWheel: (input: unknown) => {
        calls.push(['handleWheel', input]);
        return true;
      },
      tick: (delta: number) => {
        calls.push(['tick', delta]);
      },
    };
    const customView = {
      ...createView({ x: 0, y: 0, width: 300, height: 600 }),
      getScrollController: () => pointerDragController,
    };

    const controller = findScrollController(customView);

    expect(controller).not.toBe(pointerDragController);
    expect(controller?.beginScroll({
      x: 10,
      y: 20,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
      timestamp: 1,
    })).toBe(true);
    expect(controller?.updateScroll({
      x: 10,
      y: 80,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
      deltaX: 0,
      deltaY: 60,
      totalDeltaX: 0,
      totalDeltaY: 60,
      timestamp: 16,
    })).toBe(true);
    controller?.endScroll({
      x: 10,
      y: 80,
      phase: 'end',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
      timestamp: 32,
    });
    expect(controller?.beginScroll({
      x: 10,
      y: 80,
      phase: 'start',
      source: 'wheel',
      scrollType: 'step',
      direction: 'vertical',
      deltaX: 0,
      deltaY: 90,
    })).toBe(true);
    controller?.tick(16);
    controller?.cancelScroll();

    expect(calls).toEqual([
      ['beginPointerDrag', expect.objectContaining({ x: 10, y: 20, phase: 'start' })],
      ['updatePointerDrag', { deltaX: 0, deltaY: 60, totalDeltaX: 0, totalDeltaY: 60, timestamp: 16 }],
      ['endPointerDrag', expect.objectContaining({ x: 10, y: 80, phase: 'end' })],
      ['handleWheel', { deltaX: 0, deltaY: 90 }],
      ['tick', 16],
      ['cancelPointerDrag', undefined],
    ]);
  });

  it('ignores malformed custom scroll controllers and keeps walking ancestors', () => {
    const scrollView = createScrollView();
    const customView = {
      ...createView({ x: 0, y: 0, width: 300, height: 600 }),
      parent: scrollView,
      getScrollController: () => ({
        beginPointerDrag: () => undefined,
      }),
    };

    expect(findScrollController(customView)).toBeInstanceOf(ScrollViewScrollController);
  });

  it('does not select an underlying collection when top hit view is not in that collection', () => {
    const root = createView({ x: 0, y: 0, width: 1920, height: 1080 });
    const collectionView = createCollectionView({ x: 0, y: 0, width: 1920, height: 1080 });
    const tabBarButton = createView({ x: 0, y: 900, width: 1920, height: 180 });
    root.children = [collectionView, tabBarButton];

    expect(findCollectionViewForPointer(100, 950, root, tabBarButton)).toBeUndefined();
  });

  it('falls back to coordinate collection lookup when hit testing finds no view', () => {
    const root = createView({ x: 0, y: 0, width: 1920, height: 1080 });
    const collectionView = createCollectionView({ x: 0, y: 0, width: 1920, height: 1080 });
    root.children = [collectionView];

    expect(findCollectionViewForPointer(100, 100, root, undefined)).toBe(collectionView);
  });

  it('scrolls the collection through empty space in an overlaid safe-area container', () => {
    const root = createView({ x: 0, y: 0, width: 430, height: 932 });
    const collectionView = createCollectionView({ x: 0, y: 0, width: 430, height: 932 });
    const safeArea = Object.assign(Object.create(SafeAreaView.prototype), {
      parent: root,
    });
    root.children = [collectionView];

    expect(findCollectionViewForPointer(320, 110, root, safeArea)).toBe(collectionView);

    const floatingButton = createView({ x: 0, y: 60, width: 200, height: 50 });
    floatingButton.parent = safeArea;
    expect(findCollectionViewForPointer(100, 80, root, floatingButton)).toBeUndefined();
  });

  it('returns a RepeaterScrollController for a virtualized Repeater inside a ScrollView', () => {
    const scrollView = createScrollView();
    const repeater = createRepeaterView();
    const cell = createView({ x: 0, y: 0, width: 100, height: 100 });
    cell.parent = repeater;
    (repeater as unknown as IHosannaView<ViewState>).parent = scrollView;

    const controller = findScrollController(cell);
    expect(controller).toBeInstanceOf(RepeaterScrollController);
  });

  it('prefers the nearer Repeater controller over the enclosing ScrollView controller', () => {
    const scrollView = createScrollView();
    const repeater = createRepeaterView();
    const cell = createView({ x: 0, y: 0, width: 100, height: 100 });
    cell.parent = repeater;
    (repeater as unknown as IHosannaView<ViewState>).parent = scrollView;

    const controller = findScrollController(cell);
    expect(controller).not.toBeInstanceOf(ScrollViewScrollController);
  });

  it('does not return a Repeater controller when the Repeater has no enclosing ScrollView', () => {
    const root = createView({ x: 0, y: 0, width: 1920, height: 1080 });
    const repeater = createRepeaterView();
    const cell = createView({ x: 0, y: 0, width: 100, height: 100 });
    cell.parent = repeater;
    (repeater as unknown as IHosannaView<ViewState>).parent = root;

    expect(findScrollController(cell)).toBeUndefined();
  });
});
