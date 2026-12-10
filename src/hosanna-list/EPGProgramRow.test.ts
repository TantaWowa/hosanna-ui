/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-src/hosanna-ui/lib/FragmentUtils', () => ({
  applyDataMap: vi.fn(),
}));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));
vi.mock('@hs-src/hosanna-bridge-lib/decorators', () => ({
  inject: () => (_target: any, _key: string) => void 0,
  injectObservable: vi.fn(),
  injectState: vi.fn(),
  injectFlag: vi.fn(),
  sgField: vi.fn(),
  sgFieldReadOnly: vi.fn(),
  platformGlobal: vi.fn(),
  platformAppGlobal: vi.fn(),
}));

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import { EPGProgramRow } from './EPGProgramRow';
import { EPGProgramLayout } from './EPGProgramLayout';
import { IEPGProgramItem } from './EPGViewApi';

function makeProgram(id: string): IEPGProgramItem {
  return {
    id,
    newLabelUri: '',
    isContentVisible: true,
    isNewLabelVisible: false,
    status: 'normal',
    startSec: 0 as roLongInteger,
    originalStartSec: 0 as roLongInteger,
    endSec: 3600 as roLongInteger,
    backgroundUri: '',
  };
}

describe('EPGProgramRow getItemIndexWhenEnteringRowVertically', () => {
  let row: EPGProgramRow;
  let layout: EPGProgramLayout;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        fontManager: { getFontWithKey: vi.fn() },
        viewFragmentProvider: { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() },
      },
    });
  });

  beforeEach(() => {
    row = new EPGProgramRow();
    layout = row.layout;
    layout.startXs = [0, 250, 500];
    layout.widths = [200, 200, 200];
    row.index = 1;
    row.focusedIndex = 2;
    row.content = {
      id: 'channel-1',
      items: [makeProgram('p0'), makeProgram('p1'), makeProgram('p2')],
      settings: {},
    } as any;
    layout.assignRow = vi.fn();
    (layout as any).row = row;
  });

  it('returns focusedIndex when parent collection view is missing', () => {
    row.parent = undefined as any;

    expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(2);
  });

  it('uses duration widths only when configured and supplies those widths to cells and focus', () => {
    row.cellSize = [600, 126];
    layout.widths = [300, 900];
    expect(row.getCellWidthForIndex(0)).toBe(600);
    row.isVariableWidth = true;
    expect(row.getCellWidthForIndex(0)).toBe(300);
    expect(row.getCellWidthForIndex(1)).toBe(900);
    expect(row.getCellWidthForIndex(99)).toBe(600);
  });

  it('returns focusedIndex when previous row is missing', () => {
    row.parent = {
      getRowForIndex: vi.fn().mockReturnValue(undefined),
    } as any;

    expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(2);
  });

  it('returns focusedIndex when current row has no items', () => {
    row.content = { id: 'empty', items: [], settings: {} } as any;
    row.parent = {
      getRowForIndex: vi.fn().mockReturnValue({
        focusedIndex: 0,
        layout: {
          getHorizontalVirtualPositionForIndex: vi.fn().mockReturnValue(0),
          widths: [100],
        },
      }),
    } as any;

    expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(2);
  });

  it('selects item whose range contains the previous item center', () => {
    const previousRow = {
      focusedIndex: 0,
      layout: {
        getHorizontalVirtualPositionForIndex: vi.fn().mockReturnValue(230),
        widths: [100],
      },
    };
    row.parent = {
      getRowForIndex: vi.fn().mockImplementation((index: number) => (index === 0 ? previousRow : undefined)),
    } as any;

    const correctSpy = vi.spyOn(layout, 'correctHorizontalPositionWhenEnteringRowVertically');

    expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(1);
    expect(correctSpy).toHaveBeenCalledWith(1);
  });

  it('falls back to closest start X when previous center is outside all ranges', () => {
    const previousRow = {
      focusedIndex: 0,
      layout: {
        getHorizontalVirtualPositionForIndex: vi.fn().mockReturnValue(100),
        widths: [100],
      },
    };
    row.parent = {
      getRowForIndex: vi.fn().mockImplementation((index: number) => (index === 0 ? previousRow : undefined)),
    } as any;

    const correctSpy = vi.spyOn(layout, 'correctHorizontalPositionWhenEnteringRowVertically');

    expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(0);
    expect(correctSpy).toHaveBeenCalledWith(0);
  });

  it('retains the existing focus time through a day-long off-air cell in an opt-in row', () => {
    row.isVariableWidth = true;
    layout.startXs = [0, 600, 1200];
    layout.widths = [600, 600, 600];
    const previousRow = { focusedIndex: 0, viewportWidth: 1672, xOffset: 188,
      layout: { getHorizontalVirtualPositionForIndex: () => 0, widths: [28000], virtualPosition: 0 } };
    row.parent = { getRowForIndex: () => previousRow, getFocusedCellXPosition: () => 488 } as any;
    vi.spyOn(layout, 'correctHorizontalPositionWhenEnteringRowVertically').mockImplementation(() => {});
    expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(0);
    previousRow.layout.virtualPosition = 600;
    expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(1);
  });
});
