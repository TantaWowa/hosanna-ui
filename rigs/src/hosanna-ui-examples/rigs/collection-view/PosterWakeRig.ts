// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PosterWakeRig, PosterWakeRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/PosterWakeRig-generated-struct';
export { PosterWakeRig, PosterWakeRigViewStruct };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISGNPoster, SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { CollectionView, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import type { DynamicCell } from '@hs-src/hosanna-list/DynamicCell';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const COLLECTION_ID = 'posterWakeCollection';
const PHOTO_IDS = ['1015', '1018', '1039', '1016'];

@view('PosterWakeRig')
export class PosterWakeRigView extends BaseExampleScreenView<ViewState> {
  private dataSource = new CollectionViewDataSource([]);
  private sampleTimer: ReturnType<typeof setTimeout> | undefined;
  private started = 0;
  private controlled = false;
  @state private result = 'Press OK to hibernate and wake the collection';
  @state private accent = '#8DC6FF';

  constructor() {
    super();
    const app = AppUtils.resolve<{ launchArgs?: Record<string, string> }>('app', false);
    const fixture = app?.launchArgs?.posterWakeBase;
    this.controlled = !!fixture;
    const base = fixture || 'https://picsum.photos';
    const items = [];
    for (const id of PHOTO_IDS) {
      items.push({ id, imageUrl: `${base}/id/${id}/512/608` });
    }
    this.dataSource.appendRows([{ id: 'photos', settingsKey: 'rows.posterWake', data: {}, items }]);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ width: 1920, height: 1080, color: '#0D1626' }),
        Label({ text: 'HOSANNA UI    /    COLLECTION VIEW', fontKey: '~theme.fonts.text-regular-24', color: '#8DC6FF', width: 1200, height: 44 }).translation([108, 64]),
        Label({ text: 'Poster loading after wake', fontKey: '~theme.fonts.heading-40', color: '#FFFFFF', width: 1650, height: 72 }).translation([106, 116]),
        Label({
          text: this.controlled ? 'Controlled test   /   The server holds the first request for photo 2.' : 'Press OK while photos are loading to test a retained row.',
          fontKey: '~theme.fonts.text-regular-28', color: '#BBCDE1', width: 1700, height: 52,
        }).translation([108, 196]),
        Group([
          CollectionView({ id: COLLECTION_ID, dataSource: this.dataSource, width: 1780, height: 540, viewportHeight: 540 })
            .canReceiveFocus(false),
        ]).size(1780, 540).translation([88, 270]),
        Rectangle({ width: 1704, height: 2, color: '#354860' }).translation([108, 838]),
        Label({ id: 'posterWakeResult', text: this.result, fontKey: '~theme.fonts.heading-32', color: this.accent, width: 1700, height: 62 }).translation([108, 864]),
        Label({ text: 'Source   /   Lorem Picsum     /     Native Poster load status', fontKey: '~theme.fonts.text-regular-24', color: '#90A8C3', width: 1700, height: 42 }).translation([108, 946]),
      ]).id('posterWakePanel').size(1920, 1080).canReceiveFocus(true).isInitialFocus()
        .onInputEvent(event => this.onInputEvent(event)),
    ];
  }

  override onInputEvent(event: HsInputEvent): void {
    if (event.isKeyPress && event.key === Key.Ok) {
      event.preventDefault = true;
      this.cycle();
    }
    super.onInputEvent(event);
  }

  private cycle(): void {
    const collection = this.getSubView<CollectionViewView>(COLLECTION_ID, true);
    if (!collection || this.sampleTimer !== undefined) return;
    collection.hibernateView();
    collection.wakeView();
    console.info('[PosterWake] Collection hibernated and woken');
    this.started = HsDate.now();
    this.sampleTimer = setTimeout(() => this.sample(), 250);
  }

  // Observe the native nodes only. The rig never assigns a second URI.
  private sample(): void {
    this.sampleTimer = undefined;
    const collection = this.getSubView<CollectionViewView>(COLLECTION_ID, true);
    if (!collection) return;
    let ready = 0;
    let loading = 0;
    let failed = 0;
    for (let i = 0; i < PHOTO_IDS.length; i++) {
      const cell = collection.getCellForIndex(0, i) as DynamicCell | undefined;
      const poster = cell?.viewFragment?.viewsById.photo as ISGNPoster | undefined;
      if (poster?.loadStatus === SGImageLoadStatus.Ready) ready++;
      if (poster?.loadStatus === SGImageLoadStatus.Loading) loading++;
      if (poster?.loadStatus === SGImageLoadStatus.Failed) failed++;
    }
    const seconds = Math.floor((HsDate.now() - this.started) / 1000);
    const complete = ready === PHOTO_IDS.length;
    const done = complete || seconds >= 12;
    const counts = `${ready} / ${PHOTO_IDS.length} ready     /     ${loading} loading     /     ${failed} failed`;
    this.accent = complete ? '#66E3BA' : done ? '#FF937B' : '#FFD072';
    this.result = `Wake +${seconds}s     /     ${counts}`;
    if (done) {
      console.info('[PosterWake]', this.result);
    } else {
      this.sampleTimer = setTimeout(() => this.sample(), 500);
    }
  }

  override onUnmount(): void {
    if (this.sampleTimer !== undefined) clearTimeout(this.sampleTimer);
    this.sampleTimer = undefined;
    super.onUnmount();
  }
}
