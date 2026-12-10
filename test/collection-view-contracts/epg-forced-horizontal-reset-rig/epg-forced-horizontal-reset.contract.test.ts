import { beforeAll, describe, expect, it } from 'vitest';
import { RenderEventReason, type RenderEvent } from '@hs-src/hosanna-list/CollectionViewAPI';
import { createRealCollection, prepareContractRuntime } from '../runtime-harness';
import { epgTimeHeaderFixture, epgTimeHeaderItemIds } from './epg-forced-horizontal-reset.fixture';

beforeAll(prepareContractRuntime);

describe('HUMAN-MAINTAINED executable contract: EPG forced horizontal reset', () => {
  it('owns the deterministic EPG time-header fixture', () => {
    expect(epgTimeHeaderFixture).toMatchObject({
      id: 'epg-time-header',
      itemCount: 144,
      cellSettingsKey: 'cells.epgTimeHeader',
      staleVirtualX: 4500,
      resetVirtualX: 0,
      settings: {
        rowType: 'HorizontalRow',
        cellSize: [200, 39],
        contentOffset: [240, 0],
        viewportWidth: 1680,
      },
    });
    expect(epgTimeHeaderItemIds).toHaveLength(144);
    expect(new Set(epgTimeHeaderItemIds).size).toBe(144);
    expect(epgTimeHeaderItemIds.at(0)).toBe('epg-time-000');
    expect(epgTimeHeaderItemIds.at(-1)).toBe('epg-time-143');
  });

  it('renders the starting time cells in the same forced frame that resets virtualX', () => {
    const { rows, renderedCellPositions } = createRealCollection('floating', [{
      id: epgTimeHeaderFixture.id,
      itemCount: epgTimeHeaderFixture.itemCount,
      itemIds: epgTimeHeaderItemIds,
      settings: epgTimeHeaderFixture.settings,
    }]);
    const row = rows[0];
    const render = (virtualX: number) => row.render({
      reason: RenderEventReason.None,
      delta: 0,
      isForced: true,
      position: 0,
      virtualX,
    } as RenderEvent);

    render(epgTimeHeaderFixture.staleVirtualX);
    expect(row.layout.virtualPosition).toBe(epgTimeHeaderFixture.staleVirtualX);
    expect(row.content.items.map((item: { id: string }) => item.id)).toEqual(epgTimeHeaderItemIds);
    expect(row.layout.renderedCells.map((cell: { index: number }) => cell.index)).toEqual([
      19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31,
    ]);

    render(epgTimeHeaderFixture.resetVirtualX);

    const activeIndices = row.layout.renderedCells.map((cell: { index: number }) => cell.index);
    const activePositions = activeIndices.map((index: number) => renderedCellPositions[0].get(index));
    expect(row.layout.virtualPosition).toBe(0);
    expect(activeIndices).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(activePositions).toEqual([
      [240, 0],
      [440, 0],
      [640, 0],
      [840, 0],
      [1040, 0],
      [1240, 0],
      [1440, 0],
      [1640, 0],
      [1840, 0],
      [2040, 0],
    ]);
  });
});
