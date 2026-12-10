import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { DynamicCell } from './DynamicCell';
import { IBaseCollectionViewRow } from './CollectionViewAPI';

describe('DynamicCell accessibility refresh', () => {
  beforeEach(() => {
    new IoCContainer([
      { key: 'viewFragmentProvider', value: { applyViewStatus: vi.fn() } },
      { key: 'appConfig', value: { get: vi.fn(() => undefined) } },
    ]);
  });
  it('refreshes the fragment root when status changes and when pooled content resets', () => {
    const refreshAccessibility = vi.fn();
    const cell = new DynamicCell();
    const fragment = {
      id: 'fragment',
      viewStatus: ViewStatus.Normal,
      view: { refreshAccessibility },
      dataMap: undefined,
      callbacks: undefined,
    };
    (cell as unknown as { viewFragment: unknown }).viewFragment = fragment;
    (cell as unknown as { item: unknown }).item = { id: 'first', audioGuideItem: 'First item' };
    (cell as unknown as { appConfig: unknown }).appConfig = { get: vi.fn(() => undefined) };
    (cell as unknown as { viewFragmentProvider: unknown }).viewFragmentProvider = {
      applyViewStatus: vi.fn((target: typeof fragment, status: ViewStatus) => {
        target.viewStatus = status;
      }),
    };

    cell.applyViewStatus(ViewStatus.Selected);
    expect(refreshAccessibility).toHaveBeenCalled();

    refreshAccessibility.mockClear();
    cell.reset();
    expect(refreshAccessibility).toHaveBeenCalledTimes(1);
  });

  it('refreshes once when pooled content and status change together', () => {
    const refreshAccessibility = vi.fn();
    const container = { id: 'container', appendChild: vi.fn() };
    const fragment = {
      id: 'fragment',
      viewStatus: ViewStatus.Normal,
      view: {
        refreshAccessibility,
        getParent: vi.fn(() => container),
      },
      dataMap: undefined,
      callbacks: undefined,
    };
    const cell = new DynamicCell();
    (cell as unknown as { currentStyle: string }).currentStyle = 'cells.regular';
    (cell as unknown as { viewFragment: unknown }).viewFragment = fragment;
    (cell as unknown as { viewStatus: ViewStatus }).viewStatus = ViewStatus.Selected;
    (cell as unknown as { appConfig: unknown }).appConfig = { get: vi.fn(() => undefined) };
    (cell as unknown as { viewFragmentProvider: unknown }).viewFragmentProvider = {
      applyViewStatus: vi.fn((target: typeof fragment, status: ViewStatus) => {
        target.viewStatus = status;
      }),
    };

    cell.setContent({
      cellSettingsKey: 'cells.regular',
      loadingCellStyleKey: 'cells.regular',
      useMixedCellStyleKeys: false,
      cellSize: [100, 100],
      container,
    } as IBaseCollectionViewRow, { id: 'next', audioGuideItem: 'Next item' });

    expect(refreshAccessibility).toHaveBeenCalledTimes(1);
  });
});
