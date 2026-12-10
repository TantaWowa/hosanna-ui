// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AnimatedImageRigViewStruct, AnimatedImageRig } from '@hs-generated/hosanna-ui-examples/rigs/views/AnimatedImageRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AnimatedImageRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/AnimatedImageRig-generated-struct';
export { AnimatedImageRigViewStruct, AnimatedImageRig };

import { injectBuildConfig } from '@hs-src/hosanna-bridge-core/decorators';
import {
  AnimatedImageControl,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import {
  ScrollHorizontalAlignment,
  ScrollVerticalAlignment,
  ScrollView,
} from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { AnimatedImage } from '@hs-src/hosanna-ui/views/primitives/AnimatedImage';
import type { AnimatedImageEvent } from '@hs-src/hosanna-ui/views/primitives/AnimatedImage';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { getLocalContentServerUrl } from '../../lib/LocalContentServer';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// Keep these small fixtures outside assets/images/rigs: the Roku build
// intentionally excludes that tree from the packaged channel.
const FIXTURE_ROOT = 'assets/images/animated-image';
export const ANIMATED_IMAGE_WEBP_URI = `pkg:/${FIXTURE_ROOT}/player-loop.webp`;
export const ANIMATED_IMAGE_LOTTIE_URI = `pkg:/${FIXTURE_ROOT}/lottie-checkout.json`;
export const ANIMATED_IMAGE_REMOTE_PATH = `${FIXTURE_ROOT}/player-loop.webp`;
export const ANIMATED_IMAGE_MISSING_URI = `pkg:/${FIXTURE_ROOT}/missing.webp`;

type StatusKey = 'webpStatus' | 'lottieStatus' | 'remoteStatus' | 'failureStatus';
type AnimatedImageRigLocalState = AnimatedImageRigState & {
  control?: AnimatedImageControl;
  webpStatus?: string;
  lottieStatus?: string;
  remoteStatus?: string;
  failureStatus?: string;
};

@view('AnimatedImageRig')
export class AnimatedImageRigView extends BaseExampleScreenView<AnimatedImageRigLocalState> {
  @injectBuildConfig('serverIp') private serverIp?: string;

  @state control = AnimatedImageControl.Loop;
  @state webpStatus = 'none';
  @state lottieStatus = 'none';
  @state remoteStatus = 'waiting for serverIp';
  @state failureStatus = 'none';

  protected override getViews(): ViewStruct<ViewState>[] {
    const availableWidth = 1480;
    const cardWidth = 340;
    const mediaSize = 260;
    const remoteUri = this.remoteFixtureUri();
    const top = 120;

    return [
      ScrollView([
        VGroup([
          Label({
            id: 'animatedImageTitle',
            text: 'AnimatedImage • Lottie + animated WebP',
            color: '#ffffff',
            width: availableWidth,
            height: 50,
          }),
          GridGroup([
            this.animationCard({
              id: 'animatedImagePackagedWebp',
              title: 'Packaged WebP • inferred',
              uri: ANIMATED_IMAGE_WEBP_URI,
              status: this.webpStatus,
              statusId: 'animatedImagePackagedWebpStatus',
              statusKey: 'webpStatus',
              width: cardWidth,
              mediaSize,
            }),
            this.animationCard({
              id: 'animatedImagePackagedLottie',
              title: 'Packaged Lottie • explicit MIME',
              uri: ANIMATED_IMAGE_LOTTIE_URI,
              mimeType: 'video/lottie+json',
              status: this.lottieStatus,
              statusId: 'animatedImagePackagedLottieStatus',
              statusKey: 'lottieStatus',
              width: cardWidth,
              mediaSize,
            }),
            this.animationCard({
              id: 'animatedImageRemoteWebp',
              title: 'Local-server WebP • async',
              uri: remoteUri,
              status: this.remoteStatus,
              statusId: 'animatedImageRemoteWebpStatus',
              statusKey: 'remoteStatus',
              width: cardWidth,
              mediaSize,
            }),
            this.animationCard({
              id: 'animatedImageFailure',
              title: 'Missing content • failed placeholder',
              uri: ANIMATED_IMAGE_MISSING_URI,
              status: this.failureStatus,
              statusId: 'animatedImageFailureStatus',
              statusKey: 'failureStatus',
              width: cardWidth,
              mediaSize,
              failedBitmapUri: 'pkg:/assets/images/icons/close@res.png',
            }),
          ])
            .columns(4)
            .itemSpacing([30, 24]),
          Label({
            id: 'animatedImageControlStatus',
            text: `Declared control: ${this.control}`,
            color: '#bfeef1',
            width: availableWidth,
            height: 36,
          }),
          GridGroup([
            this.controlButton('animatedImagePlay', 'Play once', AnimatedImageControl.Play, true),
            this.controlButton('animatedImagePause', 'Pause', AnimatedImageControl.Pause),
            this.controlButton('animatedImageResume', 'Resume', AnimatedImageControl.Play),
            this.controlButton('animatedImageStop', 'Stop', AnimatedImageControl.Stop),
            this.controlButton('animatedImageLoop', 'Loop', AnimatedImageControl.Loop),
          ])
            .columns(5)
            .itemSpacing([16, 16]),
        ]).itemSpacing(22),
      ])
        .horizontalAlignment(ScrollHorizontalAlignment.None)
        .verticalAlignment(ScrollVerticalAlignment.Floating)
        .viewportWidth(availableWidth)
        .viewportHeight(820)
        .translation([200, top]),
    ];
  }

  private animationCard(args: {
    id: string;
    title: string;
    uri: string;
    mimeType?: string;
    status: string;
    statusId: string;
    statusKey: StatusKey;
    width: number;
    mediaSize: number;
    failedBitmapUri?: string;
  }): ViewStruct<ViewState> {
    return VGroup([
      Label({
        text: args.title,
        color: '#ffffff',
        width: args.width,
        height: 40,
      }),
      AnimatedImage({
        id: args.id,
        uri: args.uri,
        mimeType: args.mimeType || '',
        control: this.control,
        width: args.mediaSize,
        height: args.mediaSize,
        loadingBitmapUri: 'pkg:/assets/images/icons/information-solid@res.png',
        loadingBitmapOpacity: 0.8,
        failedBitmapUri: args.failedBitmapUri || 'pkg:/assets/images/icons/close@res.png',
        failedBitmapOpacity: 1,
        audioGuideText: args.title,
        onStateChange: (event) => this.onAnimationState(args.statusKey, event),
      }),
      Label({
        id: args.statusId,
        text: args.status,
        color: '#bfeef1',
        width: args.width,
        height: 62,
      }),
    ]).itemSpacing(10);
  }

  private controlButton(
    id: string,
    text: string,
    control: AnimatedImageControl,
    initialFocus = false
  ): ViewStruct<ViewState> {
    let button = Button({
      id,
      text,
      styleKey: 'controls.Button.primary',
      width: 160,
      height: 52,
    }).onClick(() => this.setState({ control }));
    if (initialFocus) button = button.isInitialFocus();
    return button;
  }

  private onAnimationState(key: StatusKey, event: AnimatedImageEvent): void {
    const dimensions = event.mediaWidth > 0 && event.mediaHeight > 0
      ? ` • ${event.mediaWidth}x${event.mediaHeight}`
      : '';
    const error = event.error ? ` • ${event.error}` : '';
    const status = `${event.state}${dimensions}${error}`;
    switch (key) {
      case 'webpStatus':
        this.setState({ webpStatus: status });
        break;
      case 'lottieStatus':
        this.setState({ lottieStatus: status });
        break;
      case 'remoteStatus':
        this.setState({ remoteStatus: status });
        break;
      case 'failureStatus':
        this.setState({ failureStatus: status });
        break;
    }
  }

  private remoteFixtureUri(): string {
    try {
      const serverIp = this.serverIp;
      if (!serverIp?.trim()) return '';
      return getLocalContentServerUrl(serverIp, ANIMATED_IMAGE_REMOTE_PATH);
    } catch {
      return '';
    }
  }
}
