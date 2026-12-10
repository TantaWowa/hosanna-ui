// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { AnimatedPosterViewStruct, AnimatedPoster } from '@hs-generated/hosanna-ui/views/primitives/AnimatedPoster-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { AnimatedPosterState } from '@hs-generated/hosanna-ui/views/primitives/AnimatedPoster-generated-struct';
export { AnimatedPosterViewStruct, AnimatedPoster };

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ITickable, TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { ViewPhase } from '../../lib/renderer-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import {
  AnimatedPosterFrameOffset,
  AnimatedPosterLoopMode,
  SGAnimatedPosterManager,
} from '@hs-src/hosanna-bridge-targets/common/sg/SGAnimatedPosterManager';

@view('AnimatedPoster')
export class AnimatedPosterView<T extends AnimatedPosterState = AnimatedPosterState>
  extends BaseView<T, ISGNGroup>
  implements ITickable
{
  @inject({ eager: true }) private timerService!: TimerService;

  @state spriteSheetUri = '';
  @state frameOffsets: AnimatedPosterFrameOffset[] = [];
  @state frameDurationMs = 100;
  @state loopMode: AnimatedPosterLoopMode = 'loop';
  @state isPlaying = true;

  canReceiveFocus = false;
  compositeView = false;

  private manager: SGAnimatedPosterManager | undefined;
  private tickId = '';

  protected override createRenderer(): ISGNGroup {
    const group = this.reserveRenderer('Group') as ISGNGroup;
    this.manager = new SGAnimatedPosterManager(group);
    return group;
  }

  protected override onReleaseRenderer(_renderer: ISGNGroup): void {
    this.manager?.dispose();
    this.manager = undefined;
  }

  protected override onViewPhaseChange(phase: ViewPhase): void {
    super.onViewPhaseChange(phase);
    if (phase === ViewPhase.Mounted) {
      this.tickId = this.id || this._hid || 'animated-poster';
      this.timerService.registerTickable(this, this.tickId);
    } else if (phase === ViewPhase.Unmounted && this.tickId !== '') {
      this.timerService.unregisterTickable(this, this.tickId);
      this.tickId = '';
    }
  }

  render(changes: Partial<T>): void {
    super.render(changes);
    this.manager?.configure({
      spriteSheetUri: this.spriteSheetUri,
      frameOffsets: this.frameOffsets,
      width: this.width,
      height: this.height,
      frameDurationMs: this.frameDurationMs,
      loopMode: this.loopMode,
      isPlaying: this.isPlaying,
    });
  }

  _tick(delta: number): void {
    this.manager?.tick(delta);
  }
}
