import type { ISGNPoster, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import type { DynamicCell } from '@hs-src/hosanna-list/DynamicCell';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import type { IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import type { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';

export const reviewCheckNames = [
  'Focus footprint', 'Interacted', 'Disabled rebind', 'Error rebind',
  'Selected item data', 'Focused selected item data', 'Pool release', 'Style update', 'Normal shape', 'Focused shape',
];

export function createReviewRows(): ICollectionViewDataSourceRow[] {
  const item = { id: 'reviewCard', selection: 0.625, active: 0.875 };
  return [{
    id: 'fragmentReview',
    data: {},
    settings: { rowType: 'HorizontalRow', cellSettingsKey: 'cells.fragmentReviewCard', cellSize: [400, 144], height: 160 },
    items: [item],
  }];
}

interface ReviewReading {
  action: string;
  expected: string;
  actual: string;
}

function poolReading(provider: IViewFragmentProvider, config: IAppConfig, changeStyle: boolean): ReviewReading {
  const key = 'cells.fragmentReviewPool';
  const first = provider.getViewFragmentByStyleKey(key)!;
  provider.applyViewStatus(first, ViewStatus.Focused);
  provider.releaseFragment(first);
  const branch = 'cells.fragmentReviewPool.views.focused';
  if (changeStyle) config.updateBranch(branch, { surface: { opacity: 0.75 } });
  const acquired = provider.getViewFragmentByStyleKey(key)!;
  if (changeStyle) provider.applyViewStatus(acquired, ViewStatus.Focused);
  const surface = acquired.viewsById.surface as ISGNRectangle;
  const identity = acquired.id === first.id ? 'same' : 'new';
  const actual = `${identity} fragment / ${acquired.viewStatus} / opacity ${surface.opacity}`;
  provider.releaseFragment(acquired);
  if (changeStyle) config.updateBranch(branch, { surface: { opacity: 1 } });
  return {
    action: changeStyle ? 'Release the fragment, change its focused opacity, then acquire and focus it.' : 'Release a focused fragment and acquire it again.',
    expected: changeStyle ? 'new fragment / focused / opacity 0.75' : 'same fragment / normal / opacity 0.25',
    actual,
  };
}

function roundedDimension(value: number | undefined): number | string {
  return value === undefined ? 'unset' : Math.round(value);
}

function shapeReading(cell: DynamicCell, focused: boolean): ReviewReading {
  cell.applyViewStatus(focused ? ViewStatus.Focused : ViewStatus.Normal);
  cell.setFocusPercents(0.5, 0, true);
  const shape = cell.viewFragment!.viewsById.shadow as ISGNPoster;
  const geometry = `width ${roundedDimension(shape.width)} / x ${Math.round(shape.translation[0])} / y ${Math.round(shape.translation[1])}`;
  let expected = 'width 130 / x 30 / y 15 / opacity 0.625';
  let actual = `${geometry} / opacity ${shape.opacity}`;
  if (__ROKU__) {
    actual = `${actual} / load width ${roundedDimension(shape.loadWidth)}`;
    expected = focused ? 'width 200 / x 20 / y 8 / opacity 0.625 / load width 200' : 'width 116 / x 12 / y 10 / opacity 0.625 / load width 116';
  }
  return { action: 'Sample the shadow at 50% progress and read its rendered geometry.', expected, actual };
}

export function runFragmentReviewCheck(checkIndex: number, cell: DynamicCell, version: number, provider: IViewFragmentProvider, config: IAppConfig): ReviewReading {
  if (checkIndex === 6 || checkIndex === 7) return poolReading(provider, config, checkIndex === 7);
  if (checkIndex >= 8) return shapeReading(cell, checkIndex === 9);

  const statuses = [ViewStatus.FocusFootprint, ViewStatus.Interacted, ViewStatus.Disabled, ViewStatus.Error, ViewStatus.Selected, ViewStatus.FocusSelected];
  const opacities = [0.375, 0.75, 0.125, 0.5, 0.625, 0.875];
  const status = statuses[checkIndex];
  const id = cell.viewFragment!.id;
  cell.applyViewStatus(status);
  const rebind = checkIndex >= 2;
  let previousOpacity = '';
  if (rebind) {
    const item = { id: 'reviewCard', __hsVersion: version, selection: 0.625, active: 0.875 };
    // Give the selected state a different item value before the final rebind.
    if (checkIndex === 4) {
      const previous = { ...item, __hsVersion: -version, selection: 0.5 };
      cell.setContent(cell.row, previous);
      previousOpacity = `${(cell.viewFragment!.viewsById.surface as ISGNRectangle).opacity} to `;
    }
    cell.setContent(cell.row, item);
  }
  cell.setFocusPercents(checkIndex === 0 ? 0 : 0.5, 0, true);
  const fragment = cell.viewFragment!;
  const surface = fragment.viewsById.surface as ISGNRectangle;
  const identity = id === fragment.id ? 'same fragment' : 'new fragment';
  return {
    action: rebind ? 'Rebind this card in the same state, then deliver 50% focus progress.' :
      (checkIndex === 0 ? 'Leave the card in focus footprint and deliver zero focus progress.' : 'Deliver 50% focus progress while the card is interacted.'),
    expected: `${status} / opacity ${checkIndex === 4 ? '0.5 to ' : ''}${opacities[checkIndex]} / same fragment`,
    actual: `${fragment.viewStatus} / opacity ${previousOpacity}${surface.opacity} / ${identity}`,
  };
}
