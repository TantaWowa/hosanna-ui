// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SceneGraphAudioRigViewStruct, SceneGraphAudioRig } from '@hs-generated/hosanna-ui-examples/rigs/audio/SceneGraphAudioRig-generated-struct';

export { SceneGraphAudioRigViewStruct, SceneGraphAudioRig };

import { AudioControl, AudioState, IROSGNodeEvent, ISGNAudio, ISGNContentNode, ISGNSoundEffect } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const MUSIC_URI = 'pkg:/assets/audio/rigs/sound-rig/music.mp3';
const SFX_URI = 'pkg:/assets/audio/rigs/sound-rig/sfx-1.wav';

export interface SceneGraphAudioRigState extends ViewState {
  audioState?: AudioState;
  position?: number;
  duration?: number;
  contentIndex?: number;
  loopEnabled?: boolean;
  muteEnabled?: boolean;
  lastAction?: string;
  errorText?: string;
}

@view('SceneGraphAudioRig')
export class SceneGraphAudioRigView extends BaseExampleScreenView<SceneGraphAudioRigState> {
  private readonly audioNode: ISGNAudio;
  private readonly soundEffectNode: ISGNSoundEffect;

  @state private audioState: AudioState = AudioState.Stopped;
  @state private position = 0;
  @state private duration = 0;
  @state private contentIndex = 0;
  @state private loopEnabled = false;
  @state private muteEnabled = false;
  @state private lastAction = 'playlist loaded';
  @state private errorText = '';

  constructor() {
    super();
    this.audioNode = CreateObject<ISGNAudio>('roSGNode', 'Audio');
    this.soundEffectNode = CreateObject<ISGNSoundEffect>('roSGNode', 'SoundEffect');
    this.soundEffectNode.uri = SFX_URI;
    this.soundEffectNode.volume = 70;
    this.audioNode.notificationInterval = 0.25;
    this.audioNode.observeField('state', this.onAudioState.bind(this));
    this.audioNode.observeField('position', this.onAudioPosition.bind(this));
    this.audioNode.observeField('duration', this.onAudioDuration.bind(this));
    this.audioNode.observeField('contentIndex', this.onContentIndex.bind(this));
    this.audioNode.observeField('errorMsg', this.onErrorMessage.bind(this));
    this.loadPlaylist();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const titleWidth = 1000;
    const panelWidth = 900;
    const left = 100;
    const top = 100;

    return [
      Group([
        Rectangle({ color: '#111827' }).size(1920, 1080),
        VGroup([
          Label({ text: 'SceneGraph Audio' })
            .width(titleWidth)
            .height(48)
            .fontKey('pkg:/assets/fonts/Roboto-Bold.ttf,42'),
          Label({ text: `state: ${this.audioState}   position: ${formatTime(this.position)} / ${formatTime(this.duration)}` })
            .width(panelWidth)
            .height(40)
            .fontKey('pkg:/assets/fonts/Roboto-Medium.ttf,28'),
          Label({ text: `index: ${this.contentIndex}   loop: ${this.loopEnabled ? 'on' : 'off'}   mute: ${this.muteEnabled ? 'on' : 'off'}` })
            .width(panelWidth)
            .height(36)
            .fontKey('pkg:/assets/fonts/Roboto-Medium.ttf,24')
            .color('#d1d5db'),
          Label({ text: `last: ${this.lastAction}` })
            .width(panelWidth)
            .height(36)
            .fontKey('pkg:/assets/fonts/Roboto-Medium.ttf,24')
            .color('#93c5fd'),
          Label({ text: this.errorText === '' ? 'error: none' : `error: ${this.errorText}` })
            .width(panelWidth)
            .height(36)
            .fontKey('pkg:/assets/fonts/Roboto-Medium.ttf,24')
            .color(this.errorText === '' ? '#9ca3af' : '#fca5a5'),
          VGroup([
            HGroup([
              this.commandButton('Load Track', 190, () => this.loadSingleTrack(), true),
              this.commandButton('Load Playlist', 220, () => this.loadPlaylist()),
              this.commandButton('Prebuffer', 190, () => this.sendControl(AudioControl.Prebuffer)),
            ]).itemSpacing(16),
            HGroup([
              this.commandButton('Play', 150, () => this.sendControl(AudioControl.Play)),
              this.commandButton('Pause', 150, () => this.sendControl(AudioControl.Pause)),
              this.commandButton('Resume', 170, () => this.sendControl(AudioControl.Resume)),
              this.commandButton('Stop', 150, () => this.sendControl(AudioControl.Stop)),
              this.commandButton('Replay', 170, () => this.sendControl(AudioControl.Replay)),
            ]).itemSpacing(16),
            HGroup([
              this.commandButton('Seek +10', 170, () => this.seekBy(10)),
              this.commandButton('Seek 0', 150, () => this.seekTo(0)),
              this.commandButton('Skip', 150, () => this.sendControl(AudioControl.SkipContent)),
              this.commandButton('SFX', 130, () => this.playSoundEffect()),
              this.commandButton(this.loopEnabled ? 'Loop Off' : 'Loop On', 170, () => this.toggleLoop()),
              this.commandButton(this.muteEnabled ? 'Unmute' : 'Mute', 150, () => this.toggleMute()),
            ]).itemSpacing(16),
          ]).itemSpacing(18),
        ])
          .translation([left, top])
          .itemSpacing(18),
      ]),
    ];
  }

  override onUnmount(): void {
    this.audioNode.control = AudioControl.Stop;
    this.soundEffectNode.control = 'stop';
    super.onUnmount();
  }

  private commandButton(text: string, width: number, onClick: () => void, initialFocus = false): ViewStruct<ViewState> {
    const id = `sceneGraphAudio${text.replace(/[^A-Za-z0-9]/g, '')}Button`;
    const button = Button({ id, text, width, height: 54 }).onClick(onClick);
    return initialFocus ? button.isInitialFocus() : button;
  }

  private sendControl(control: AudioControl): void {
    this.audioNode.control = control;
    this.lastAction = control;
  }

  private seekBy(deltaSeconds: number): void {
    const maxPosition = this.duration > 0 ? this.duration : this.position + deltaSeconds;
    this.seekTo(Math.min(maxPosition, this.position + deltaSeconds));
  }

  private seekTo(position: number): void {
    this.audioNode.seek = Math.max(0, position);
    this.lastAction = `seek ${formatTime(position)}`;
  }

  private toggleLoop(): void {
    this.loopEnabled = !this.loopEnabled;
    this.audioNode.loop = this.loopEnabled;
    this.lastAction = this.loopEnabled ? 'loop on' : 'loop off';
  }

  private toggleMute(): void {
    this.muteEnabled = !this.muteEnabled;
    this.audioNode.mute = this.muteEnabled;
    this.lastAction = this.muteEnabled ? 'mute on' : 'mute off';
  }

  private playSoundEffect(): void {
    this.soundEffectNode.control = 'stop';
    this.soundEffectNode.control = 'play';
    this.lastAction = 'sound effect play';
  }

  private loadSingleTrack(): void {
    this.audioNode.contentIsPlaylist = false;
    this.audioNode.contentIndex = 0;
    this.audioNode.content = this.createContent(MUSIC_URI);
    this.contentIndex = 0;
    this.lastAction = 'single track loaded';
  }

  private loadPlaylist(): void {
    const playlist = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    playlist.appendChild(this.createContent(MUSIC_URI));
    playlist.appendChild(this.createContent(MUSIC_URI));
    playlist.appendChild(this.createContent(SFX_URI));
    this.audioNode.contentIsPlaylist = true;
    this.audioNode.contentIndex = 0;
    this.audioNode.content = playlist;
    this.contentIndex = 0;
    this.lastAction = 'playlist loaded';
  }

  private createContent(url: string): ISGNContentNode {
    const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    content.url = url;
    return content;
  }

  private onAudioState(event: IROSGNodeEvent<AudioState>): void {
    this.audioState = event.getData();
  }

  private onAudioPosition(event: IROSGNodeEvent<number>): void {
    this.position = event.getData();
  }

  private onAudioDuration(event: IROSGNodeEvent<number>): void {
    this.duration = event.getData();
  }

  private onContentIndex(event: IROSGNodeEvent<number>): void {
    this.contentIndex = event.getData();
  }

  private onErrorMessage(event: IROSGNodeEvent<string>): void {
    this.errorText = event.getData() || '';
  }
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0:00';
  }
  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = wholeSeconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, '0')}`;
}
