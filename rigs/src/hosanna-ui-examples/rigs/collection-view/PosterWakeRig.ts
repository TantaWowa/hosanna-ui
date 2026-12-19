// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PosterWakeRig, PosterWakeRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/PosterWakeRig-generated-struct';
export { PosterWakeRig, PosterWakeRigViewStruct };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISGNGroup, ISGNPoster, SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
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
  private slideBase = '';
  private photoUrls: string[] = [];
  private photoOffset = 0;
  private idleDelayMs = 0;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private fixtureBase = '';
  private slideA?: ISGNPoster;
  private slideB?: ISGNPoster;
  private recycleOnClear = false;
  private recycled = false;
  @state private slideStatus = 'OK starts two slides';
  @state private result = 'Press OK to hibernate and wake the collection';
  @state private accent = '#8DC6FF';

  constructor() {
    super();
    const app = AppUtils.resolve<{ launchArgs?: Record<string, string> }>('app', false);
    const fixture = app?.launchArgs?.posterWakeBase;
    this.controlled = !!fixture;
    this.fixtureBase = fixture || '';
    const saverDelay = app?.launchArgs?.posterWakeScreensaverDelay;
    if (saverDelay === '1min') this.idleDelayMs = 45000;
    if (saverDelay === '5min') this.idleDelayMs = 285000;
    if (saverDelay === '10min') this.idleDelayMs = 585000;
    const base = fixture || 'https://picsum.photos';
    this.slideBase = base;
    if (fixture) this.slideBase += '-slides';
    const items = [];
    // Three pages use different ordering so recycled cells must bind new artwork.
    for (let index = 0; index < 12; index++) {
      const page = Math.floor(index / PHOTO_IDS.length);
      const id = PHOTO_IDS[(index + page) % PHOTO_IDS.length];
      const imageUrl = `${base}/id/${id}/512/608`;
      this.photoUrls.push(imageUrl);
      items.push({ id: 'photo-' + index, imageUrl });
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
        Label({ text: 'Slideshow  /  Left or Right', fontKey: '~theme.fonts.text-regular-24', width: 460, height: 42 }).translation([1130, 70]),
        Label({ text: this.slideStatus, fontKey: '~theme.fonts.text-regular-24', width: 490, height: 46 }).translation([1130, 120]),
        Label({ text: 'Down: empty rebind / Up: scroll', fontKey: '~theme.fonts.text-regular-24', width: 480, height: 42 }).translation([1130, 180]),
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
    } else if (event.isKeyPress && event.key === Key.Up) {
      const collection = this.getSubView<CollectionViewView>(COLLECTION_ID, true);
      if (collection && this.sampleTimer === undefined) {
        event.preventDefault = true;
        this.photoOffset = this.photoOffset === 0 ? 8 : 0;
        collection.scrollToRow(0, this.photoOffset, true);
        this.started = HsDate.now();
        this.sampleTimer = setTimeout(() => this.sample(), 1500);
      }
    } else if (event.isKeyPress && this.slideA && this.slideB) {
      if (event.key === Key.Down && this.slideB.loadStatus === SGImageLoadStatus.Loading) {
        event.preventDefault = true;
        this.recycleOnClear = true;
        this.showSlideStatus();
      } else if (event.key === Key.Left || event.key === Key.Right) {
        event.preventDefault = true;
        const showingB = event.key === Key.Right;
        this.slideA.opacity = showingB ? 0 : 1;
        this.slideB.opacity = showingB ? 1 : 0;
        this.showSlideStatus();
      }
    }
    super.onInputEvent(event);
  }

  // A custom renderer keeps both slides checked out across system suspend.
  private startSlideshow(): void {
    if (!this.renderer || this.slideA) return;
    this.slideA = this.nodePool.get<ISGNPoster>('Poster', { width: 152, height: 180, translation: [1620, 58] });
    this.slideB = this.nodePool.get<ISGNPoster>('Poster', { width: 152, height: 180, translation: [1620, 58], opacity: 0 });
    this.renderer.appendChild(this.slideA);
    this.renderer.appendChild(this.slideB);
    this.slideA.observeFieldScoped('uri', this.onReadySlideBindingChanged.bind(this));
    this.slideB.observeFieldScoped('uri', this.onSlideBindingChanged.bind(this));
    this.nodePool.bindPosterUri(this.slideA, this.slideBase + '/id/1015/512/608');
    this.nodePool.bindPosterUri(this.slideB, this.slideBase + '/id/1018/512/608');
  }

  private onReadySlideBindingChanged(): void {
    console.info('[PosterWake] A URI changed');
  }

  private onSlideBindingChanged(): void {
    console.info('[PosterWake] B URI changed', this.slideB?.uri ? 'bound' : 'empty');
    if (!this.recycleOnClear || !this.slideB || this.slideB.uri !== '') return;
    // Simulate a new item with no artwork while the old request is suspended.
    this.recycleOnClear = false;
    this.recycled = true;
    this.nodePool.bindPosterUri(this.slideB, '');
    console.info('[PosterWake] Rebound slide B to empty');
  }

  private showSlideStatus(): void {
    if (!this.slideA || !this.slideB) return;
    const status = this.recycled && !this.slideB.uri ? 'empty' : this.slideB.loadStatus;
    const suffix = this.recycleOnClear ? ' (armed)' : '';
    this.slideStatus = `A ${this.slideA.loadStatus}   /   B ${status}${suffix}`;
  }

  protected override onReleaseRenderer(renderer: ISGNGroup): void {
    if (this.slideB) {
      this.slideB.unobserveFieldScoped('uri');
      this.nodePool.release(this.slideB);
    }
    if (this.slideA) {
      this.slideA.unobserveFieldScoped('uri');
      this.nodePool.release(this.slideA);
    }
    this.slideA = undefined;
    this.slideB = undefined;
    this.recycleOnClear = false;
    this.recycled = false;
    super.onReleaseRenderer(renderer);
  }

  private cycle(): void {
    const collection = this.getSubView<CollectionViewView>(COLLECTION_ID, true);
    if (!collection || this.sampleTimer !== undefined) return;
    this.startSlideshow();
    collection.hibernateView();
    collection.wakeView();
    console.info('[PosterWake] Collection hibernated and woken');
    this.started = HsDate.now();
    this.sampleTimer = setTimeout(() => this.sample(), 250);
    if (this.fixtureBase && this.idleDelayMs > 0 && this.idleTimer === undefined) {
      this.idleTimer = setTimeout(() => this.startPendingBeforeStandby(), this.idleDelayMs);
    }
  }

  // Optional fixture timing: start new requests without a remote key just
  // before the configured native screensaver deadline.
  private startPendingBeforeStandby(): void {
    this.idleTimer = undefined;
    if (!this.slideB) return;
    const collectionUri = this.fixtureBase + '-late/id/1018/512/608';
    this.photoUrls[1] = collectionUri;
    const item = { id: 'photo-1', imageUrl: collectionUri };
    this.dataSource.updateItem('photos', 1, item, true);
    this.nodePool.bindPosterUri(this.slideB, this.fixtureBase + '-late-slides/id/1018/512/608');
    console.info('[PosterWake] Started late pending requests');
  }

  // Observe the native nodes only. The rig never assigns a second URI.
  private sample(): void {
    this.sampleTimer = undefined;
    const collection = this.getSubView<CollectionViewView>(COLLECTION_ID, true);
    if (!collection) return;
    let ready = 0;
    let loading = 0;
    let failed = 0;
    let mismatches = 0;
    for (let i = this.photoOffset; i < this.photoOffset + PHOTO_IDS.length; i++) {
      const cell = collection.getCellForIndex(0, i) as DynamicCell | undefined;
      const poster = cell?.viewFragment?.viewsById.photo as ISGNPoster | undefined;
      if (poster?.loadStatus === SGImageLoadStatus.Ready) {
        ready++;
        if (poster.uri !== this.photoUrls[i]) mismatches++;
      }
      if (poster?.loadStatus === SGImageLoadStatus.Loading) loading++;
      if (poster?.loadStatus === SGImageLoadStatus.Failed) failed++;
    }
    this.showSlideStatus();
    const seconds = Math.floor((HsDate.now() - this.started) / 1000);
    const complete = ready === PHOTO_IDS.length && mismatches === 0;
    const slidesReady = this.slideA?.loadStatus === SGImageLoadStatus.Ready &&
      (this.slideB?.loadStatus === SGImageLoadStatus.Ready || (this.recycled && this.slideB?.uri === ''));
    const done = (complete && slidesReady) || seconds >= 12;
    const counts = `${ready} / ${PHOTO_IDS.length} ready     /     ${loading} loading     /     ${failed} failed`;
    this.accent = complete ? '#66E3BA' : done ? '#FF937B' : '#FFD072';
    this.result = `Wake +${seconds}s     /     ${counts}`;
    if (done) {
      console.info('[PosterWake]', this.result, this.slideStatus, 'offset', this.photoOffset, 'mismatched', mismatches);
    } else {
      this.sampleTimer = setTimeout(() => this.sample(), 500);
    }
  }

  override onUnmount(): void {
    if (this.sampleTimer !== undefined) clearTimeout(this.sampleTimer);
    if (this.idleTimer !== undefined) clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
    this.sampleTimer = undefined;
    super.onUnmount();
  }
}
