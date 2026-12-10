// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AnimatedPosterSgRigViewStruct, AnimatedPosterSgRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/AnimatedPosterSgRig-generated-struct';
export { AnimatedPosterSgRigViewStruct, AnimatedPosterSgRig };

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import type { IFocusable } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ITickable, TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ISGNGroup, ISGNLabel } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { SGAnimatedPosterManager } from '@hs-src/hosanna-bridge-targets/common/sg/SGAnimatedPosterManager';

const PLAYER_SPRITESHEET_URI = 'pkg:/assets/images/rigs/animated-poster-player-spritesheet.png';
const PLAYER_FRAME_OFFSETS = {
  idle: [0, 0] as [number, number],
  run1: [64, 0] as [number, number],
  run2: [128, 0] as [number, number],
};

@view('AnimatedPosterSgRig')
export class AnimatedPosterSgRigView
  extends BaseExampleScreenView<ViewState>
  implements ITickable
{
  @inject() private timerService!: TimerService;

  private manager: SGAnimatedPosterManager | undefined;
  private contentGroup: ISGNGroup | undefined;
  private tickId = 'animated-poster-sg-rig';

  canReceiveFocus = true;
  compositeView = false;

  protected override createRenderer(): ISGNGroup {
    const root = this.reserveRenderer('Group') as ISGNGroup;
    root.translation = [0, 0];
    root.opacity = 1;
    root.rotation = 0;
    root.scale = [1, 1];
    root.scaleRotateCenter = [0, 0];
    root.visible = true;

    const contentGroup = root.createChild<ISGNGroup>('Group');
    this.contentGroup = contentGroup;
    contentGroup.translation = [260, 180];
    contentGroup.opacity = 1;
    contentGroup.rotation = 0;
    contentGroup.scale = [1, 1];
    contentGroup.scaleRotateCenter = [0, 0];
    contentGroup.visible = true;

    const title = contentGroup.createChild<ISGNLabel>('Label');
    title.text = 'SGAnimatedPosterManager';
    title.color = '#ffffff';
    title.width = 720;
    title.height = 52;
    title.translation = [0, 0];
    title.opacity = 1;
    title.rotation = 0;
    title.scale = [1, 1];
    title.scaleRotateCenter = [0, 0];
    title.visible = true;

    const animatedPosterGroup = contentGroup.createChild<ISGNGroup>('Group');
    animatedPosterGroup.translation = [0, 100];
    animatedPosterGroup.opacity = 1;
    animatedPosterGroup.rotation = 0;
    animatedPosterGroup.scale = [1, 1];
    animatedPosterGroup.scaleRotateCenter = [0, 0];
    animatedPosterGroup.visible = true;

    this.manager = new SGAnimatedPosterManager(animatedPosterGroup);
    this.manager.configure({
      spriteSheetUri: PLAYER_SPRITESHEET_URI,
      frameOffsets: [
        PLAYER_FRAME_OFFSETS.idle,
        PLAYER_FRAME_OFFSETS.run1,
        PLAYER_FRAME_OFFSETS.run2,
      ],
      width: 64,
      height: 80,
      frameDurationMs: 120,
      loopMode: 'loop',
      isPlaying: true,
    });

    return root;
  }

  protected override onReleaseRenderer(_renderer: ISGNGroup): void {
    this.manager?.dispose();
    this.manager = undefined;
    if (this.contentGroup) {
      _renderer.removeChild(this.contentGroup);
    }
    this.contentGroup = undefined;
  }

  protected override onViewPhaseChange(phase: ViewPhase): void {
    super.onViewPhaseChange(phase);
    if (phase === ViewPhase.Mounted) {
      this.tickId = this.id || this.tickId;
      this.timerService.registerTickable(this, this.tickId);
      this.focusManager.setFocus(this as unknown as IFocusable, true);
    } else if (phase === ViewPhase.Unmounted) {
      this.timerService.unregisterTickable(this, this.tickId);
    }
  }

  _tick(delta: number): void {
    this.manager?.tick(delta);
  }
}
