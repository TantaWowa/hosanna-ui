// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ChannelStoreRigViewStruct, ChannelStoreRig } from '@hs-generated/hosanna-ui-examples/rigs/core/ChannelStoreRig-generated-struct';

import { view } from '@hs-src/hosanna-ui/lib/decorators';


export { ChannelStoreRigViewStruct, ChannelStoreRig }
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ISGNChannelStore, SGNChannelStoreCommands, ISGNChannelStoreUserData, ISGNContentNode, ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ChannelStoreRigState extends ViewState { }

@view('ChannelStoreRig')
export class ChannelStoreRigView extends BaseExampleScreenView<ChannelStoreRigState> {

  private channelStore = CreateObject<ISGNChannelStore>('roSGNode', 'ChannelStore');
  private userData: ISGNChannelStoreUserData | undefined;

  protected override createRenderer(): ISGNGroup {
    this.channelStore.requestedUserDataInfo = { context: 'signin' } as unknown as ISGNContentNode;
    this.channelStore.requestedUserData = "email, phone, firstname, lastname";
    this.channelStore.observeFieldScoped('userData', this.onUserData.bind(this));
    this.channelStore.observeFieldScoped('storeChannelCredDataStatus', this.onStoreChannelCredDataStatus.bind(this));
    return super.createRenderer();
  }

  protected override onReleaseRenderer(_renderer: ISGNGroup): void {
    this.channelStore.unobserveFieldScoped('userData');
    this.channelStore.unobserveFieldScoped('storeChannelCredDataStatus');
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Channel Store Rig' }),
        Button({ text: 'Get User Data' })
          .translation([300, 300])
          .onClick(() => {
            this.channelStore.command = SGNChannelStoreCommands.StoreChannelCredData;
            this.channelStore.command = SGNChannelStoreCommands.GetUserData;
          }),
      ])
    ];
  }

  private onUserData() {
    const storeChannelCredDataStatus = this.channelStore.storeChannelCredDataStatus;
    console.info('storeChannelCredDataStatus: status - ', storeChannelCredDataStatus?.status);
    console.info('storeChannelCredDataStatus: response - ', JSON.parse(storeChannelCredDataStatus?.response ?? ''));
  }

  private onStoreChannelCredDataStatus() {
    this.userData = this.channelStore.userData;
    console.info('Shared UserData:', this.userData?.email, this.userData?.phone, this.userData?.firstname, this.userData?.lastname);
    // Show dialog to enter email, just for example
    this.createEnterEmailDialog(this.userData?.email);
  }


  private createEnterEmailDialog(email: string | undefined): void {
    const title = email ? 'Please enter your password' : 'Please enter your email and password';

    const userInput = prompt(`${title}`, email ?? '');

    if (userInput !== null) {
      this.onUserEnter(userInput);
    } else {
      this.onCancel();
    }
  }

  private onUserEnter(userInput: string): void {
    // Handle user input
    console.info('User entered:', userInput);
  }

  private onCancel(): void {
    // Handle cancel action
    console.info('User canceled');
  }

}
