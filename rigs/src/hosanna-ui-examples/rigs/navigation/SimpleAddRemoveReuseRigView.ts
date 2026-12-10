// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SimpleAddRemoveReuseRigViewViewStruct, SimpleAddRemoveReuseRigView } from '@hs-generated/hosanna-ui-examples/rigs/navigation/SimpleAddRemoveReuseRigView-generated-struct';

import { Group } from '@hs-src/hosanna-ui/views/groups/Group';


export { SimpleAddRemoveReuseRigViewViewStruct, SimpleAddRemoveReuseRigView }
import { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { SimpleTabChildViewView } from './SimpleTabChildView';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface SimpleAddRemoveReuseRigViewState extends ViewState {
  selectedButtonId: string;
}

@view('SimpleAddRemoveReuseRigView')
export class SimpleAddRemoveReuseRigViewView extends BaseExampleScreenView<SimpleAddRemoveReuseRigViewState> {

  @state focusId = 'sideMenu';
  @state selectedButtonId: string = 'home';

  protected override getInitialFocusId() {
    return 'sideMenu';
  }


  private isOnStage = false;
  private simpleView = false;

  protected getViews(): ViewStruct<ViewState>[] {
    return [Group([]).onInputEvent(this.onInputEvent.bind(this))];
  }

  private view?: SimpleTabChildViewView;

  private index = 0;

  onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Ok && keyEvent.isKeyPress) {
      this.isOnStage = !this.isOnStage;
      if (this.isOnStage) {
        console.info('getting view');
        this.view = this.instancePool.get('SimpleTabChildViewView', SimpleTabChildViewView);
        this.view.setState({ id: 'SimpleTabChildView', title: 'Simple Tab Child View' });
        this.view.title = `Simple Tab Child View ${this.index}`;
        this.addSubView(this.view);
        this.addChild(this.view);
        // this.view.wakeView();
        this.index++;
      } else {
        console.info('removing view');
        this.removeChild(this.view as IHosannaView<ViewState>);
        this.removeSubView(this.view as IHosannaView<ViewState>);
        this.view?.release();
        // this.view.hibernateView();
        this.view = undefined;
        // this.view?.hibernateView();
      }
      keyEvent.preventDefault = true;
    }
    super.onInputEvent(keyEvent);
  }
}
