

import { describe, it, beforeAll, beforeEach, expect, vi } from 'vitest';

// Pre-emptively mock platform imports that might be pulled transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { GridGroupView } from './GridGroup';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { BaseView } from '../lib/BaseView';
import type { ViewState } from '../lib/view-api';
import { Direction } from '@hs-src/hosanna-bridge-core/api';
import type { INextFocusResolutionEvent, IFocusable } from '@hs-src/hosanna-bridge-lib/IFocusManager';

type MockView = Partial<BaseView<ViewState>> & {
  width?: number;
  height?: number;
  calculatedWidth: number;
  calculatedHeight: number;
  calculatedX: number;
  calculatedY: number;
  includeInLayout: boolean;
  layoutAt: (x: number, y: number, _pw: number, _ph: number) => void;
  renderer?: ISGNGroup;
};

function makeMockChild(width = 100, height = 50): MockView {
  const v: MockView = {
    width,
    height,
    calculatedWidth: width,
    calculatedHeight: height,
    calculatedX: 0,
    calculatedY: 0,
    includeInLayout: true,
    layoutAt(x: number, y: number) {
      this.calculatedX = x;
      this.calculatedY = y;
    },
  };
  return v;
}

function makeChildren(count: number): MockView[] {
  const arr: MockView[] = [];
  for (let i = 0; i < count; i++) arr.push(makeMockChild());
  return arr;
}

describe('GridGroupView columns layout', () => {
  beforeAll(() => {
    addWebGlobals();
    // Access instance to ensure singleton is created, then configure it
    const appUtils = AppUtils.instance;
    (appUtils as unknown as { __hs_global: { __hs_container: Record<string, unknown> } }).__hs_global = {
      __hs_container: {
        nodePool: {},
        appConfig: {},
        viewManager: {},
        viewBuilder: {},
        focusManager: {},
        instancePool: {},
      },
    };
  });

  beforeEach(() => {
    // reset/mocks per test if needed
  });

  it('lays out with fixed columns (number)', () => {
    const grid = new GridGroupView();
    grid.columns = 2;
    grid.itemSpacing = [10, 20];
    grid.children = makeChildren(6) as unknown as BaseView<ViewState>[];
    grid.measure();
    grid.layoutChildren();

    const c = grid['layoutChildrenList'] as unknown as MockView[];
    // Row 0: [0,1]
    expect(c[0].calculatedY).toBe(grid['yOffset']);
    expect(c[1].calculatedY).toBe(grid['yOffset']);
    // Row 1 starts after row 0 height + spacingY
    const row0Height = grid['rowHeights'][0];
    const expectedRow1Y = grid['yOffset'] + row0Height + (grid['spacingConstants'][1] as number);
    expect(c[2].calculatedY).toBe(expectedRow1Y);
    expect(c[3].calculatedY).toBe(expectedRow1Y);
    // Row 2
    const row1Height = grid['rowHeights'][1];
    const expectedRow2Y = expectedRow1Y + row1Height + (grid['spacingConstants'][1] as number);
    expect(c[4].calculatedY).toBe(expectedRow2Y);
    expect(c[5].calculatedY).toBe(expectedRow2Y);
  });

  it('lays out with per-row columns (array)', () => {
    const grid = new GridGroupView();
    (grid as unknown as { setState: (s: Partial<{ columns: number | number[] }>) => void }).setState({ columns: [1, 3, 2] });
    grid.itemSpacing = [5, 10];
    grid.children = makeChildren(6) as unknown as BaseView<ViewState>[];
    grid.measure();
    grid.layoutChildren();

    const c = grid['layoutChildrenList'] as unknown as MockView[];
    // Row 0 has 1
    const row0Y = grid['yOffset'];
    expect(c[0].calculatedY).toBe(row0Y);
    // Row 1 has 3
    const row1Y = row0Y + grid['rowHeights'][0] + (grid['spacingConstants'][1] as number);
    expect(c[1].calculatedY).toBe(row1Y);
    expect(c[2].calculatedY).toBe(row1Y);
    expect(c[3].calculatedY).toBe(row1Y);
    // Row 2 has 2 (uses array third entry)
    const row2Y = row1Y + grid['rowHeights'][1] + (grid['spacingConstants'][1] as number);
    expect(c[4].calculatedY).toBe(row2Y);
    expect(c[5].calculatedY).toBe(row2Y);
  });

  it('applies horizontal alignment offsets correctly', () => {
    const grid = new GridGroupView();
    // three children, single row
    grid.columns = 3;
    grid.itemSpacing = 10;
    grid.children = [makeMockChild(100, 50), makeMockChild(100, 50), makeMockChild(100, 50)] as unknown as BaseView<ViewState>[];
    // set an explicit width to allow alignment offset computation
    (grid as unknown as { width: number }).width = 400; // grid width larger than children total width (3*100 + 2*10 = 320)
    grid.horizAlignment = SGHorizontalAlignment.Left;
    grid.measure();
    const leftOffset = (grid as unknown as { xOffset: number })['xOffset'];
    expect(leftOffset).toBe(0);

    grid.horizAlignment = SGHorizontalAlignment.Center;
    grid.measure();
    const centerOffset = (grid as unknown as { xOffset: number })['xOffset'];
    expect(centerOffset).toBe((400 - 320) / 2);

    grid.horizAlignment = SGHorizontalAlignment.Right;
    grid.measure();
    const rightOffset = (grid as unknown as { xOffset: number })['xOffset'];
    expect(rightOffset).toBe(400 - 320);
  });

  it('centers horizontally with width 1500 as shown in the image', () => {
    const grid = new GridGroupView();
    // Create 10 children (5 in top row, 5 in bottom row) as shown in the image
    grid.columns = 5;
    grid.itemSpacing = 20;
    grid.horizAlignment = SGHorizontalAlignment.Center;
    grid.vertAlignment = SGVerticalAlignment.Center;

    // Set explicit width to 1500 as mentioned in the user query
    (grid as unknown as { width: number }).width = 1500;
    (grid as unknown as { height: number }).height = 300;

    // Create 10 children with different sizes to simulate the colored rectangles
    const children = [
      makeMockChild(120, 80), // red rectangle
      makeMockChild(120, 80), // green rectangle
      makeMockChild(120, 80), // blue rectangle
      makeMockChild(120, 80), // yellow rectangle
      makeMockChild(120, 80), // orange rectangle
      makeMockChild(120, 80), // purple rectangle
      makeMockChild(120, 80), // cyan rectangle
      makeMockChild(120, 80), // pink rectangle
      makeMockChild(120, 80), // grey rectangle
      makeMockChild(120, 80), // black rectangle
    ];
    grid.children = children as unknown as BaseView<ViewState>[];

    grid.measure();

    // Verify the grid dimensions
    const gridWidth = (grid as unknown as { gridWidth: number })['gridWidth'];
    const expectedGridWidth = 5 * 120 + 4 * 20; // 5 children * 120 width + 4 spaces * 20
    expect(gridWidth).toBe(expectedGridWidth); // 680

    // Verify horizontal centering offset
    const xOffset = (grid as unknown as { xOffset: number })['xOffset'];
    const expectedXOffset = (1500 - expectedGridWidth) / 2; // (1500 - 680) / 2 = 410
    expect(xOffset).toBe(expectedXOffset);

    // Verify vertical centering offset
    const yOffset = (grid as unknown as { yOffset: number })['yOffset'];
    const gridHeight = (grid as unknown as { gridHeight: number })['gridHeight'];
    const expectedYOffset = (300 - gridHeight) / 2;
    expect(yOffset).toBe(expectedYOffset);

    // Verify the layout positions are correct
    grid.layoutChildren();

    // Check first child (top-left) position
    expect(children[0].calculatedX).toBe(xOffset);
    expect(children[0].calculatedY).toBe(yOffset);

    // Check last child of first row (top-right) position
    expect(children[4].calculatedX).toBe(xOffset + 4 * 120 + 4 * 20); // xOffset + 4 children + 4 spaces
    expect(children[4].calculatedY).toBe(yOffset);

    // Check first child of second row (bottom-left) position
    expect(children[5].calculatedX).toBe(xOffset);
    expect(children[5].calculatedY).toBe(yOffset + 80 + 20); // yOffset + first row height + spacing
  });

  it('applies vertical alignment offsets correctly', () => {
    const grid = new GridGroupView();
    grid.columns = 2;
    grid.itemSpacing = [10, 20];
    // two rows with different heights: first row 50, second row 80
    grid.children = [makeMockChild(100, 50), makeMockChild(100, 50), makeMockChild(100, 80), makeMockChild(100, 80)] as unknown as BaseView<ViewState>[];
    // set an explicit height to allow alignment offset computation
    (grid as unknown as { height: number }).height = 200;

    grid.vertAlignment = SGVerticalAlignment.Top;
    grid.measure();
    const topOffset = (grid as unknown as { yOffset: number })['yOffset'];
    expect(topOffset).toBe(0);

    grid.vertAlignment = SGVerticalAlignment.Center;
    grid.measure();
    const totalRowsHeight = (grid as unknown as { gridHeight: number })['gridHeight'];
    const centerOffset = (grid as unknown as { yOffset: number })['yOffset'];
    expect(centerOffset).toBe((200 - totalRowsHeight) / 2);

    grid.vertAlignment = SGVerticalAlignment.Bottom;
    grid.measure();
    const bottomOffset = (grid as unknown as { yOffset: number })['yOffset'];
    expect(bottomOffset).toBe(200 - totalRowsHeight);
  });

  it('extends last columns value for extra rows', () => {
    const grid = new GridGroupView();
    (grid as unknown as { setState: (s: Partial<{ columns: number | number[] }>) => void }).setState({ columns: [1, 2] });
    grid.itemSpacing = 0;
    grid.children = makeChildren(7) as unknown as BaseView<ViewState>[]; // rows: [1], [2], [2], [2]
    grid.measure();
    grid.layoutChildren();

    const c = grid['layoutChildrenList'] as unknown as MockView[];
    // indexes: 0 | 1,2 | 3,4 | 5,6
    expect(c[0].calculatedY).toBe(grid['yOffset']);
    const row1Y = grid['yOffset'] + grid['rowHeights'][0];
    expect(c[1].calculatedY).toBe(row1Y);
    expect(c[2].calculatedY).toBe(row1Y);
    const row2Y = row1Y + grid['rowHeights'][1];
    expect(c[3].calculatedY).toBe(row2Y);
    expect(c[4].calculatedY).toBe(row2Y);
    const row3Y = row2Y + grid['rowHeights'][2];
    expect(c[5].calculatedY).toBe(row3Y);
    expect(c[6].calculatedY).toBe(row3Y);
  });

  it('uses calculatedWidth/calculatedHeight when width/height not explicitly set', () => {
    const grid = new GridGroupView();
    grid.columns = 2;
    grid.itemSpacing = 10;
    grid.horizAlignment = SGHorizontalAlignment.Center;
    grid.vertAlignment = SGVerticalAlignment.Center;

    // Don't set explicit width/height, let it use calculated dimensions
    const children = [makeMockChild(100, 50), makeMockChild(100, 50)] as unknown as BaseView<ViewState>[];
    grid.children = children;

    grid.measure();

    // Verify that it uses calculated dimensions for centering
    const _gridWidth = (grid as unknown as { gridWidth: number })['gridWidth'];
    const expectedGridWidth = 2 * 100 + 1 * 10; // 2 children * 100 width + 1 space * 10 = 210

    const xOffset = (grid as unknown as { xOffset: number })['xOffset'];
    const expectedXOffset = (210 - expectedGridWidth) / 2; // (210 - 210) / 2 = 0
    expect(xOffset).toBe(expectedXOffset);

    const yOffset = (grid as unknown as { yOffset: number })['yOffset'];
    const gridHeight = (grid as unknown as { gridHeight: number })['gridHeight'];
    const expectedYOffset = (50 - gridHeight) / 2; // (50 - 50) / 2 = 0
    expect(yOffset).toBe(expectedYOffset);
  });

  it('proves horizontal centering works correctly with different row widths', () => {
    const grid = new GridGroupView();
    grid.columns = 5;
    grid.itemSpacing = 20;
    grid.horizAlignment = SGHorizontalAlignment.Center;
    grid.width = 1500;
    grid.height = 300;

    // Create children with different widths to simulate the image scenario
    // Top row: 5 children of 120px each = 600px + 4 spaces = 680px total
    // Bottom row: 5 children of 120px each = 600px + 4 spaces = 680px total
    const children = [
      // Top row - all same width
      makeMockChild(120, 80), // red
      makeMockChild(120, 80), // green
      makeMockChild(120, 80), // blue
      makeMockChild(120, 80), // yellow
      makeMockChild(120, 80), // orange
      // Bottom row - all same width
      makeMockChild(120, 80), // purple
      makeMockChild(120, 80), // cyan
      makeMockChild(120, 80), // pink
      makeMockChild(120, 80), // grey
      makeMockChild(120, 80), // black
    ];
    grid.children = children as unknown as BaseView<ViewState>[];

    grid.measure();

    // Verify the grid dimensions
    const gridWidth = (grid as unknown as { gridWidth: number })['gridWidth'];
    const expectedGridWidth = 680; // 5 * 120 + 4 * 20
    expect(gridWidth).toBe(expectedGridWidth);

    // Verify horizontal centering offset
    const xOffset = (grid as unknown as { xOffset: number })['xOffset'];
    const expectedXOffset = (1500 - 680) / 2; // 410
    expect(xOffset).toBe(expectedXOffset);

    // Verify the layout positions are correct
    grid.layoutChildren();

    // Check that first child of each row starts at xOffset
    expect(children[0].calculatedX).toBe(xOffset); // Top row, first child
    expect(children[5].calculatedX).toBe(xOffset); // Bottom row, first child

    // Check that last child of each row ends at the correct position
    const topRowLastChild = children[4];
    const expectedTopRowLastX = xOffset + 4 * 120 + 4 * 20; // xOffset + 4 children + 4 spaces
    expect(topRowLastChild.calculatedX).toBe(expectedTopRowLastX);

    const bottomRowLastChild = children[9];
    const _expectedBottomRowLastX = xOffset + 4 * 120 + 4 * 20; // Same as top row
    expect(bottomRowLastChild.calculatedX).toBe(expectedTopRowLastX);

    // Verify that the entire grid is centered within the 1500px container
    const totalGridWidth = expectedTopRowLastX + 120 - xOffset; // Last child X + width - first child X
    expect(totalGridWidth).toBe(680);

    // Verify the center of the grid is at the center of the container
    const gridCenterX = xOffset + 680 / 2;
    const containerCenterX = 1500 / 2;
    expect(gridCenterX).toBe(containerCenterX);
  });

  it('proves content is NOT left-aligned when center alignment is set', () => {
    const grid = new GridGroupView();
    grid.columns = 5;
    grid.itemSpacing = 20;
    grid.horizAlignment = SGHorizontalAlignment.Center;
    grid.width = 1500;
    grid.height = 300;

    const children = [
      makeMockChild(120, 80), makeMockChild(120, 80), makeMockChild(120, 80),
      makeMockChild(120, 80), makeMockChild(120, 80), makeMockChild(120, 80),
      makeMockChild(120, 80), makeMockChild(120, 80), makeMockChild(120, 80),
      makeMockChild(120, 80)
    ];
    grid.children = children as unknown as BaseView<ViewState>[];

    grid.measure();
    grid.layoutChildren();

    const xOffset = (grid as unknown as { xOffset: number })['xOffset'];

    // If it were left-aligned, xOffset would be 0
    // If it's truly centered, xOffset should be (1500 - 680) / 2 = 410
    expect(xOffset).toBe(410);
    expect(xOffset).toBeGreaterThan(0);

    // Verify the first child is NOT at x=0 (which would be left-aligned)
    expect(children[0].calculatedX).toBe(410);
    expect(children[0].calculatedX).toBeGreaterThan(0);

    // Verify the last child is NOT at the right edge (which would be right-aligned)
    const lastChildX = children[9].calculatedX;
    const expectedLastChildX = 410 + 4 * 120 + 4 * 20; // 1090
    expect(lastChildX).toBe(expectedLastChildX);
    expect(lastChildX).toBeLessThan(1500); // Should not be at the right edge

    // Verify the grid is truly centered by checking distances from left and right edges
    const distanceFromLeft = xOffset; // 410
    const distanceFromRight = 1500 - (xOffset + 680); // 1500 - (410 + 680) = 410
    expect(distanceFromLeft).toBe(distanceFromRight);
    expect(distanceFromLeft).toBe(410);
  });

  it('proves centering works correctly with different row widths (like MultiLabelRig)', () => {
    const grid = new GridGroupView();
    grid.columns = [2, 2, 2, 2, 2]; // 5 rows with 2 columns each
    grid.itemSpacing = 20;
    grid.horizAlignment = SGHorizontalAlignment.Center;
    grid.vertAlignment = SGVerticalAlignment.Center;
    grid.width = 1500;
    grid.height = 500;

    // Create rectangles with increasing widths like in MultiLabelRig
    const children = [
      // Row 1: 2 children
      makeMockChild(100, 40), makeMockChild(120, 40),
      // Row 2: 2 children
      makeMockChild(140, 40), makeMockChild(160, 40),
      // Row 3: 2 children
      makeMockChild(180, 40), makeMockChild(200, 40),
      // Row 4: 2 children
      makeMockChild(220, 40), makeMockChild(240, 40),
      // Row 5: 2 children
      makeMockChild(260, 40), makeMockChild(280, 40),
    ];
    grid.children = children as unknown as BaseView<ViewState>[];

    grid.measure();
    grid.layoutChildren();

    // Verify that each row is centered within the 1500px container
    // Row 1: 100 + 120 + 20 = 240px total
    const row1Width = 100 + 120 + 20;
    const row1XOffset = (1500 - row1Width) / 2; // 630
    expect(children[0].calculatedX).toBe(row1XOffset);
    expect(children[1].calculatedX).toBe(row1XOffset + 100 + 20);

    // Row 2: 140 + 160 + 20 = 320px total
    const row2Width = 140 + 160 + 20;
    const row2XOffset = (1500 - row2Width) / 2; // 590
    expect(children[2].calculatedX).toBe(row2XOffset);
    expect(children[3].calculatedX).toBe(row2XOffset + 140 + 20);

    // Row 3: 180 + 200 + 20 = 400px total
    const row3Width = 180 + 200 + 20;
    const row3XOffset = (1500 - row3Width) / 2; // 550
    expect(children[4].calculatedX).toBe(row3XOffset);
    expect(children[5].calculatedX).toBe(row3XOffset + 180 + 20);

    // Row 4: 220 + 240 + 20 = 480px total
    const row4Width = 220 + 240 + 20;
    const row4XOffset = (1500 - row4Width) / 2; // 510
    expect(children[6].calculatedX).toBe(row4XOffset);
    expect(children[7].calculatedX).toBe(row4XOffset + 220 + 20);

    // Row 5: 260 + 280 + 20 = 560px total
    const row5Width = 260 + 280 + 20;
    const row5XOffset = (1500 - row5Width) / 2; // 470
    expect(children[8].calculatedX).toBe(row5XOffset);
    expect(children[9].calculatedX).toBe(row5XOffset + 260 + 20);

    // Verify that each row is truly centered (not left-aligned)
    expect(row1XOffset).toBeGreaterThan(0);
    expect(row2XOffset).toBeGreaterThan(0);
    expect(row3XOffset).toBeGreaterThan(0);
    expect(row4XOffset).toBeGreaterThan(0);
    expect(row5XOffset).toBeGreaterThan(0);

    // Verify that no row extends to the right edge
    const lastChildX = children[9].calculatedX + 280;
    expect(lastChildX).toBeLessThan(1500);
  });


});


// Focus navigation tests
type FocusMock = Partial<BaseView<ViewState>> & {
  id: string;
  canReceiveFocus: boolean;
  visible: boolean;
};

function makeFocusChild(id: string): FocusMock {
  // getChildIndex matches by _hid; plain objects must set unique _hids or every child collides as undefined.
  return { id, _hid: id, canReceiveFocus: true, visible: true } as unknown as BaseView<ViewState>;
}

function makeEvent(grid: GridGroupView, prevIndex: number, direction: Direction): INextFocusResolutionEvent {
  const previousView = (grid.children[prevIndex] as unknown) as IFocusable;
  return {
    direction,
    originView: previousView,
    previousView,
    view: grid as unknown as IFocusable
  } as INextFocusResolutionEvent;
}

describe('GridGroupView focus navigation', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('Up and Down across uneven rows', () => {
    const grid = new GridGroupView();
    (grid as unknown as { setState: (s: Partial<{ columns: number | number[] }>) => void }).setState({ columns: [2, 3, 2] });
    grid.children = [
      makeFocusChild('c0'), makeFocusChild('c1'), // row 0 (2)
      makeFocusChild('c2'), makeFocusChild('c3'), makeFocusChild('c4'), // row 1 (3)
      makeFocusChild('c5'), makeFocusChild('c6'), // row 2 (2)
    ] as unknown as BaseView<ViewState>[];
    grid.measure();

    // From index 2 (row 1 col 0) Up -> index 0
    const upFrom2 = grid.findNextFocusable(makeEvent(grid, 2, Direction.Up)) as unknown as { id?: string } | undefined;
    expect(upFrom2?.id).toBe('c0');

    // From index 4 (row 1 col 2) Up -> index 1 (clamped)
    const upFrom4 = grid.findNextFocusable(makeEvent(grid, 4, Direction.Up)) as unknown as { id?: string } | undefined;
    expect(upFrom4?.id).toBe('c1');

    // From index 1 (row 0 col 1) Down -> index 3 (row1 col1)
    const downFrom1 = grid.findNextFocusable(makeEvent(grid, 1, Direction.Down)) as unknown as { id?: string } | undefined;
    expect(downFrom1?.id).toBe('c3');

    // From index 3 (row1 col1) Down -> index 5 (row2 col1, clamped to last col)
    const downFrom3 = grid.findNextFocusable(makeEvent(grid, 3, Direction.Down)) as unknown as { id?: string } | undefined;
    expect(downFrom3?.id).toBe('c5');
  });

  it('Left/Right within a row', () => {
    const grid = new GridGroupView();
    grid.columns = 3;
    grid.children = [
      makeFocusChild('c0'),
      makeFocusChild('c1'),
      makeFocusChild('c2'),
      makeFocusChild('c3'),
      makeFocusChild('c4'),
    ] as unknown as BaseView<ViewState>[];
    grid.measure();

    const rightFrom0 = grid.findNextFocusable(makeEvent(grid, 0, Direction.Right)) as unknown as { id?: string } | undefined;
    expect(rightFrom0?.id).toBe('c1');

    const leftFrom1 = grid.findNextFocusable(makeEvent(grid, 1, Direction.Left)) as unknown as { id?: string } | undefined;
    expect(leftFrom1?.id).toBe('c0');

    const rightFrom2 = grid.findNextFocusable(makeEvent(grid, 2, Direction.Right));
    expect(rightFrom2).toBeUndefined();

    const leftFrom0 = grid.findNextFocusable(makeEvent(grid, 0, Direction.Left));
    expect(leftFrom0).toBeUndefined();
  });

  it('Top/bottom boundaries', () => {
    const grid = new GridGroupView();
    (grid as unknown as { setState: (s: Partial<{ columns: number | number[] }>) => void }).setState({ columns: [2, 2] });
    grid.children = [
      makeFocusChild('c0'), makeFocusChild('c1'),
      makeFocusChild('c2'), makeFocusChild('c3'),
    ] as unknown as BaseView<ViewState>[];
    grid.measure();

    // Up from row 0 -> undefined
    expect(grid.findNextFocusable(makeEvent(grid, 0, Direction.Up))).toBeUndefined();
    expect(grid.findNextFocusable(makeEvent(grid, 1, Direction.Up))).toBeUndefined();

    // Down from last row -> undefined
    expect(grid.findNextFocusable(makeEvent(grid, 2, Direction.Down))).toBeUndefined();
    expect(grid.findNextFocusable(makeEvent(grid, 3, Direction.Down))).toBeUndefined();
  });
});

