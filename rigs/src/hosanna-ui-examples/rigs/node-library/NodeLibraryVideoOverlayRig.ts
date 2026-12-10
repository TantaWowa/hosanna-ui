// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { NodeLibraryVideoOverlayRigViewStruct, NodeLibraryVideoOverlayRig } from '@hs-generated/hosanna-ui-examples/rigs/node-library/NodeLibraryVideoOverlayRig-generated-struct';

export { NodeLibraryVideoOverlayRigViewStruct, NodeLibraryVideoOverlayRig };

import {
  ISGNContentNode,
  ISGNGroup,
  ISGNLabel,
  ISGNNode,
  ISGNVideo,
  MediaType,
  TaskControl,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';

type CallableNode = { callFunc(funcName: string, ...args: unknown[]): unknown };
type OverlayNode = IVideoControlsOverlay & ISGNGroup & CallableNode;
type AnalyticsTaskNode = ISGNNode & CallableNode & {
  args: unknown;
  output: { delivered?: boolean } | undefined;
  control: TaskControl;
};
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { inject } from '@hs-src/hosanna-bridge-lib/decorators';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseVideoRigView } from '../video/BaseVideoRig';
import { IVideoControlsOverlay } from '../../node-library/VideoControlsOverlay';

// Big Buck Bunny as HLS — the proven web playback path (see VideoRig notes)
const BIG_BUCK_BUNNY = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';

/**
 * Demonstrates the node-library trio working together as a consumer would
 * use them — through CreateObject/callFunc/observeField only, no Hosanna
 * view composition:
 *
 * - Video node playing Big Buck Bunny
 * - VideoControlsOverlay (visual library node, raw SG primitives) observing
 *   the playhead and drawing the transport bar
 * - VendorAnalyticsTask (task library node) fired for every play/pause,
 *   with delivery results shown in the status label
 *
 * OK toggles play/pause. On web the library nodes come from the generated
 * mocks (registered in src/index.ts); on Roku the same names resolve to the
 * generated SceneGraph components.
 */
@view('NodeLibraryVideoOverlayRig')
export class NodeLibraryVideoOverlayRigView extends BaseVideoRigView {
  @inject() private timerService!: TimerService;

  private overlay: OverlayNode | undefined;
  private statusLabel: ISGNLabel | undefined;
  private eventCount = 0;

  protected override getInitialFocusId(): string {
    return 'togglePlayPauseButton';
  }

  override onMount(parent: Parameters<BaseVideoRigView['onMount']>[0], childIndex?: number): void {
    super.onMount(parent, childIndex);
    // defaultSpringboardRig auto-open presents before the springboard's own
    // initial focus settles, which can leave focus behind on the springboard.
    // Re-assert focus on the toggle button once the transition is done.
    this.timerService.setTimeout(() => {
      const button = this.getSubView('togglePlayPauseButton', true);
      if (button && !button.isInFocusChain()) {
        console.info('[NodeLibraryVideoOverlayRig] reasserting focus on togglePlayPauseButton');
        this.focusManager.setFocus(button);
      }
    }, 900);
  }

  protected override createRenderer(): ISGNGroup {
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');

    this.videoComponent = CreateObject<ISGNVideo>('roSGNode', 'Video');
    this.videoContent = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    this.videoContent.url = BIG_BUCK_BUNNY;
    this.videoComponent.content = this.videoContent;
    this.videoComponent.mediaType = MediaType.HLS;
    this.videoComponent.width = 1920;
    this.videoComponent.height = 1080;
    this.videoComponent.translation = [0, 0];
    this.videoComponent.visible = true;
    this.videoComponent.mute = true;
    group.appendChild(this.videoComponent);

    this.overlay = CreateObject<OverlayNode>('roSGNode', 'VideoControlsOverlay');
    this.overlay.translation = [320, 920];
    group.appendChild(this.overlay);
    // consumer pattern: hand the video over via callFunc, like a Roku channel would
    this.overlay.callFunc('setVideo', this.videoComponent);
    this.overlay.observeFieldScoped('lastAction', () => this.sendAnalyticsEvent());

    this.statusLabel = CreateObject<ISGNLabel>('roSGNode', 'Label');
    this.statusLabel.text = 'OK toggles play/pause — every toggle fires VendorAnalyticsTask';
    this.statusLabel.translation = [320, 870];
    group.appendChild(this.statusLabel);

    return group;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Button({
          id: 'togglePlayPauseButton',
          text: 'Play/Pause',
          onClick: () => this.overlay?.callFunc('togglePlayPause'),
        }).isInitialFocus(),
      ])
        .translation([1560, 900]),
    ];
  }

  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Play && this.overlay !== undefined) {
      this.overlay.callFunc('togglePlayPause');
      return;
    }
    super.onInputEvent(keyEvent);
  }

  private sendAnalyticsEvent() {
    if (this.overlay === undefined || this.statusLabel === undefined) {
      return;
    }
    const action = this.overlay.lastAction;
    const position = this.videoComponent?.position ?? 0;
    this.eventCount += 1;
    const eventNumber = this.eventCount;

    const task = CreateObject<AnalyticsTaskNode>('roSGNode', 'VendorAnalyticsTask');
    task.observeFieldScoped('output', () => {
      const delivered = task.output?.delivered === true;
      if (this.statusLabel) {
        this.statusLabel.text = `analytics #${eventNumber}: ${action} @ ${Math.floor(position)}s — delivered: ${delivered}`;
      }
    });
    task.args = { payload: { event: action, position: position, url: BIG_BUCK_BUNNY } };
    task.control = TaskControl.Run;

    this.statusLabel.text = `analytics #${eventNumber}: ${action} @ ${Math.floor(position)}s — sending...`;
  }
}
