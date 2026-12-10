/* eslint-disable @typescript-eslint/no-explicit-any */

import { ISGIHttpAgent } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNVideo, VideoDRMType, MediaType, IROSGNodeEvent, VideoState, VideoErrorCode, ISGNContentNode, VideoControl, ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';

import { ViewStruct, ViewState, FocusChildChangeEvent } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DASHVideoAllDRMRigViewStruct, DASHVideoAllDRMRig } from '@hs-generated/hosanna-ui-examples/rigs/video/DASHVideoAllDRMRig-generated-struct';

import { BaseVideoRigView } from './BaseVideoRig';

export { DASHVideoAllDRMRigViewStruct, DASHVideoAllDRMRig };



@view('DASHVideoAllDRMRig')
export class DASHVideoAllDRMRigView extends BaseVideoRigView {

  protected createRenderer(): ISGNGroup {
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    if (!this.videoComponent) {
      this.videoComponent = CreateObject<ISGNVideo>('roSGNode', 'Video');
      this.videoComponent.mediaType = MediaType.DASH;
      this.videoComponent.width = 1920;
      this.videoComponent.height = 1080;
      this.videoComponent.translation = [0, 0];
      this.videoComponent.visible = false;

      this.videoComponent.observeFieldScoped('state', (e: IROSGNodeEvent<VideoState>) =>
        console.info(`Video state changed: ${e.getData()}`));
      this.videoComponent.observeFieldScoped('errorCode', (e: IROSGNodeEvent<VideoErrorCode>) =>
        console.info(`Video error code changed: ${e.getData()}`));
      this.videoComponent.observeFieldScoped('errorInfo', (e: IROSGNodeEvent<VideoState>) =>
        console.info(`Video error info changed: ${e.getData()}`));

      // Render & auto-attach to scene
      // hs:exclude-from-platform roku
      this.videoComponent.render?.();
    }

    // group.appendChild(this.createVideoComponentForMp4());
    group.appendChild(this.videoComponent);
    return group;
  }

  // UI state
  @state private statusText: string = 'Select a stream to play…';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ color: '#121B24', width: 1920, height: 1080 }),

      Group([
        ScrollView([
          VGroup([
            Spacer({ height: 36 }),
            Label({ text: 'DASH – All DRM Rig' }),
            Spacer({ height: 12 }),
            Label({ text: this.statusText }),

            Spacer({ height: 36 }),
            Rectangle({ color: '#2A323AD9', width: 1200, height: 2 }),
            Spacer({ height: 24 }),

            Label({ text: 'Example DASH stream — choose DRM:' }),
            HGroup([
              Button({ text: 'Widevine', styleKey: 'controls.Button.primary' })
                .onClick(() => this.playExampleWidevine()),
              Button({ text: 'PlayReady', styleKey: 'controls.Button.primary' })
                .onClick(() => this.playExamplePlayReady()),
              Button({ text: 'FairPlay', styleKey: 'controls.Button.primary' })
                .onClick(() => this.playExampleFairPlay()),
            ]).itemSpacing(12),

            Spacer({ height: 36 }),
            Rectangle({ color: '#2A323AD9', width: 1200, height: 2 }),
            Spacer({ height: 24 }),

            Label({ text: 'Authenticated Widevine example:' }),
            HGroup([
              Button({ text: 'Play authenticated WV', styleKey: 'controls.Button.primary' })
                .onClick(() => this.playAuthenticatedWidevine()),
            ]).itemSpacing(12),

            Spacer({ height: 60 }),
          ]),
        ])
          .viewportHeight(860)
          .horizontalAlignment(ScrollHorizontalAlignment.None)
          .verticalAlignment(ScrollVerticalAlignment.Floating)
          .onFocusedChildChange((_e: FocusChildChangeEvent) => { /* noop */ }),
      ]).translation([120, 120])
        .id('mainGroup')
    ];
  }

  // ---------- Button handlers ----------

  private playExampleWidevine() {
    this.status('Starting Widevine example…');
    if (this.videoComponent) {
      this.videoComponent.control = VideoControl.Stop;
      this.videoComponent = undefined;
    }

    const url =
      'https://media.example.com/path/to/protected-manifest.mpd';

    const content = this.makeContent(url, {
      keySystem: VideoDRMType.Widevine,
      licenseServerURL:
        'https://license.example.com/path/to/drm-license',
    });

    this.start(content, /*drmHeaders*/{ 'Content-Type': 'application/octet-stream' });
  }

  private playExamplePlayReady() {
    this.status('Starting PlayReady example…');
    if (this.videoComponent) {
      this.videoComponent.control = VideoControl.Stop;
    }
    const url =
      'https://media.example.com/path/to/protected-manifest.mpd';
    const content = this.makeContent(url, {
      keySystem: VideoDRMType.PlayReady,
      licenseServerURLPlayReady:
        'https://license.example.com/path/to/drm-license',
      licenseServerURLWidevine:
        'https://license.example.com/path/to/drm-license',
    });

    this.start(content, /*drmHeaders*/{ 'Content-Type': 'application/octet-stream' });
  }

  private playExampleFairPlay() {
    // DASH + FairPlay is generally not a web path (Safari expects HLS+FP).
    this.status('FairPlay selected — DASH+FairPlay is not supported on this web build. (Use HLS+FP on Safari.)');
    console.warn('[DASH][FairPlay] Not supported on web build. If running on a FairPlay-capable platform, wire FP/HLS.');

    // If you still want to demonstrate parameters for non-web platforms:
    // const content = this.makeContent(url, {
    //   keySystem: VideoDRMType.FairPlay,
    //   licenseServerURL: '...fairplay license...',
    //   // You’d also need the cert URL + SPC/Ckc logic in an HLS path.
    // });
  }

  private playAuthenticatedWidevine() {
    this.status('Starting authenticated Widevine example…');

    const url = 'https://media.example.com/path/to/protected-manifest.mpd';

    const content = this.makeContent(url, {
      keySystem: VideoDRMType.Widevine,
      licenseServerURL: 'https://license.example.com/path/to/drm-license',
    });

    const drmHeaders: Record<string, string> = {
      'Content-Type': 'application/octet-stream',
      'x-dt-auth-token': '<YOUR_DRM_AUTH_TOKEN>',
    };

    this.start(content, drmHeaders);
  }

  // ---------- Helpers ----------

  private status(s: string) {
    this.statusText = s;
  }



  private makeContent(url: string, drmParams: { keySystem: VideoDRMType; licenseServerURL?: string; licenseServerURLWidevine?: string; licenseServerURLPlayReady?: string }): ISGNContentNode {
    const c = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    c.url = url;
    c.drmParams = drmParams as any;
    return c;
  }

  private start(content: ISGNContentNode, drmHeaders?: Record<string, string>) {
    if (!this.videoComponent) return;

    // Configure the DRM transport agent for provider-specific license headers.
    const agent = CreateObject<ISGIHttpAgent>('roHttpAgent');
    agent.SetCertificatesFile?.('common:/certs/ca-bundle.crt');
    agent.InitClientCertificates?.();
    if (drmHeaders) agent.SetHeaders?.(drmHeaders);

    content.drmHeaders = drmHeaders ?? {};
    this.videoComponent.drmHttpAgent = agent;

    const mainGroup = this.getSubView('mainGroup');
    if (mainGroup) mainGroup.visible = false;

    // Kick playback
    this.videoComponent.content = content;
    this.videoComponent.visible = true;
    this.videoComponent.mute = true;
    this.videoComponent.control = VideoControl.Play;

    this.status('Starting…');
  }
}
