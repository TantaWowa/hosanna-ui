// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SystemMessageManagerRigViewStruct, SystemMessageManagerRig } from '@hs-generated/hosanna-ui-examples/rigs/app/SystemMessageManagerRig-generated-struct';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SystemMessageManagerRigState } from '@hs-generated/hosanna-ui-examples/rigs/app/SystemMessageManagerRig-generated-struct';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
export { SystemMessageManagerRigViewStruct, SystemMessageManagerRig };

@view('SystemMessageManagerRig')
export class SystemMessageManagerRigView extends BaseExampleScreenView<SystemMessageManagerRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {

    return [
      VGroup([
        Label({ text: 'System Message Manager' }),
        Button({ text: 'Add INFO Message' }).onClick(() => {
          this.onAddMessage('INFO Message', SystemMessageLevel.Info);
        }),
        Button({ text: 'Add Warning Message' }).onClick(() => {
          this.onAddMessage('WARN Message', SystemMessageLevel.Warn);
        }),
        Button({ text: 'Add Error Message' }).onClick(() => {
          this.onAddMessage('ERROR Message', SystemMessageLevel.Error);
        }),
      ])
        .translation([50, 50])
        .itemSpacing(50)
    ];
  }

  onAddMessage(text: string, level: SystemMessageLevel) {
    HosannaAppUtils.sendSystemMessage(level, text);
  }
}
