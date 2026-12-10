// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VideoRigViewStruct, VideoRig } from '@hs-generated/hosanna-ui-examples/rigs/video/VideoRig-generated-struct';

export { VideoRigViewStruct, VideoRig };


import { ISGNContentNode, ISGNGroup, ISGNVideo, MediaType, VideoControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseVideoRigView } from './BaseVideoRig';


// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface VideoRigState extends ViewState {}

@view('VideoRig')
export class VideoRigView extends BaseVideoRigView {

  protected createRenderer(): ISGNGroup {
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    // group.appendChild(this.createVideoComponentForMp4());
    group.appendChild(this.createVideoComponentForHls());
    return group;
  }



  private createVideoComponentForHls(): ISGNGroup {
    this.videoComponent = CreateObject<ISGNVideo>('roSGNode', 'Video');
    this.videoContent = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');

    // m3u8 - 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8';       device ok, stream tester ok, web ok
    //fmp4 m3u8 https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8,       device ok, stream tester ok, web ok
    //mp4 m3u8  https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.mp4/.m3u8,       device ok, stream tester ok, web ok
    // dolby vod http://d3rlna7iyyu8wu.cloudfront.net/skip_armstrong/skip_armstrong_stereo_subs.m3u8                        device error, stream tester error, web error
    // azure hlsv4 m3u8 http://amssamples.streaming.mediaservices.windows.net/69fbaeba-8e92-4740-aedc-ce09ae945073/AzurePromo.ism/manifest(format=m3u8-aapl) /device not loading, stream tester not loading, web not loading
    // https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8                                                                    device ok, stream tester ok, web ok
    // mpeg4 https://test-streams.mux.dev/pts_shift/master.m3u8                                                             device ok, stream tester ok, web ok
    // ad-insertion https://test-streams.mux.dev/dai-discontinuity-deltatre/manifest.m3u8                                   device ok, stream tester ok, web ok

    this.videoContent.url = 'https://test-streams.mux.dev/dai-discontinuity-deltatre/manifest.m3u8';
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
