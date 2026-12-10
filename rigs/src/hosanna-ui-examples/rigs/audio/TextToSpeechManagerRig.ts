// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TextToSpeechManagerRigViewStruct, TextToSpeechManagerRig } from '@hs-generated/hosanna-ui-examples/rigs/audio/TextToSpeechManagerRig-generated-struct';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { TextToSpeechManagerRigState } from '@hs-generated/hosanna-ui-examples/rigs/audio/TextToSpeechManagerRig-generated-struct';
export { TextToSpeechManagerRigViewStruct, TextToSpeechManagerRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISystemDeviceInfoEventData, ISystemEvent, ITextToSpeechManager, SystemEventType } from '@hs-src/hosanna-ui/hosanna-api';
import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { TextInput } from '@hs-src/hosanna-ui/views/controls/TextInput';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';


@view('TextToSpeechManagerRig')
export class TextToSpeechManagerRigView extends BaseExampleScreenView<TextToSpeechManagerRigState> {

  @inject() private textToSpeechManager!: ITextToSpeechManager;
  @inject() private hosannaDevice!: IHosannaDevice;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      HGroup([

        VGroup([
          Label({
            width: 1000,
            text: 'TextToSpeechManager Rig',
          }),
          Spacer({ height: 20 }),


          TextInput({
            width: 1000,
            height: 50,
            text: '',
            placeholderText: 'Default error hint',
            inputErrorHint: 'Default error hint. Field is required.',
          })
            .onTextChange((event) => {
              if (event.text.length === 0) {
                event.view.setViewStatus(ViewStatus.Error);
              }
            })
            .audioGuideItem({
              text: 'Open dialog Input Field. Press OK to open the dialog.',
              flushPrevious: true,
              priority: 10
            }),

          TextInput({
            width: 1000,
            height: 50,
            text: '',
            placeholderText: 'Dynamic error hint',
          })
            .onTextChange((event) => {
              if (event.text.length === 0) {
                event.view.setViewStatus(ViewStatus.Error, 'Dynamic error hint. Field is required.');
              }
            })
            .audioGuideItem({
              text: 'Open dialog Input Field. Press OK to open the dialog.',
              flushPrevious: true,
              priority: 10
            }),

          Button({
            width: 1000,
            text: 'Toggle speech',
          })
            .onClick(() => {
              console.info('toggling speech on off');
              this.textToSpeechManager.setEnabled(!this.textToSpeechManager.getEnabled());
            })
            .isInitialFocus(),
          Button({
            width: 1000,
            text: 'Emulate system level audio on/off',
          })
            .onClick(() => {
              console.info('Emulating system level audio on/off');
              const enabled = !this.textToSpeechManager.getEnabled();
              //emulate the event that would have come through main.brs
              const event: ISystemEvent<ISystemDeviceInfoEventData> = {
                type: SystemEventType.RoDeviceInfoEvent,
                data: {
                  textToSpeechEnabled: enabled,
                }
              }
              HosannaAppUtils.getApp().onSystemEvent(event);
            }),
          Button({
            width: 1000,
            text: 'Say Hello',
          }),
          Button({
            width: 1000,
            text: 'Custom audio guide item'
          }).audioGuideItem({
            text: 'This is a custom audio guide item',
          }),
          Button({
            width: 1000,
            text: 'Says long, priority 1 text when focused'
          })
            .audioGuideItem({
              text: 'This is a long priority 1 text that will not be replaced with item 0 items, even if flush is called.',
              flushPrevious: true,
              priority: 1
            }),
          Button({
            width: 1000,
            text: 'Flush Speech'
          })
            .onClick(() => {
              this.textToSpeechManager.flush();
              console.info("Speech flushed.");
            }),

          Button({
            width: 1000,
            text: 'Silence Background (2s)'
          })
            .onClick(() => {
              const duration = this.textToSpeechManager.silenceBackground(2000);
              console.info("Silenced background sound for:", duration, "ms");
            }),
        ]).itemSpacing(30),

        //Priority 5
        VGroup([
          Label({
            text: 'Priority: 5'
          }),
          Spacer({ height: 20 }),
          Button({
            text: 'Focus to flush',
          }).audioGuideItem({
            text: 'Flushing priority 5',
            flushPrevious: true,
            priority: 5,
          }),
          Button({
            text: 'X - Flush',
          }).audioGuideItem({
            text: 'X - Should flush - going to talk longer to give time to test if other items are queued correctly',
            priority: 5,
          }),
          Button({
            text: 'Y',
          }).audioGuideItem({
            text: 'Y - will speak without flushing',
            flushPrevious: false,
            priority: 5,
          }),
          Button({
            text: 'Z',
          }).audioGuideItem({
            text: 'Z - will speak without flushing',
            flushPrevious: false,
            priority: 5,
          }),
        ]).itemSpacing(30),

        //Default priority
        VGroup([
          Label({
            text: 'Priority 10(default))'
          }),
          Spacer({ height: 20 }),
          Button({
            text: 'Focus to flush',
          }),
          Button({
            text: 'A',
          }).audioGuideItem({
            text: 'A - should not flush. Saying some longer text - speaking for a moment',
            flushPrevious: false,
          }),
          Button({
            text: 'B - Flush',
          }).audioGuideItem({
            text: 'B - Saying some longer text - speaking for a moment',
            flushPrevious: true,
          }),
          Button({
            text: 'C',
          }).audioGuideItem({
            text: 'C - Should not flush. Saying some longer text - speaking for a moment',
            flushPrevious: false,
          }),
        ]).itemSpacing(30),

      ]).itemSpacing(30)
    ];
  }

}
