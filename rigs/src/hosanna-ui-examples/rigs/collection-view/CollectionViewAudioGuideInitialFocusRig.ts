// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewAudioGuideInitialFocusRigViewStruct, CollectionViewAudioGuideInitialFocusRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewAudioGuideInitialFocusRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewAudioGuideInitialFocusRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewAudioGuideInitialFocusRig-generated-struct';
export { CollectionViewAudioGuideInitialFocusRigViewStruct, CollectionViewAudioGuideInitialFocusRig };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import type { ICollectionViewDataSourceItem, ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import type { ITextToSpeechManager } from '@hs-src/hosanna-ui/hosanna-api';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import type { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const COLLECTION_ID = 'audioGuideInitialFocusCollection';
const BUTTON_ID = 'audioGuideInitialFocusButton';

/** Public-API comparison of collection focus during mount and after mount. */
@view('CollectionViewAudioGuideInitialFocusRig')
export class CollectionViewAudioGuideInitialFocusRigView extends BaseExampleScreenView<CollectionViewAudioGuideInitialFocusRigState> {
  private dataSource = new CollectionViewDataSource([{
    id: 'audio-guide-films',
    settingsKey: 'rows.regular',
    data: { label: 'Films' },
    items: [
      {
        id: 'first-film',
        title: 'First film',
        audioGuideLabel: 'First film. 1939. 1 hour 42 minutes.',
        imageUrl: 'pkg:/assets/images/rigs/image-cache-red.png',
      },
      { id: 'second-film', title: 'Second film', imageUrl: 'pkg:/assets/images/rigs/image-cache-cyan.png' },
    ],
  } as ICollectionViewDataSourceRow<{ label: string }, ICollectionViewDataSourceItem & { title: string; imageUrl: string }>]);
  private initialCollectionFocus = true;
  private focusDuringMount = false;
  private audioGuideEnabled = true;
  private previousAudioGuideEnabled = false;

  constructor() {
    super();
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    this.initialCollectionFocus = app?.launchArgs?.audioGuideFocusMode !== 'late';
    this.focusDuringMount = app?.launchArgs?.audioGuideFocusMode === 'mount';
    this.audioGuideEnabled = app?.launchArgs?.audioGuideEnabled !== 'false';
    if (app?.launchArgs?.audioGuideRowKind === 'custom') {
      this.dataSource = new CollectionViewDataSource([{
        id: 'audio-guide-hero',
        settings: {
          rowType: 'CustomViewRow',
          customViewType: 'AudioGuideCustomRowView',
          height: 200,
        },
        data: { label: 'Hero' },
        items: [],
      }]);
    }
    const speech = AppUtils.resolve<ITextToSpeechManager>('textToSpeechManager');
    this.previousAudioGuideEnabled = speech.getEnabled();
    speech.setEnabled(this.audioGuideEnabled);
  }

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    if (this.focusDuringMount) {
      this.focusManager.setFocus(this);
    }
  }

  override onDisappear(): void {
    super.onDisappear();
    AppUtils.resolve<ITextToSpeechManager>('textToSpeechManager').setEnabled(this.previousAudioGuideEnabled);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Label({
          id: 'audioGuideInitialFocusTitle',
          text: `Collection Audio Guide: ${this.audioGuideEnabled ? 'ON' : 'OFF'}, ${this.focusDuringMount ? 'mount' : this.initialCollectionFocus ? 'navigation' : 'late'} focus`,
          width: 1700,
          height: 64,
          fontStyleKey: 'theme.fonts.heading-32',
          color: '#ffffff',
        }),
        Button({ id: BUTTON_ID, text: 'Press Down to focus the mounted collection', width: 720, height: 64 })
          .translation([0, 100])
          .isInitialFocus(!this.initialCollectionFocus)
          .nextFocusMap({ down: COLLECTION_ID }),
        CollectionView({ id: COLLECTION_ID, dataSource: this.dataSource, width: 1760, height: 700, viewportHeight: 700 })
          .translation([0, 220])
          .isInitialFocus(this.initialCollectionFocus)
          .nextFocusMap({ up: BUTTON_ID }),
      ])
        .id('audioGuideInitialFocusPanel')
        .translation([64, 96])
        .width(1760)
        .height(920),
    ];
  }
}
