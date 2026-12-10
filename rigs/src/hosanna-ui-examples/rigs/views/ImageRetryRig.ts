// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ImageRetryRigViewStruct, ImageRetryRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageRetryRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ImageRetryRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageRetryRig-generated-struct';
export { ImageRetryRigViewStruct, ImageRetryRig };

import { SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { HttpDownloadFileResult } from '@hs-src/hosanna-ui/async/http-commands-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { FileResult } from '@hs-src/hosanna-ui/lib/files/FileTypes';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { File, Http } from '@hs-generated-async/AsyncManagerCommands';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const IMAGE_RETRY_TMP_PATH = 'tmp:/image-retry-rig/retry-target.jpg';
const IMAGE_RETRY_SOURCE_URL = 'https://picsum.photos/id/1025/640/360.jpg';
const RETRY_COUNT_OPTIONS = [1, 3, 5, 8];
const RETRY_DELAY_OPTIONS = [500, 1000, 2000, 5000];
const RETRY_TIMEOUT_OPTIONS = [1000, 2000, 5000, 10000];

@view('ImageRetryRig')
export class ImageRetryRigView extends BaseExampleScreenView<ImageRetryRigState> {
  @state imageUri = '';
  @state imageStatus = 'None';
  @state actionStatus = 'Idle';
  @state retryCount = 5;
  @state retryDelayMs = 2000;
  @state retryTimeoutMs = 2000;
  @state downloadedStatus = 'Not downloaded';
  private startToken = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Image Retry Rig',
          fontKey: 'LargeBold,42',
          width: 900,
          height: 58,
        }),
        Label({
          text: this.actionStatus,
          fontKey: 'Medium,24',
          color: '#dddddd',
          width: 1240,
          height: 40,
        }),
        HGroup([
          Button({
            id: 'imageRetryStart',
            text: 'Start',
            styleKey: 'controls.Button.primary',
            width: 180,
            height: 48,
          })
            .isInitialFocus()
            .onClick(() => this.startRetry()),
          Button({
            id: 'imageRetryDownload',
            text: 'Download',
            styleKey: 'controls.Button.primary',
            width: 210,
            height: 48,
          })
            .onClick(() => this.downloadImage()),
          Button({
            id: 'imageRetryDelete',
            text: 'Delete tmp',
            styleKey: 'controls.Button.primary',
            width: 210,
            height: 48,
          })
            .onClick(() => this.deleteTmpImage()),
        ]).itemSpacing(22),
        Spacer({ height: 18 }),
        HGroup([
          Button({
            id: 'imageRetryCount',
            text: 'Retries: ' + this.retryCount,
            styleKey: 'controls.Button.primary',
            width: 210,
            height: 48,
          })
            .onClick(() => this.retryCount = this.nextOption(RETRY_COUNT_OPTIONS, this.retryCount)),
          Button({
            id: 'imageRetryDelay',
            text: 'Delay: ' + this.retryDelayMs + 'ms',
            styleKey: 'controls.Button.primary',
            width: 250,
            height: 48,
          })
            .onClick(() => this.retryDelayMs = this.nextOption(RETRY_DELAY_OPTIONS, this.retryDelayMs)),
          Button({
            id: 'imageRetryTimeout',
            text: 'Timeout: ' + this.retryTimeoutMs + 'ms',
            styleKey: 'controls.Button.primary',
            width: 280,
            height: 48,
          })
            .onClick(() => this.retryTimeoutMs = this.nextOption(RETRY_TIMEOUT_OPTIONS, this.retryTimeoutMs)),
        ]).itemSpacing(22),
        Spacer({ height: 26 }),
        HGroup([
          Image({
            id: 'imageRetryPreview',
            imageUri: this.imageUri,
            loadSync: true,
            retryCount: this.retryCount,
            retryDelayMs: this.retryDelayMs,
            retryTimeoutMs: this.retryTimeoutMs,
            width: 640,
            height: 360,
            onLoadStatusChange: (event) => this.onImageLoadStatusChange(event.status),
          }),
          VGroup([
            Label({
              text: 'Image status: ' + this.imageStatus,
              fontKey: 'MediumBold,30',
              color: this.imageStatus === 'Ready' ? '#b9f6ca' : this.imageStatus === 'Failed' ? '#ffb3b3' : '#dddddd',
              width: 700,
              height: 44,
            }),
            Label({
              text: 'Download: ' + this.downloadedStatus,
              fontKey: 'Medium,24',
              color: '#dddddd',
              width: 700,
              height: 38,
            }),
            Label({
              text: 'Tmp path: ' + IMAGE_RETRY_TMP_PATH,
              fontKey: 'Small,18',
              color: '#bbbbbb',
              width: 760,
              height: 34,
            }),
            Label({
              text: 'Source: ' + IMAGE_RETRY_SOURCE_URL,
              fontKey: 'Small,18',
              color: '#bbbbbb',
              width: 760,
              height: 34,
            }),
          ]).itemSpacing(12),
        ]).itemSpacing(38),
      ])
        .itemSpacing(10)
        .translation([120, 96])
    ];
  }

  private startRetry(): void {
    const token = ++this.startToken;
    this.imageUri = '';
    this.imageStatus = 'Loading';
    this.actionStatus = 'Retrying tmp file. Use Delete tmp first if you want to force a missing-file retry.';
    setTimeout(() => {
      if (token !== this.startToken) return;
      this.imageUri = IMAGE_RETRY_TMP_PATH;
    }, 0);
  }

  private downloadImage(): void {
    this.downloadedStatus = 'Downloading...';
    this.actionStatus = 'Downloading source image into tmp path.';
    this.dispatch<HttpDownloadFileResult>(Http.DownloadFile, {
      url: IMAGE_RETRY_SOURCE_URL,
      path: IMAGE_RETRY_TMP_PATH,
      timeoutMs: 30000,
    })
      .then<void>((result: HttpDownloadFileResult) => {
        this.downloadedStatus = result.success ? 'Ready at tmp path' : 'Failed: ' + (result.error ?? result.status ?? 'unknown');
        this.actionStatus = result.success
          ? 'Download complete. The existing image URI should load on the next retry.'
          : 'Download failed.';
      })
      .catch((reason: unknown) => {
        this.downloadedStatus = 'Failed: ' + String(reason);
        this.actionStatus = 'Download failed.';
      });
  }

  private deleteTmpImage(): void {
    this.imageUri = '';
    this.imageStatus = 'None';
    this.downloadedStatus = 'Deleting...';
    this.actionStatus = 'Deleting tmp file.';
    this.deleteTmpFiles()
      .then<void>(() => {
        this.downloadedStatus = 'Deleted';
        this.actionStatus = 'Tmp file deleted.';
      })
      .catch((reason: unknown) => {
        this.downloadedStatus = 'Delete failed: ' + String(reason);
        this.actionStatus = 'Delete failed.';
      });
  }

  private deleteTmpFiles(): HsPromise<void> {
    return this.dispatch<FileResult>(File.DeleteFile, { path: IMAGE_RETRY_TMP_PATH })
      .then<void>(() => this.dispatch<FileResult>(File.DeleteFile, { path: IMAGE_RETRY_TMP_PATH + '.partial' }).then<void>(() => undefined));
  }

  private onImageLoadStatusChange(status: SGImageLoadStatus): void {
    this.imageStatus = this.statusTextFor(status);
  }

  private statusTextFor(status: SGImageLoadStatus): string {
    switch (status) {
      case SGImageLoadStatus.None: return 'None';
      case SGImageLoadStatus.Loading: return 'Loading';
      case SGImageLoadStatus.Ready: return 'Ready';
      case SGImageLoadStatus.Failed: return 'Failed';
      default: return String(status);
    }
  }

  private nextOption(options: number[], current: number): number {
    const index = options.indexOf(current);
    return options[(index + 1) % options.length];
  }
}
