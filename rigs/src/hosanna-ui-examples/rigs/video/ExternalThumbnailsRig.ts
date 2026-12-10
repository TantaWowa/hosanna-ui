// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ExternalThumbnailsRigViewStruct, ExternalThumbnailsRig } from '@hs-generated/hosanna-ui-examples/rigs/video/ExternalThumbnailsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ExternalThumbnailsRigState } from '@hs-generated/hosanna-ui-examples/rigs/video/ExternalThumbnailsRig-generated-struct';
export { ExternalThumbnailsRigViewStruct, ExternalThumbnailsRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState, IHosannaView } from '@hs-src/hosanna-ui/views/lib/view-api';

import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { VideoPlayer, VideoPlayerView } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import { VideoThumbnail, VideoThumbnailView } from '@hs-src/hosanna-ui/lib/video/views/VideoThumbnail';
import { ISGNContentNode, MediaType } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';

import { Http } from '@hs-generated-async/AsyncManagerCommands';
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { createThumbnailTilesFromVttString, extractBaseUrlFromTrackUrl, parseVttThumbnailsToCues } from '@hs-src/hosanna-ui/views/lib/parsers/thumbnailsUtils';
import { ThumbnailTiles, IVttThumbnailCue } from '@hs-src/hosanna-ui/lib/video/ThumbnailManager';

@view('ExternalThumbnailsRig')
export class ExternalThumbnailsRigView extends BaseExampleScreenView<ExternalThumbnailsRigState> {
  @state videoPlayerState = new SharedVideoPlayerState();
  @state thumbnailTiles?: ThumbnailTiles;
  @state vttCues?: IVttThumbnailCue[];

  private contentUrl = 'https://cdn.jwplayer.com/manifests/PraRo7ez.m3u8';
  private thumbnailVttUrl = 'https://assets-jpcust.jwpsrv.com/strips/PraRo7ez-120.vtt';
  private needToUpdateThumbnails = true;
  private useDirectVttCues = true;

  /**
   * Pool reuse: reset the shared player state AND re-init the thumbnail loading
   * flags so the next presentation re-fetches VTT cues rather than reusing stale
   * ones. `@state` fields are restored by super.onWillReuse(); the privates need
   * explicit reset here.
   */
  override onWillReuse(): void {
    this.videoPlayerState.reset();
    this.needToUpdateThumbnails = true;
    this.useDirectVttCues = true;
    super.onWillReuse();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    this.setThumbnailsIfNeeded();
    return [
      VideoPlayer({
        id: 'videoPlayer',
        videoPlayerState: this.videoPlayerState,
        content: this.createVideoContentNode(),
        mute: true
      }),

      VideoThumbnail({
        id: 'thumbnail',
        videoPlayerState: this.videoPlayerState,
      })
        .isInitialFocus()
    ];
  }

  private createVideoContentNode(): ISGNContentNode {
    const videoContent = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    videoContent.url = this.contentUrl;
    videoContent.streamFormat = MediaType.HLS
    return videoContent;
  }

  private setThumbnailsIfNeeded(): void {
    console.info('Checking if thumbnails need to be set...');
    // If using direct VTT cues, set them on VideoThumbnail and skip setting tiles on VideoPlayer
    if (this.useDirectVttCues && this.vttCues && this.vttCues.length > 0) {
      const videoThumbnail = this.getSubView<VideoThumbnailView>('thumbnail');
      if (videoThumbnail) {
        console.info('Applying VTT cues to VideoThumbnail, skip setting tiles on VideoPlayer');
        videoThumbnail.vttCues = this.vttCues;
        this.needToUpdateThumbnails = false;
      }
      return;
    }

    if (!this.useDirectVttCues && this.thumbnailTiles && this.needToUpdateThumbnails) {
      console.info('Setting thumbnail tiles to video player');
      const videoPlayer = this.getSubView<VideoPlayerView>('videoPlayer');
      if (videoPlayer) {
        videoPlayer.thumbnailTiles = this.thumbnailTiles;
      }
      this.needToUpdateThumbnails = false;
      return;
    }
  }

  onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex?: number): void {
    super.onMount(parent, childIndex);
    this.handleThumbnails();
  }

  private handleThumbnails(): void {
    console.info('Start handle thumbnails');
    this.getThumbnailVTTStringByUrl()
      .then((vttString) => {
        console.info('Fetching thumbnail VTT string succeeded');
        const baseUrl = extractBaseUrlFromTrackUrl(this.thumbnailVttUrl);
        if (this.useDirectVttCues) {
          // This is the preferred method when we have a VTT string (from the external track) and use a custom ui for thumbnails
          console.info('Using direct VTT cues');
          this.vttCues = parseVttThumbnailsToCues(vttString, baseUrl);
          if (this.vttCues && this.vttCues.length > 0) {
            this.needToUpdateThumbnails = true;
          }
        } else {
          // Use this method when you want to use a Roku native video player ui
          console.info('Using thumbnail tiles');
          this.thumbnailTiles = createThumbnailTilesFromVttString(vttString, baseUrl);
          if (this.thumbnailTiles) {
            this.needToUpdateThumbnails = true;
          }
        }
      })
      .catch((error) => {
        console.error('Error fetching VTT:', error);
      })
      .finally(() => {
        console.info('Thumbnail handling completed, setTimeout to play video');
        setTimeout(() => this.videoPlayerState.play(), 500);
      });
  }

  private getThumbnailVTTStringByUrl(): HsPromise<string> {
    console.info('Fetching thumbnail VTT from:', this.thumbnailVttUrl);
    return this.dispatch<IHsFetchResponse>(Http.Get, {
      url: this.thumbnailVttUrl,
    })
      .then((response) => {
        console.info('Response:', response);
        return response.text || '';
      })
      .catch((reason) => {
        console.error('Error fetching VTT:', reason);
        return '';
      });
  }
}