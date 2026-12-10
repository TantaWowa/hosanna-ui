import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { IInstancePool } from '@hs-src/hosanna-ui/hosanna-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

export const POOLED_CUSTOM_VIEW_TYPE = 'PooledCustomViewFocusContractView';
export const ACTION_STYLE_KEY = 'controls.pooledCustomViewFocusAction';
export const NORMAL_ACTION_COLOR = '#243247';
export const FOCUSED_ACTION_COLOR = '#F0B429';

export interface PooledCustomViewFocusState extends ViewState {
  row?: ICollectionViewDataSourceRow;
}

@view('PooledLoadingFocusSentinel')
class PooledLoadingFocusSentinel extends BaseView<ViewState> {
  canReceiveFocus = true;
  compositeView = false;
}

class PooledLoadingFocusSentinelStruct extends ViewStruct<ViewState> {
  __viewClassName = 'PooledLoadingFocusSentinel';

  override createHosannaView(): PooledLoadingFocusSentinel {
    return AppUtils.resolve<IInstancePool>('instancePool').get(
      'PooledLoadingFocusSentinel',
      PooledLoadingFocusSentinel,
    );
  }
}

function LoadingFocusSentinel(state: ViewState): PooledLoadingFocusSentinelStruct {
  const struct = AppUtils.resolve<IInstancePool>('instancePool').get(
    'PooledLoadingFocusSentinelStruct',
    PooledLoadingFocusSentinelStruct,
  );
  struct.setState(state);
  return struct;
}

function row(phase: 'loading' | 'loaded'): ICollectionViewDataSourceRow {
  return {
    id: `${phase}-custom-view-row`,
    data: { phase },
    items: [],
    settings: {
      rowType: 'CustomViewRow',
      customViewType: POOLED_CUSTOM_VIEW_TYPE,
      height: 180,
      cellSize: [720, 180],
      contentOffset: [100, 0],
      viewportWidth: 920,
      screenPosition: [0, 80],
      headerSettings: { headerAppearance: 'none', height: 0 },
      focusSettings: { hideFocusIndicator: true },
    },
  };
}

export function createLoadingRows(): ICollectionViewDataSourceRow[] {
  return [row('loading')];
}

export function createLoadedRows(): ICollectionViewDataSourceRow[] {
  return [row('loaded')];
}

@view(POOLED_CUSTOM_VIEW_TYPE)
export class PooledCustomViewFocusContractView extends BaseView<PooledCustomViewFocusState> {
  @state row?: ICollectionViewDataSourceRow;

  protected override getViews(): ViewStruct<ViewState>[] {
    const phase = this.row?.data?.phase;
    const actions = phase === 'loaded'
      ? ['loaded-action-1', 'loaded-action-2'].map((id, index) => Button({
        id,
        text: id,
        styleKey: ACTION_STYLE_KEY,
        width: 260,
        height: 96,
      }).isInitialFocus(index === 0))
      : [LoadingFocusSentinel({
        id: 'loading-action',
        width: 260,
        height: 96,
      }).isInitialFocus()];

    return [
      HGroup(
        actions,
      )
        .id(`${phase ?? 'loading'}-actions`)
        .itemSpacing(32)
        .isInitialFocus(),
    ];
  }
}
