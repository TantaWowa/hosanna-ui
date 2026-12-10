// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AudioGuideRigViewStruct, AudioGuideRig } from '@hs-generated/hosanna-ui-examples/rigs/audio/AudioGuideRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AudioGuideRigState } from '@hs-generated/hosanna-ui-examples/rigs/audio/AudioGuideRig-generated-struct';
export { AudioGuideRigViewStruct, AudioGuideRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { IROAudioGuide } from '@hs-src/hosanna-bridge-core/brs-api';


@view('AudioGuideRig')
export class AudioGuideRigView extends BaseExampleScreenView<AudioGuideRigState> {

  private audioGuide = CreateObject<IROAudioGuide>('roAudioGuide');

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({ text: 'Rig for testing roAudioGuide functions', translation: [100, 50] }),

      VGroup([
        Button({ text: 'Say Hello' })
          .isInitialFocus()
          .translation([100, 200]),
        Button({ text: 'Flushing previous speech', width: 400 })
          .translation([100, 300]),

        Button({ text: 'Does not repeat Hello', width: 400 })
          .translation([100, 400]),
        Button({ text: 'Flush Speech' })
          .translation([100, 300])
          .onClick(() => {
            this.audioGuide.Flush();
            console.info("Speech flushed.");
          }),

        Button({ text: 'Silence Background (2s)', width: 400 })
          .translation([100, 400])
          .onClick(() => {
            const duration = this.audioGuide.Silence(2000);
            console.info("Silenced background sound for:", duration, "ms");
          }),
      ])
        .translation([100, 100])
    ];
  }

}