// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ImageCacherRigViewStruct, ImageCacherRig } from '@hs-generated/hosanna-ui-examples/rigs/async/ImageCacherRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ImageCacherRigState } from '@hs-generated/hosanna-ui-examples/rigs/async/ImageCacherRig-generated-struct';
export { ImageCacherRigViewStruct, ImageCacherRig };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ImageCacheSession, ImageCacher } from '@hs-src/hosanna-ui/lib/images/ImageCacher';
import { getImageCachePathForItem } from '@hs-src/hosanna-ui/lib/images/ImageCachePathUtils';
import { ImageCacheEntry, ImageCacheIndexResult } from '@hs-src/hosanna-ui/lib/images/ImageCacherTypes';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { createCloudflarePlaylistPosterItems } from '../video/cloudflarePlaylistAssets';

interface ImageCacherRigItem {
  id: string;
  title: string;
  images: {
    poster: string;
  };
}

const IMAGE_CACHER_RIG_ITEMS: ImageCacherRigItem[] = createCloudflarePlaylistPosterItems();

const IMAGE_CACHER_RIG_PRELOAD_AHEAD_OPTIONS = [1, 2, 3, 5];

@view('ImageCacherRig')
export class ImageCacherRigView extends BaseExampleScreenView<ImageCacherRigState> {
  @state selectedIndex = 0;
  @state status = 'Idle';
  @state imageUri = '';
  @state currentTitle = '';
  @state currentState = 'idle';
  @state currentId = '';
  @state sourceUrl = '';
  @state expectedPath = '';
  @state storagePath = '';
  @state posterUri = '';
  @state summary = 'No cache request yet';
  @state preloadAhead = 2;
  @state wrapAroundPreload = true;

  private session?: ImageCacheSession<ImageCacherRigItem>;
  private cacheRequestToken = 0;

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    this.configureSession();
    this.setFocusedSubview('imageCacherNext');
    this.setIndex(0);
  }

  override onUnmount(): void {
    this.session?.dispose();
    this.session = undefined;
    super.onUnmount();
  }

  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.isKeyPress && keyEvent.key === Key.Down) {
      keyEvent.preventDefault = true;
      this.setIndex(this.getNextIndex());
      return;
    }
    if (keyEvent.isKeyPress && keyEvent.key === Key.Up) {
      keyEvent.preventDefault = true;
      this.setIndex(this.getPreviousIndex());
      return;
    }
    super.onInputEvent(keyEvent);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'ImageCacher Rig',
          fontKey: 'LargeBold,42',
          width: 900,
          height: 58,
        }),
        Label({
          text: this.status,
          fontKey: 'Medium,24',
          color: '#dddddd',
          width: 1180,
          height: 40,
        }),
        HGroup([
          Button({
            id: 'imageCacherPrev',
            text: 'Previous',
            styleKey: 'controls.Button.primary',
            width: 190,
            height: 48,
          })
            .onClick(() => this.setIndex(this.getPreviousIndex())),
          Button({
            id: 'imageCacherNext',
            text: 'Next',
            styleKey: 'controls.Button.primary',
            width: 190,
            height: 48,
          })
            .isInitialFocus()
            .onClick(() => this.setIndex(this.getNextIndex())),
          Button({
            id: 'imageCacherFlush',
            text: 'Flush cache',
            styleKey: 'controls.Button.primary',
            width: 220,
            height: 48,
          })
            .onClick(() => this.flushCache()),
          Button({
            id: 'imageCacherPreloadAhead',
            text: 'Ahead: ' + this.preloadAhead,
            styleKey: 'controls.Button.primary',
            width: 180,
            height: 48,
          })
            .onClick(() => this.cyclePreloadAhead()),
          Button({
            id: 'imageCacherWrapAroundPreload',
            text: 'Wrap: ' + this.getWrapModeLabel(),
            styleKey: 'controls.Button.primary',
            width: 180,
            height: 48,
          })
            .onClick(() => this.toggleWrapAroundPreload()),
        ]).itemSpacing(22),
        Spacer({ height: 24 }),
        HGroup([
          Image({
            id: 'cachedImage',
            imageUri: this.imageUri,
            loadSync: true,
            retryCount: 1,
            retryDelayMs: 1000,
            retryTimeoutMs: 5000,
            width: 640,
            height: 360,
          }),
          VGroup([
            Label({
              text: this.currentTitle,
              fontKey: 'MediumBold,30',
              width: 760,
              height: 42,
            }),
            Label({
              text: 'State: ' + this.currentState,
              fontKey: 'Medium,24',
              color: this.currentState === 'ready' ? '#b9f6ca' : this.currentState === 'failed' ? '#ffb3b3' : '#dddddd',
              width: 760,
              height: 36,
            }),
            Label({
              text: 'Item id: ' + (this.currentId || 'none'),
              fontKey: 'Small,18',
              color: '#bbbbbb',
              width: 760,
              height: 34,
            }),
            Label({
              text: 'Source: ' + (this.sourceUrl || 'none'),
              fontKey: 'Small,18',
              color: '#bbbbbb',
              width: 760,
              height: 62,
              wrap: true,
              maxLines: 2,
            }),
            Label({
              text: 'Expected: ' + (this.expectedPath || 'none'),
              fontKey: 'Small,18',
              color: '#bbbbbb',
              width: 760,
              height: 62,
              wrap: true,
              maxLines: 2,
            }),
            Label({
              text: 'Storage: ' + (this.storagePath || 'none'),
              fontKey: 'Small,18',
              color: '#bbbbbb',
              width: 760,
              height: 72,
              wrap: true,
              maxLines: 2,
            }),
            Label({
              text: 'URI: ' + (this.posterUri || 'not ready'),
              fontKey: 'Small,18',
              color: '#bbbbbb',
              width: 760,
              height: 72,
              wrap: true,
              maxLines: 2,
            }),
            Label({
              text: this.summary,
              fontKey: 'Medium,22',
              color: '#eeeeee',
              width: 760,
              height: 128,
              wrap: true,
              maxLines: 5,
            }),
          ]).itemSpacing(10),
        ]).itemSpacing(40),
        HGroup(IMAGE_CACHER_RIG_ITEMS.slice(0, 9).map((item, index) => Image({
          id: `imageCacherHardcodedPoster${index}`,
          imageUri: getImageCachePathForItem({
            scope: 'image-cacher-rig',
            item,
            idPath: 'id',
            urlPath: 'images.poster',
          }),
          loadSync: true,
          retryCount: 1,
          retryDelayMs: 1000,
          retryTimeoutMs: 5000,
          width: 160,
          height: 90,
        }))).itemSpacing(12),
        Spacer({ height: 22 }),
        VGroup(IMAGE_CACHER_RIG_ITEMS.map((item, index) => Label({
          text: `${index === this.selectedIndex ? '> ' : '  '}${item.title}  ${this.getEntryState(index)}`,
          fontKey: 'Medium,22',
          color: index === this.selectedIndex ? '#ffffff' : '#bbbbbb',
          width: 880,
          height: 34,
        }))).itemSpacing(4),
      ]).itemSpacing(10).translation([110, 95]),
    ];
  }

  private setIndex(index: number): void {
    if (!this.session) return;
    const requestToken = ++this.cacheRequestToken;
    this.selectedIndex = index;
    this.applyEntry(this.session.getEntryAt(index), index);
    this.status = 'Ensuring image window around index ' + index + ' (wrap ' + this.getWrapModeStatus() + ')';
    this.session.setIndex(index)
      .then((result) => {
        if (requestToken !== this.cacheRequestToken || result.index !== this.selectedIndex) return;
        this.applyResult(result);
      })
      .catch((reason) => {
        if (requestToken !== this.cacheRequestToken || index !== this.selectedIndex) return;
        this.status = 'Image cache failed: ' + String(reason);
      });
  }

  private configureSession(): void {
    this.session?.dispose();
    this.session = this.imageCacher().configure<ImageCacherRigItem>({
      scope: 'image-cacher-rig',
      items: IMAGE_CACHER_RIG_ITEMS,
      idPath: 'id',
      urlPath: 'images.poster',
      preloadBehind: 1,
      preloadAhead: this.preloadAhead,
      wrapAroundPreload: this.wrapAroundPreload,
    });
  }

  private cyclePreloadAhead(): void {
    const currentOptionIndex = IMAGE_CACHER_RIG_PRELOAD_AHEAD_OPTIONS.indexOf(this.preloadAhead);
    const nextOptionIndex = currentOptionIndex >= 0
      ? (currentOptionIndex + 1) % IMAGE_CACHER_RIG_PRELOAD_AHEAD_OPTIONS.length
      : 0;
    this.preloadAhead = IMAGE_CACHER_RIG_PRELOAD_AHEAD_OPTIONS[nextOptionIndex];
    this.configureSession();
    this.status = 'Preload ahead set to ' + this.preloadAhead;
    this.setIndex(this.selectedIndex);
  }

  private toggleWrapAroundPreload(): void {
    this.wrapAroundPreload = !this.wrapAroundPreload;
    this.configureSession();
    this.status = 'Wrap-around preload ' + this.getWrapModeStatus();
    this.setIndex(this.selectedIndex);
  }

  private flushCache(): void {
    if (!this.session) return;
    const requestToken = ++this.cacheRequestToken;
    this.status = 'Flushing image cache';
    this.imageUri = '';
    this.session.flush()
      .then(() => {
        if (requestToken !== this.cacheRequestToken) return;
        this.status = 'Flushed image-cacher-rig';
        this.applyEntry(this.session?.getEntryAt(this.selectedIndex), this.selectedIndex);
        this.summary = 'Cache flushed';
      })
      .catch((reason) => {
        if (requestToken !== this.cacheRequestToken) return;
        this.status = 'Flush failed: ' + String(reason);
      });
  }

  private applyResult(result: ImageCacheIndexResult<ImageCacherRigItem>): void {
    this.applyEntry(result.current, result.index);
    this.status = 'Ready window around index ' + result.index + ' (wrap ' + this.getWrapModeStatus() + ')';
    this.summary = `wrap=${this.getWrapModeStatus()} requested=${result.requested.length} ready=${result.ready.length} pending=${result.pending.length} failed=${result.failed.length}`;
  }

  private applyEntry(entry: ImageCacheEntry<ImageCacherRigItem> | undefined, index: number, allowReadyUri = true): void {
    const item = entry?.item ?? IMAGE_CACHER_RIG_ITEMS[index];
    this.currentTitle = `${index}: ${item?.title ?? 'Unknown'}`;
    this.currentState = allowReadyUri ? entry?.state ?? 'idle' : 'checking';
    this.currentId = item?.id ?? '';
    this.sourceUrl = item?.images.poster ?? '';
    const expectedPath = item ? getImageCachePathForItem({
      scope: 'image-cacher-rig',
      item,
      idPath: 'id',
      urlPath: 'images.poster',
    }) : '';
    const displayUri = expectedPath || entry?.uri || '';
    this.expectedPath = expectedPath;
    this.storagePath = entry?.storagePath ?? expectedPath;
    this.posterUri = displayUri;
    this.imageUri = displayUri;
  }

  private getEntryState(index: number): string {
    return this.session?.getEntryAt(index)?.state ?? 'idle';
  }

  private imageCacher(): ImageCacher {
    return AppUtils.resolve<ImageCacher>('imageCacher');
  }

  private getWrapModeLabel(): string {
    return this.wrapAroundPreload ? 'On' : 'Off';
  }

  private getWrapModeStatus(): string {
    return this.wrapAroundPreload ? 'on' : 'off';
  }

  private getPreviousIndex(): number {
    return this.selectedIndex <= 0 ? IMAGE_CACHER_RIG_ITEMS.length - 1 : this.selectedIndex - 1;
  }

  private getNextIndex(): number {
    return this.selectedIndex >= IMAGE_CACHER_RIG_ITEMS.length - 1 ? 0 : this.selectedIndex + 1;
  }
}
