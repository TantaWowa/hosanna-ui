// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { DeeplinkScreenViewStruct, DeeplinkScreen } from '@hs-generated/hosanna-ui/deeplinking/DeeplinkScreen-generated-struct';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { DeeplinkScreenState } from '@hs-generated/hosanna-ui/deeplinking/DeeplinkScreen-generated-struct';
export { DeeplinkScreenViewStruct, DeeplinkScreen };

import { view } from '../lib/decorators';
import { BaseView } from '../views/lib/BaseView';

import { ViewStruct, ViewState, IHosannaView, INavController } from '../views/lib/view-api';

import { SharedDeeplinkInfo } from './SharedDeeplinkInfo';
import { injectObservable } from '@hs-src/hosanna-bridge-core/decorators';
import { Group } from '../views/groups/Group';
import { Label } from '../views/primitives/Label';
import { Rectangle } from '../views/primitives/Rectangle';
import { NavController, NavControllerView, NavControllerViewStruct } from '../views/aggregate-views/NavController';
import { DeeplinkStatus } from '../hosanna-api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsAction } from '../action/Action';
import { BaseActionType, ActionState } from '../action/action-api';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import { NavControllerState } from '@hs-generated/hosanna-ui/views/aggregate-views/NavController-generated-struct';

/**
 * Override this screen to provide your own login in the processDeeplink method to handle your applications deeplinks
 *
 * If you need different UI, override getViews; but be sure to call this.getInternalNavController() to get the NavController that will handle the deeplink.
 *
 * For this system to work, you will need to have your subscreen of this screen registered in your app's Tabcontroller system,
 * And have your appcontroller switch to this screen when the deeplink is triggered.
 */
@view('DeeplinkScreen')
export class DeeplinkScreenView<T extends DeeplinkScreenState> extends BaseView<T> {

  @injectObservable() sharedDeeplinkInfo!: SharedDeeplinkInfo;
  protected observedAction?: HsAction<BaseActionType>;



  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({
          width: 1920,
          height: 1080,
          color: `#000000`,
        }),
        this.getInternalNavController(),
        Label({
          text: `Deeplink mode is active.. executing deeplinkg`
        })
      ])
    ];
  }

  protected getInternalNavController(): NavControllerViewStruct<NavControllerState> {
    return NavController({ id: 'nestedNavController' })
      .isInitialFocus()
      .canReceiveFocus(true)
      .onViewRemoved((view: IHosannaView<ViewState>) => {
        console.info('[DeeplinkScreen] ', view);
      })
      .onLastViewRemoved(() => {
        console.info('[DeeplinkScreen] Deeplink is over');
        this.sharedDeeplinkInfo.status = DeeplinkStatus.Finished;
        this.sharedDeeplinkInfo.cancel();
        HosannaAppUtils.getApp().showMainMenu();
      });
  }

  //Hacky way to deal with view not being rendered before onAppear is called
  override onAppear(): void {
    super.onAppear();
    if (this.children.length > 0) {
      this.onObservableFieldUpdated('sharedDeeplinkInfo');
    } else {
      console.warn('DeeplinkScreenView.onAppear: View not rendered yet - going to try again in 100ms');
      setTimeout(() => {
        //we need to wait for the children to be created
        this.onAppear();
      }, 100)
    }
  }

  protected override onObservableFieldUpdated(observableFieldName: string, field?: string): boolean {
    console.info('DeeplinkScreenView.onObservableFieldUpdated', observableFieldName, field);
    if (this.sharedDeeplinkInfo.isHandled) {
      console.info('DeeplinkScreenView.onObservableFieldUpdated: Deeplink is already handled, skipping');
      return false;
    }

    this.sharedDeeplinkInfo.isHandled = true; // we are handling the deeplink now
    // our deeplinkInfo has changed.. do we need to execute new actions with the actionManager
    //Check the deeplink values
    //exectute actions
    if (this.sharedDeeplinkInfo.status === DeeplinkStatus.Executing || this.sharedDeeplinkInfo.status === DeeplinkStatus.Resolving) {
      this.unobserveAction();
      this.processDeeplink();
    }
    return false;
  }

  override getNavController(): INavController | undefined {
    return this.getSubView<INavController>('nestedNavController', true)!
  }

  /**
   * Override this method to handle your deeplink logic.
   */
  protected processDeeplink(): void {
    const navController = this.getSubView<NavControllerView>('nestedNavController', true)!;
    const nextView = Rectangle();
    navController.push(nextView, false);
    this.focusManager.setFocus(navController, true);
  }


  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Back && keyEvent.isKeyPress) {
      const navController = this.getSubView<INavController>('nestedNavController')!;
      if (navController.numberOfViews === 1) {
        navController.pop();
        console.info('[DeeplinkScreen] Back key pressed on only screen in navController, cancelling deeplink');
        keyEvent.preventDefault = true;
        // this.sharedDeeplinkInfo.cancel();
        // HosannaAppUtils.getApp().showMainMenu();
      }
      return;
    }
    super.onInputEvent(keyEvent);
  }


  //methods to override in your own deeplink screen


  protected observeAction(action: HsAction<BaseActionType>) {
    if (!action) {
      console.error('No action to observe');
      return;
    }

    this.observedAction = action;
    if (action) {
      console.info('Observing action:', this.observedAction);

      this.observedAction.addObserver('finishState', this, (key: string, state: unknown) => {
        console.info('Action finished with state:', state);
        if ((state as ActionState) === ActionState.Completed || (state as ActionState) === ActionState.Failed) {
          this.sharedDeeplinkInfo.cancel();
          this.observedAction = undefined;
        }
      });
    }
  }

  protected unobserveAction() {
    if (this.observedAction) {
      console.info('Unobserving action:', this.observedAction);
      this.observedAction.removeObserver('finishState', this);
      this.observedAction = undefined;
    }
  }

}
