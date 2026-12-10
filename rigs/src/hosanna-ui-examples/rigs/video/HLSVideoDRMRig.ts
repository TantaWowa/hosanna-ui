// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HLSVideoDRMRigViewStruct, HLSVideoDRMRig } from '@hs-generated/hosanna-ui-examples/rigs/video/HLSVideoDRMRig-generated-struct';

export { HLSVideoDRMRigViewStruct, HLSVideoDRMRig };



import { ISGIHttpAgent } from '@hs-src/hosanna-bridge-core/brs-api';
import { IROSGNodeEvent, ISGNContentNode, ISGNGroup, ISGNVideo, MediaType, VideoControl, VideoDRMType, VideoErrorCode, VideoState } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseVideoRigView } from './BaseVideoRig';


// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface VideoRigState extends ViewState { }

@view('HLSVideoDRMRig')
export class HLSVideoDRMRigView extends BaseVideoRigView {


  protected override createRenderer(): ISGNGroup {
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    // group.appendChild(this.createVideoComponentForMp4());
    group.appendChild(this.createVideoComponent());
    return group;
  }


  private createVideoComponent(): ISGNGroup {
    this.videoContent = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    this.videoComponent = CreateObject<ISGNVideo>('roSGNode', 'Video');
    this.configureVideoContent(this.videoContent);
    this.videoComponent.drmHttpAgent = this.configureDRM(this.videoContent);
    this.videoComponent.observeFieldScoped('state', (event: IROSGNodeEvent<VideoState>) => {
      const eventData = event.getData();
      console.info(`Video state changed: ${eventData}`);

    });

    this.videoComponent.observeFieldScoped('errorCode', (event: IROSGNodeEvent<VideoErrorCode>) => {
      const eventData = event.getData();
      console.info(`Video error code changed: ${eventData}`);
    });

    this.videoComponent.observeFieldScoped('errorInfo', (event: IROSGNodeEvent<VideoState>) => {
      const eventData = event.getData();
      console.info(`Video error info changed: ${eventData}`);
    });


    this.videoComponent.content = this.videoContent;
    this.videoComponent.mediaType = MediaType.HLS;
    this.videoComponent.width = 1920;
    this.videoComponent.height = 1080;
    this.videoComponent.translation = [0, 0];
    this.videoComponent.visible = true;

    // hs:exclude-from-platform roku
    this.videoComponent.render();
    this.videoComponent.mute = true;
    this.videoComponent.control = VideoControl.Play;
    // this.createControlsForVideoComponent(videoComponent);
    return this.videoComponent;
  }

  private configureVideoContent(videoContent: ISGNContentNode): void {
    videoContent.url = 'https://media.example.com/path/to/protected-playlist.m3u8';

  }

  private configureDRM(videoContent: ISGNContentNode): ISGIHttpAgent {
    // Configure DRM settings for the video component
    videoContent.drmParams = {
      keySystem: VideoDRMType.Widevine,
      licenseServerURL: 'https://license.example.com/path/to/drm-license'
    }

    // Replace this placeholder with a short-lived token from your DRM provider.
    const drmHeaders = {
      "x-dt-auth-token": "<YOUR_DRM_AUTH_TOKEN>",
      "Content-Type": "application/octet-stream"
    }
    videoContent.drmHeaders = drmHeaders;

    const drmHttpAgent = CreateObject<ISGIHttpAgent>('roHttpAgent');
    drmHttpAgent.SetHeaders(drmHeaders);
    drmHttpAgent.SetCertificatesFile("common:/certs/ca-bundle.crt")
    drmHttpAgent.InitClientCertificates()
    return drmHttpAgent;
  }

  private createControlsForVideoComponent(videoComponent: ISGNVideo): void {
    const playButton = document.createElement('button');
    playButton.innerText = 'Play';
    playButton.style.left = videoComponent.translation[0] + 'px';
    playButton.style.top = videoComponent.translation[1] - 20 + 'px';
    playButton.style.position = 'absolute';
    playButton.addEventListener(
      'click',
      () => (videoComponent.control = VideoControl.Play)
    );

    const pauseButton = document.createElement('button');
    pauseButton.innerText = 'Pause';
    pauseButton.style.left = videoComponent.translation[0] + 40 + 'px';
    pauseButton.style.top = videoComponent.translation[1] - 20 + 'px';
    pauseButton.style.position = 'absolute';
    pauseButton.addEventListener(
      'click',
      () => (videoComponent.control = VideoControl.Pause)
    );

    const stopButton = document.createElement('button');
    stopButton.innerText = 'Stop';
    stopButton.style.left = videoComponent.translation[0] + 90 + 'px';
    stopButton.style.top = videoComponent.translation[1] - 20 + 'px';
    stopButton.style.position = 'absolute';
    stopButton.addEventListener(
      'click',
      () => (videoComponent.control = VideoControl.Stop)
    );

    // Add buttons to the document for controlling the video
    document.body.appendChild(playButton);
    document.body.appendChild(pauseButton);
    document.body.appendChild(stopButton);
  }
}
