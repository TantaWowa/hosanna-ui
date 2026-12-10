import type { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { ViewState, ViewStruct } from '../lib/view-api';
import { Group } from '../groups/Group';
import { SafeArea } from '../groups/SafeArea';
import { Rectangle } from '../primitives/Rectangle';

export enum SafeAreaPresentation {
  /** Keep the complete screen tree inside the interaction-safe rectangle. */
  Contained = 'contained',
  /** Let the screen draw edge-to-edge; wrap controls in SafeArea explicitly. */
  FullBleed = 'fullBleed',
}

export interface SafeAreaScreenOptions {
  presentation?: SafeAreaPresentation;
  unsafeAreaColor?: string;
}

/**
 * Applies a top-level safe-area presentation without changing the authored
 * coordinates of the supplied screen views. Use from a screen's decorateViews
 * hook so skeleton and regular trees follow the same policy.
 */
export function decorateSafeAreaScreenViews(
  views: ViewStruct<ViewState>[] | undefined,
  options: SafeAreaScreenOptions = {}
): ViewStruct<ViewState>[] | undefined {
  if (!views || options.presentation === SafeAreaPresentation.FullBleed) {
    return views;
  }
  const device = AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
  const width = device?.resolutionInfo?.width ?? device?.screenInfo?.viewportWidth ?? 1920;
  const height = device?.resolutionInfo?.height ?? device?.screenInfo?.viewportHeight ?? 1080;
  return [
    Group([
      Rectangle({
        id: 'safeAreaUnsafeRegionFill',
        color: options.unsafeAreaColor ?? '#000000',
        width,
        height,
      }),
      SafeArea(views)
        .id('safeAreaContent')
        .width(width)
        .height(height),
    ])
      .id('safeAreaScreenRoot')
      .width(width)
      .height(height),
  ];
}
