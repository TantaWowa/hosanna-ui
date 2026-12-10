// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AnimatedPosterRigViewStruct, AnimatedPosterRig } from '@hs-generated/hosanna-ui-examples/rigs/views/AnimatedPosterRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AnimatedPosterRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/AnimatedPosterRig-generated-struct';
export { AnimatedPosterRigViewStruct, AnimatedPosterRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { AnimatedPoster } from '@hs-src/hosanna-ui/views/primitives/AnimatedPoster';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const PLAYER_SPRITESHEET_URI = 'pkg:/assets/images/rigs/animated-poster-player-spritesheet.png';
const PLAYER_FRAME_OFFSETS = {
  idle: [0, 0] as [number, number],
  run1: [64, 0] as [number, number],
  run2: [128, 0] as [number, number],
  jump: [192, 0] as [number, number],
  fall: [256, 0] as [number, number],
  dead: [320, 0] as [number, number],
};

@view('AnimatedPosterRig')
export class AnimatedPosterRigView extends BaseExampleScreenView<AnimatedPosterRigState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'AnimatedPoster Hosanna View',
          color: '#ffffff',
          width: 720,
          height: 52,
        }),
        HGroup([
          this.playerAnimation('Loop', 'loop', [
            PLAYER_FRAME_OFFSETS.idle,
            PLAYER_FRAME_OFFSETS.run1,
            PLAYER_FRAME_OFFSETS.run2,
          ]),
          this.playerAnimation('Ping-pong', 'ping-pong', [
            PLAYER_FRAME_OFFSETS.jump,
            PLAYER_FRAME_OFFSETS.fall,
            PLAYER_FRAME_OFFSETS.jump,
          ]),
          this.playerAnimation('Once', 'once', [
            PLAYER_FRAME_OFFSETS.idle,
            PLAYER_FRAME_OFFSETS.jump,
            PLAYER_FRAME_OFFSETS.dead,
          ]),
        ]).itemSpacing(96),
      ])
        .translation([220, 180])
        .itemSpacing(40),
    ];
  }

  private playerAnimation(
    label: string,
    loopMode: 'once' | 'loop' | 'ping-pong',
    frameOffsets: [number, number][]
  ): ViewStruct<ViewState> {
    return VGroup([
      AnimatedPoster({
        spriteSheetUri: PLAYER_SPRITESHEET_URI,
        frameOffsets,
        frameDurationMs: 140,
        loopMode,
        isPlaying: true,
        width: 64,
        height: 80,
      }),
      Label({
        text: label,
        color: '#d9f6ff',
        width: 180,
        height: 42,
      }),
    ]).itemSpacing(16);
  }
}
