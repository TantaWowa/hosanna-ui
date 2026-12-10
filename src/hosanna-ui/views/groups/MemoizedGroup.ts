// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { MemoizedGroupViewStruct, MemoizedGroup } from '@hs-generated/hosanna-ui/views/groups/MemoizedGroup-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { MemoizedGroupState } from '@hs-generated/hosanna-ui/views/groups/MemoizedGroup-generated-struct';
export { MemoizedGroupViewStruct, MemoizedGroup };

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewState, ViewStaticType, ViewStruct } from '../lib/view-api';
import { Group } from './Group';
import { Spacer } from './Spacer';

@view('MemoizedGroup')
export class MemoizedGroupView extends BaseView<MemoizedGroupState> {

  staticType = ViewStaticType.Memoized;
  @state memoizedFields: string[] = [];
  @state triggerUpdate = 0;

  @state getView: () => ViewStruct<ViewState> = () => { return Group([]) };

  /** Indicates this is a composite view. */
  compositeView = true;

  override getViews(): ViewStruct<ViewState>[] {
    this.__isMemoizedStateValid = true;

    return [
      Group([
        this.getView ? this.getView() : Spacer()
      ])
    ];
  }

  resetMemoizedState(): void {
    this.__isMemoizedStateValid = false;
    this.triggerUpdate++;
  }
}
