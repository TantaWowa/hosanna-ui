// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MissingFragmentStyleRigViewStruct, MissingFragmentStyleRig, MissingFragmentStyleRigState } from '@hs-generated/hosanna-ui-examples/rigs/styles/MissingFragmentStyleRig-generated-struct';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
export { MissingFragmentStyleRigViewStruct, MissingFragmentStyleRig };

@view('MissingFragmentStyleRig')
export class MissingFragmentStyleRigView extends BaseExampleScreenView<MissingFragmentStyleRigState> {
  @inject() private viewFragmentProvider!: IViewFragmentProvider;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Missing Style Test' }),
        Button({ text: 'Test Missing Cell Style' }).onClick(() => {
          this.testMissingCellStyle();
        }),
        Button({ text: 'Test Missing Row Style' }).onClick(() => {
          this.testMissingRowStyle();
        }),
        Label({ text: 'Check SystemMessageManager for results' }),
      ])
        .translation([50, 50])
        .itemSpacing(50)
    ];
  }

  testMissingCellStyle() {
    const fragment = this.viewFragmentProvider.getViewFragmentByStyleKey('cells.someNonExistentStyle');
    this.logTestMessage(`Fragment created with ${fragment!.styleKey} fallback`);
  }

  testMissingRowStyle() {
    const fakeRow: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [],
      // eslint-disable-next-line @hosanna-eslint/app-config-style-key-valid
      settingsKey: 'rows.missingRowStyle'
    };
    this.appConfig.resolveRowStyle(fakeRow);
    this.logTestMessage('Row test done - check SystemMessageManager');
  }

  private logTestMessage(message: string) {
    HosannaAppUtils.sendSystemMessage(SystemMessageLevel.Info, `${message}`);
  }
}
