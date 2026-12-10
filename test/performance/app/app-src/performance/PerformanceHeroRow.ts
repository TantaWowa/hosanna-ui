// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PerformanceHeroRowViewStruct, PerformanceHeroRow } from '@hs-generated/performance/PerformanceHeroRow-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { PerformanceHeroRowState } from '@hs-generated/performance/PerformanceHeroRow-generated-struct';
export { PerformanceHeroRowViewStruct, PerformanceHeroRow };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';

@view('PerformanceHeroRow')
export class PerformanceHeroRowView extends BaseView<PerformanceHeroRowState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ width: 1920, height: 870, color: '#17212B' }),
      Button({
        id: 'performanceHeroButton',
        text: 'Performance hero',
        width: 420,
        height: 100,
        translation: [750, 300],
      }).isInitialFocus(),
    ];
  }
}
