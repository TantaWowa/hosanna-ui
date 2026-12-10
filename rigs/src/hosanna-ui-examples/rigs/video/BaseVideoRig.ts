// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { BaseVideoRigViewStruct, BaseVideoRig } from '@hs-generated/hosanna-ui-examples/rigs/video/BaseVideoRig-generated-struct';

export { BaseVideoRigViewStruct, BaseVideoRig };



import { ISGNContentNode, ISGNGroup, ISGNVideo, VideoControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';


// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface VideoRigState extends ViewState { }

@view('BaseVideoRig')
export class BaseVideoRigView extends BaseExampleScreenView<VideoRigState> {

  protected videoComponent: ISGNVideo | undefined;
  protected videoContent: ISGNContentNode | undefined;

  protected createRenderer(): ISGNGroup {
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    return group;
  }




  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Back) {
      this.disposeVideoComponent();
    }
    super.onInputEvent(keyEvent);
  }

  protected override onReleaseRenderer(renderer: ISGNGroup): void {
    // Raw Video children are not Hosanna subviews. Detach before pooling the Group.
    this.disposeVideoComponent();
    super.onReleaseRenderer(renderer);
  }

  private disposeVideoComponent(): void {
    const video = this.videoComponent;
    this.videoComponent = undefined;
    this.videoContent = undefined;
    if (video !== undefined) {
      video.unobserveFieldScoped('state');
      video.unobserveFieldScoped('errorCode');
      video.unobserveFieldScoped('errorInfo');
      video.visible = false;
      video.control = VideoControl.Stop;
      const parent = video.getParent();
      if (parent !== undefined) {
        parent.removeChild(video);
      }
      video.content = undefined;
    }
  }

  override onWillReuse(): void {
    this.disposeVideoComponent();
    super.onWillReuse();
  }

}
