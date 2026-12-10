// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DASHVideoDRMRigViewStruct, DASHVideoDRMRig } from '@hs-generated/hosanna-ui-examples/rigs/video/DASHVideoDRMRig-generated-struct';

export { DASHVideoDRMRigViewStruct, DASHVideoDRMRig };



import { ISGIHttpAgent } from '@hs-src/hosanna-bridge-core/brs-api';
import { IROSGNodeEvent, ISGNContentNode, ISGNGroup, ISGNVideo, MediaType, VideoControl, VideoDRMType, VideoErrorCode, VideoState } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseVideoRigView } from './BaseVideoRig';


// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface VideoRigState extends ViewState { }

@view('DASHVideoDRMRig')
export class DASHVideoDRMRigView extends BaseVideoRigView {
  // 0 = provider without an auth header, 1 = provider with an auth header
  private preferredStream: 0 | 1 = 0;

  protected override createRenderer(): ISGNGroup {
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    group.appendChild(this.createVideoComponent());
    return group;
  }

  private createVideoComponent(): ISGNGroup {
    this.videoContent = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    this.videoComponent = CreateObject<ISGNVideo>('roSGNode', 'Video');

    this.configureVideoContent(this.videoContent);
    this.videoComponent.drmHttpAgent = this.configureDRM(this.videoContent);

    this.videoComponent.observeFieldScoped('state', (event: IROSGNodeEvent<VideoState>) => {
      console.info(`Video state changed: ${event.getData()}`);
    });
    this.videoComponent.observeFieldScoped('errorCode', (event: IROSGNodeEvent<VideoErrorCode>) => {
      console.info(`Video error code changed: ${event.getData()}`);
    });
    this.videoComponent.observeFieldScoped('errorInfo', (event: IROSGNodeEvent<VideoState>) => {
      console.info(`Video error info changed: ${event.getData()}`);
    });

    this.videoComponent.content = this.videoContent;
    this.videoComponent.mediaType = MediaType.DASH;
    this.videoComponent.width = 1920;
    this.videoComponent.height = 1080;
    this.videoComponent.translation = [0, 0];
    this.videoComponent.visible = true;

    // hs:exclude-from-platform roku
    this.videoComponent.render();
    this.videoComponent.mute = true;
    this.videoComponent.control = VideoControl.Play;
    return this.videoComponent;
  }

  private configureVideoContent(videoContent: ISGNContentNode): void {
    if (this.preferredStream === 0) {
      videoContent.url =
        'https://media.example.com/path/to/protected-manifest.mpd';
    } else {
      videoContent.url =
        'https://media.example.com/path/to/protected-manifest.mpd';
    }
  }

  private configureDRM(videoContent: ISGNContentNode): ISGIHttpAgent {
    // Base headers (no token by default)
    const drmHeaders: Record<string, string> = {
      'Content-Type': 'application/octet-stream',
    };

    if (this.preferredStream === 0) {
      videoContent.drmParams = {
        keySystem: VideoDRMType.Widevine,
        licenseServerURL:
          'https://license.example.com/path/to/drm-license',
      };
    } else {
      videoContent.drmParams = {
        keySystem: VideoDRMType.Widevine,
        licenseServerURL:
          'https://license.example.com/path/to/drm-license',
      };
      drmHeaders['x-dt-auth-token'] =
        '<YOUR_DRM_AUTH_TOKEN>';
    }

    videoContent.drmHeaders = drmHeaders;

    const drmHttpAgent = CreateObject<ISGIHttpAgent>('roHttpAgent');
    drmHttpAgent.SetHeaders(drmHeaders);
    drmHttpAgent.SetCertificatesFile('common:/certs/ca-bundle.crt');
    drmHttpAgent.InitClientCertificates();
    return drmHttpAgent;
  }
}
