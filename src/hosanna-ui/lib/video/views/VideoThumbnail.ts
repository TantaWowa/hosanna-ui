// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { VideoThumbnailViewStruct, VideoThumbnail } from '@hs-generated/hosanna-ui/lib/video/views/VideoThumbnail-generated-struct';

// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { VideoThumbnailState } from '@hs-generated/hosanna-ui/lib/video/views/VideoThumbnail-generated-struct';
export { VideoThumbnailViewStruct, VideoThumbnail };

import { SGImageLoadStatus, VideoState } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseView } from '../../../views/lib/BaseView';
import { ViewState, ViewStruct } from '../../../views/lib/view-api';
import { Image, ImageView } from '../../../views/primitives/Image';
import { Group } from '../../../views/groups/Group';
import { Mask } from '../../../views/groups/Mask';
import { view, state, observable } from '../../decorators';
import { ThumbnailInfo, ThumbnailManager, IVttThumbnailCue } from '../ThumbnailManager';
import { ViewPhase } from '../../renderer-api';
import { SharedVideoPlayerState } from '../../../views/lib/SharedVideoPlayerState';

@view('VideoThumbnail')
export class VideoThumbnailView extends BaseView<VideoThumbnailState> {
  // Observables
  @observable(['position']) videoPlayerState!: SharedVideoPlayerState;

  // State fields for visibility and mask properties
  @state isPoster1Visible: boolean = false;
  @state isPoster2Visible: boolean = false;
  @state maskScale: [number, number] = [1, 1];
  @state maskClippingRect: [number, number, number, number] = [0, 0, 0, 0];
  @state isVisible: boolean = true;
  @state imageWidth: number = 320;
  @state imageHeight: number = 180;
  @state vttCues?: IVttThumbnailCue[];

  // Private fields
  private thumbnailManager = new ThumbnailManager();
  private previousPosition: number = -1;
  private activePosterId: 'poster1' | 'poster2' = 'poster1';
  private poster1!: ImageView | undefined;
  private poster2!: ImageView | undefined;
  private pendingInfo: ThumbnailInfo | null = null;
  private backgroundUri: string = 'pkg:/assets/images/video/thumbnail-background@res.png';
  private maskUri: string = 'pkg:/assets/images/video/thumbnail-mask@res.png';
  private uiResolutionHeight: number = 1080;


  /** Define the view structure */
  protected override getViews(): ViewStruct<ViewState>[] {
    this.configureThumbnails();
    return [
      Group([
        Image({
          id: 'backgroundPoster',
          imageUri: this.backgroundUri,
          width: 384,
          height: 244,
          translation: [-32, -32],
        }),
        Mask([
          Image({
            id: 'poster1',
            visible: this.isPoster1Visible,
            failedBitmapUri: this.backgroundUri,
            onLoadStatusChange: (event) =>
              this.onPosterLoadStatusChange(event.status as SGImageLoadStatus, event.view.id),
          }),
          Image({
            id: 'poster2',
            failedBitmapUri: this.backgroundUri,
            visible: this.isPoster2Visible,
            onLoadStatusChange: (event) =>
              this.onPosterLoadStatusChange(event.status as SGImageLoadStatus, event.view.id),
          }),
        ])
          .maskUri(this.maskUri)
          .maskSize([this.imageWidth, this.imageHeight])
          .scale(this.maskScale)
          .clippingRect(this.maskClippingRect)
      ]).canReceiveFocus(false)
        .visible(this.isVisible),
    ];
  }

  protected onViewPhaseChange(phase: ViewPhase): void {
    if (phase === ViewPhase.Mounted) {
      this.poster1 = this.getSubView<ImageView>('poster1');
      this.poster2 = this.getSubView<ImageView>('poster2');
    }
  }

  /** Show thumbnail for the given position */
  private showThumbnail(position: number): void {

    if (position === this.previousPosition) return;
    console.info('Position changed, fetching new thumbnail');
    this.previousPosition = position;

    const info = this.thumbnailManager.getThumbnailInfoForPosition(position);
    if (!info.isValid) {
      console.warn('Invalid thumbnail info, hiding container');
      this.isVisible = false;
      return;
    }
    this.applyThumbnailInfo(info);
  }

  /** Apply thumbnail info to the posters */
  private applyThumbnailInfo(info: ThumbnailInfo): void {
    const activePoster = this.activePosterId === 'poster1' ? this.poster1 : this.poster2;
    const inactivePoster = this.activePosterId === 'poster1' ? this.poster2 : this.poster1;

    if (activePoster && activePoster.imageUri !== info.url) {
      // Load new thumbnail into inactive poster
      if (inactivePoster) {
        inactivePoster.imageUri = info.url!;
      }
      this.pendingInfo = info;
    } else {
      // Same URI, update translation only
      this.updatePosterTranslation(activePoster!, info);
      this.isVisible = true;
    }
  }

  /** Handle poster load status changes */
  private onPosterLoadStatusChange(status: SGImageLoadStatus, posterId: string): void {
    if (status === SGImageLoadStatus.Ready && this.pendingInfo && posterId !== this.activePosterId) {
      // Swap to the newly loaded poster
      this.swapActivePoster();
      const activePoster = this.activePosterId === 'poster1' ? this.poster1 : this.poster2;
      const bitmapWidth = activePoster?.renderer?.bitmapWidth ?? 0;
      const bitmapHeight = activePoster?.renderer?.bitmapHeight ?? 0;
      if (activePoster && bitmapWidth > 0 && bitmapHeight > 0) {
        activePoster.width = bitmapWidth;
        activePoster.height = bitmapHeight;
      }
      this.updatePosterTranslation(activePoster!, this.pendingInfo);
      this.updateMaskGroupScale(this.pendingInfo);
      this.isPoster1Visible = this.activePosterId === 'poster1';
      this.isPoster2Visible = this.activePosterId === 'poster2';
      this.isVisible = true;
      this.pendingInfo = null;
    } else if (status === SGImageLoadStatus.Failed) {
      console.warn(`Poster failed to load: ${posterId}`);
    }
  }

  /** Swap the active poster */
  private swapActivePoster(): void {
    this.activePosterId = this.activePosterId === 'poster1' ? 'poster2' : 'poster1';
  }

  /** Update poster translation */
  private updatePosterTranslation(poster: ImageView, info: ThumbnailInfo): void {
    const offsetScale = this.uiResolutionHeight !== 1080 ? 1.5 : 1.0;
    console.info(`Updating poster translation for ${poster.id} with offset scale: ${offsetScale} making translation [${-info.x * offsetScale}, ${-info.y * offsetScale}]`);
    poster.translation = [-info.x * offsetScale, -info.y * offsetScale];
  }

  /** Update mask group scale and clipping rectangle */
  private updateMaskGroupScale(info: ThumbnailInfo): void {
    const thumbSize = [320, 180]; // Default thumbnail size
    const uiScale = this.uiResolutionHeight === 1080 ? 1 : 0.66;
    const w = thumbSize[0];
    const h = thumbSize[1];
    const xScale = (w / (info.w || 320)) * uiScale;
    const yScale = (h / (info.h || 180)) * uiScale;
    this.maskClippingRect = [1, 1, (w * (1 / xScale)) - 1, (h * (1 / yScale)) - 1];
    this.maskScale = [xScale, yScale];
    this.imageWidth = info.w || 320;
    this.imageHeight = info.h || 180;
  }


  private configureThumbnails(): void {
    this.isVisible = this.videoPlayerState.state === VideoState.Playing || this.videoPlayerState.state === VideoState.Paused;
    if (this.videoPlayerState.state === VideoState.Playing) {
      // Prefer direct VTT cues when provided
      if (!this.thumbnailManager.hasThumbnails && this.vttCues && this.vttCues.length > 0) {
        console.info('Setting ThumbnailManager active from VTT cues');
        this.thumbnailManager.setActiveFromVttCues(this.vttCues);
      } else if (!this.thumbnailManager.hasThumbnails && Object.keys(this.videoPlayerState.thumbnailTiles).length > 0) {
        console.info('Setting ThumbnailManager active from video node tiles');
        this.thumbnailManager.setActive(true, this.videoPlayerState.thumbnailTiles);
      }
      if (this.thumbnailManager.hasThumbnails) {
        this.showThumbnail(this.videoPlayerState.position);
      }
    } else {
      if (this.videoPlayerState.state === VideoState.Stopped || this.videoPlayerState.state === VideoState.Finished) {
        this.thumbnailManager.setActive(false);
      }
    }
  }
}