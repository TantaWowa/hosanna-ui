// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { RiveAnimationViewStruct, RiveAnimation } from '@hs-generated/hosanna-ui/views/primitives/RiveAnimation-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { RiveAnimationState } from '@hs-generated/hosanna-ui/views/primitives/RiveAnimation-generated-struct';
export { RiveAnimationViewStruct, RiveAnimation };

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ITickable, TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '../../lib/decorators';
import { PreparedRiveFile, RiveLoopMode } from '../../lib/rive/RiveTypes';
import { SGRiveAnimator } from '../../lib/rive/SGRiveAnimator';
import { ViewPhase } from '../../lib/renderer-api';
import { BaseView } from '../lib/BaseView';

@view('RiveAnimation')
export class RiveAnimationView<T extends RiveAnimationState = RiveAnimationState>
  extends BaseView<T, ISGNGroup>
  implements ITickable
{
  @inject({ eager: true }) private timerService!: TimerService;

  @state file?: PreparedRiveFile;
  @state animationName = '';
  @state loopMode: RiveLoopMode = 'loop';
  @state autoPlay = true;
  @state maxFps = 60;

  canReceiveFocus = false;
  compositeView = false;

  private animator: SGRiveAnimator | undefined;
  private tickId = '';
  private configuredFilePath = '';
  private configuredArtboard = '';
  private configuredAnimation = '';

  protected override createRenderer(): ISGNGroup {
    const group = this.reserveRenderer('Group') as ISGNGroup;
    this.animator = new SGRiveAnimator(group);
    return group;
  }

  protected override onReleaseRenderer(_renderer: ISGNGroup): void {
    this.animator?.dispose();
    this.animator = undefined;
    this.configuredFilePath = '';
    this.configuredArtboard = '';
    this.configuredAnimation = '';
  }

  protected override onViewPhaseChange(phase: ViewPhase): void {
    super.onViewPhaseChange(phase);
    if (phase === ViewPhase.Mounted) {
      this.tickId = this.id || this._hid || 'rive-animation';
      this.timerService.registerTickable(this, this.tickId);
    } else if (phase === ViewPhase.Unmounted && this.tickId !== '') {
      this.timerService.unregisterTickable(this, this.tickId);
      this.tickId = '';
    }
  }

  render(changes: Partial<T>): void {
    super.render(changes);
    if (!this.file || !this.animationName || !this.animator) return;
    this.animator.maxFps = this.maxFps;
    if (
      this.configuredFilePath !== this.file.filePath ||
      this.configuredArtboard !== this.file.artboard.name ||
      this.configuredAnimation !== this.animationName ||
      changes.loopMode !== undefined
    ) {
      this.animator.configure(this.file, this.animationName, this.loopMode);
      this.configuredFilePath = this.file.filePath;
      this.configuredArtboard = this.file.artboard.name;
      this.configuredAnimation = this.animationName;
      if (this.autoPlay) this.animator.play();
    }
  }

  play(): void {
    this.animator?.play();
  }

  pause(): void {
    this.animator?.pause();
  }

  stop(): void {
    this.animator?.stop();
  }

  restart(): void {
    this.animator?.restart();
  }

  setProgress(progress: number): void {
    this.animator?.setProgress(progress);
  }

  getProgress(): number {
    return this.animator?.getProgress() || 0;
  }

  getFrame(): number {
    return this.animator?.getFrame() || 0;
  }

  setFrame(frame: number): void {
    this.animator?.setFrame(frame);
  }

  moveToProgress(progress: number, durationMs = 500): void {
    this.animator?.moveToProgress(progress, durationMs);
  }

  moveToFrame(frame: number, durationMs = 500): void {
    this.animator?.moveToFrame(frame, durationMs);
  }

  playBetween(startProgress: number, endProgress: number): void {
    this.animator?.playBetween(startProgress, endProgress);
  }

  playBetweenFrames(startFrame: number, endFrame: number): void {
    this.animator?.playBetweenFrames(startFrame, endFrame);
  }

  resetRange(): void {
    this.animator?.resetRange();
  }

  _tick(delta: number): void {
    this.animator?.tick(delta);
  }
}
