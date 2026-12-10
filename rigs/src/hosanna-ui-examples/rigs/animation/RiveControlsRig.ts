// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { RiveControlsRigViewStruct, RiveControlsRig } from '@hs-generated/hosanna-ui-examples/rigs/animation/RiveControlsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { RiveControlsRigState } from '@hs-generated/hosanna-ui-examples/rigs/animation/RiveControlsRig-generated-struct';
export { RiveControlsRigViewStruct, RiveControlsRig };

import {
  inject,
  injectBuildConfig,
} from '@hs-src/hosanna-bridge-core/decorators';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { RiveManager } from '@hs-src/hosanna-ui/lib/rive/RiveManager';
import {
  EnsureRiveFileArgs,
  PreparedRiveFile,
  RiveLoopMode,
} from '@hs-src/hosanna-ui/lib/rive/RiveTypes';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import {
  RiveAnimation,
  RiveAnimationView,
} from '@hs-src/hosanna-ui/views/primitives/RiveAnimation';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { getLocalContentServerUrl } from '../../lib/LocalContentServer';
import {
  SliderControl,
  SliderValueChangeEvent,
} from '../../controls/SliderControl';

const SCRUB_LEFT = 180;
const SCRUB_WIDTH = 1120;

export interface RiveSampleDefinition {
  id: string;
  label: string;
  relativePath: string;
  artboardName: string;
  animationName: string;
  scale: number;
  version: string;
}

export const RIVE_SAMPLE_DEFINITIONS: RiveSampleDefinition[] = [
  {
    id: 'official-volume-bars',
    label: 'Volume bars',
    relativePath: 'rive/official-volume-bars/volume_bars.riv',
    artboardName: 'Bars',
    animationName: 'Example',
    scale: 8,
    version: '7.0',
  },
  {
    id: 'official-color-morph',
    label: 'Animated colors',
    relativePath: 'rive/official-color-morph/solid_affects_has_changed.riv',
    artboardName: 'child',
    animationName: 'Timeline 1',
    scale: 1,
    version: '7.0',
  },
];

@view('RiveControlsRig')
export class RiveControlsRigView extends BaseExampleScreenView<RiveControlsRigState> {
  @inject() private riveManager!: RiveManager;
  @inject() private timerService!: TimerService;
  @injectBuildConfig('serverIp') private serverIp?: string;

  @state file?: PreparedRiveFile;
  @state status = 'Reading the raw Rive binary…';
  @state progress = 0;
  @state loopMode: RiveLoopMode = 'loop';
  @state selectedSampleIndex = 0;

  private progressTimer = 0;
  private loadRequestId = 0;

  override onAppear(): void {
    super.onAppear();
    this.selectSample(this.selectedSampleIndex);
    this.progressTimer = this.timerService.setInterval(() => this.refreshProgress(), 80);
  }

  override onDisappear(): void {
    if (this.progressTimer !== 0) {
      this.timerService.clearInterval(this.progressTimer);
      this.progressTimer = 0;
    }
    super.onDisappear();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const sample = this.selectedSample();
    const placement = this.getPlayerPlacement(sample);
    return [
      Group([
        this.file
          ? RiveAnimation({
              id: 'rivePlayer',
              file: this.file,
              animationName: sample.animationName,
              loopMode: this.loopMode,
              autoPlay: true,
              maxFps: 60,
              width: this.file.artboard.width,
              height: this.file.artboard.height,
            }).translation(placement.translation).scale([sample.scale, sample.scale])
          : Rectangle({ color: '#021622', width: 1920, height: 1080 }),
        Rectangle({
          color: '#03131ddd',
          width: 1520,
          height: 405,
          translation: [120, 630],
        }),
        VGroup([
          Label({
            text: `Raw Rive binary controls • ${sample.label}`,
            fontKey: 'LargeBold,40',
            width: 1200,
            height: 54,
          }),
          HGroup(
            RIVE_SAMPLE_DEFINITIONS.map((definition, index) =>
              this.sampleButton(definition, index)
            )
          ).itemSpacing(14),
          Label({
            id: 'riveScrubProgress',
            text: `${this.status}  •  ${Math.round(this.progress * 100)}%  •  ${this.loopMode}`,
            color: '#bfeef1',
            fontKey: 'Medium,22',
            width: 1200,
            height: 36,
          }),
          HGroup([
            this.controlButton('Play', () => this.player()?.play()),
            this.controlButton('Pause', () => this.player()?.pause()),
            this.controlButton('Restart', () => this.player()?.restart()),
            this.controlButton('Once', () => this.setLoopMode('once')),
            this.controlButton('Loop', () => this.setLoopMode('loop')),
            this.controlButton('Ping-pong', () => this.setLoopMode('ping-pong')),
            this.controlButton('Middle 50%', () => this.playMiddleRange()),
          ]).itemSpacing(14),
          SliderControl({
            id: 'riveScrubber',
            value: this.progress,
            min: 0,
            max: 1,
            stepSize: 0.025,
            text: '◀ / ▶ OR DRAG TO SCRUB',
            width: SCRUB_WIDTH,
            height: 54,
          }).onValueChange((event) => this.handleSliderValueChange(event)),
        ])
          .translation([SCRUB_LEFT, 650])
          .itemSpacing(14),
      ]),
    ];
  }

  private controlButton(text: string, onClick: () => void): ViewStruct<ViewState> {
    return Button({
      text,
      styleKey: 'controls.Button.primary',
      width: text === 'Middle 50%' ? 180 : 142,
      height: 48,
    }).onClick(onClick);
  }

  private sampleButton(
    sample: RiveSampleDefinition,
    index: number
  ): ViewStruct<ViewState> {
    let button = Button({
      text: `${index === this.selectedSampleIndex ? '●' : '○'} ${sample.label}`,
      styleKey: 'controls.Button.primary',
      width: 235,
      height: 48,
    }).onClick(() => this.selectSample(index));
    if (index === 0) button = button.isInitialFocus();
    return button;
  }

  private selectSample(index: number): void {
    const sample = RIVE_SAMPLE_DEFINITIONS[index];
    if (!sample) return;
    const requestId = ++this.loadRequestId;
    this.player()?.pause();
    this.selectedSampleIndex = index;
    this.file = undefined;
    this.progress = 0;
    this.status = `Reading ${sample.label} from the raw Rive binary…`;
    let fileArgs: EnsureRiveFileArgs;
    try {
      fileArgs = getRiveSampleFileArgs(sample, this.serverIp);
    } catch (error) {
      this.status = `Rive file failed: ${formatError(error)}`;
      return;
    }
    this.riveManager
      .ensureFile(fileArgs)
      .then((file) => {
        if (requestId !== this.loadRequestId) return;
        this.file = file;
        this.status = describeRiveFile(file, sample.animationName);
      })
      .catch((error) => {
        if (requestId !== this.loadRequestId) return;
        this.status = `Rive file failed: ${formatError(error)}`;
      });
  }

  private selectedSample(): RiveSampleDefinition {
    return RIVE_SAMPLE_DEFINITIONS[this.selectedSampleIndex] || RIVE_SAMPLE_DEFINITIONS[0];
  }

  private getPlayerPlacement(
    sample: RiveSampleDefinition
  ): { translation: [number, number] } {
    const width = (this.file?.artboard.width || 0) * sample.scale;
    const height = (this.file?.artboard.height || 0) * sample.scale;
    return {
      translation: [960 - width / 2, 315 - height / 2],
    };
  }

  private setLoopMode(loopMode: RiveLoopMode): void {
    this.loopMode = loopMode;
    this.player()?.restart();
  }

  private playMiddleRange(): void {
    if (!this.file) return;
    const sample = this.selectedSample();
    for (const animation of this.file.artboard.animations) {
      if (animation.name !== sample.animationName) continue;
      const span = animation.endFrame - animation.startFrame;
      this.player()?.playBetweenFrames(
        animation.startFrame + span * 0.25,
        animation.startFrame + span * 0.75
      );
      return;
    }
  }

  private handleSliderValueChange(event: SliderValueChangeEvent): void {
    this.scrubTo(event.value);
  }

  private scrubTo(progress: number): void {
    this.progress = Math.max(0, Math.min(progress, 1));
    const player = this.player();
    player?.pause();
    player?.setProgress(this.progress);
  }

  private refreshProgress(): void {
    const player = this.player();
    if (player) this.progress = player.getProgress();
  }

  private player(): RiveAnimationView | undefined {
    return this.getSubView<RiveAnimationView>('rivePlayer');
  }

}

export function getRiveSampleFileArgs(
  sample: RiveSampleDefinition,
  serverIp: string | undefined
): EnsureRiveFileArgs {
  return {
    fileId: sample.id,
    fileUrl: getLocalContentServerUrl(serverIp, sample.relativePath),
    fileName: sample.relativePath.split('/').pop(),
    version: sample.version,
    artboardName: sample.artboardName,
  };
}

function describeRiveFile(file: PreparedRiveFile, animationName: string): string {
  let solidColorCount = 0;
  let animatedColorTrackCount = 0;
  for (const object of file.artboard.objects) {
    if (object.typeName === 'SolidColor') solidColorCount++;
  }
  for (const animation of file.artboard.animations) {
    if (animation.name !== animationName) continue;
    for (const track of animation.tracks) {
      if (track.propertyKey === 37) animatedColorTrackCount++;
    }
  }
  const bakedImageDescription =
    file.compatibility.imageCount > 0
      ? ` • ${file.compatibility.imageCount} baked image shapes cached`
      : '';
  const textDescription =
    file.compatibility.textCount > 0
      ? ` • ${file.compatibility.textCount} text drawable`
      : '';
  return (
    `Raw .riv ready${bakedImageDescription}${textDescription} • ${solidColorCount} solid colors • ` +
    `${animatedColorTrackCount} animated color tracks`
  );
}

function formatError(error: unknown): string {
  if (error && typeof error === 'object' && 'manifest' in error) {
    const manifest = (error as {
      manifest?: {
        assets?: Record<string, { error?: string; status?: number } | undefined>;
      };
    }).manifest;
    const asset = manifest?.assets?.rive || manifest?.assets?.bundle;
    if (asset?.error) {
      return `${asset.error}${asset.status === undefined ? '' : ` (${asset.status})`}`;
    }
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}
