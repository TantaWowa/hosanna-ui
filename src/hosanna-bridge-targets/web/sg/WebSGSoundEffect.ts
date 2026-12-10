// hs:exclude-from-platform roku

import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNSoundEffect } from '../../common/sg-api';
import { WebSoundEffectPlayer, WebSoundHandle } from '../lib/audio/WebSoundEffectPlayer';
import { WebSGNode } from './WebSGNode';

export class WebSGSoundEffect extends WebSGNode implements ISGNSoundEffect {
  @sgField uri = '';
  @sgField loadStatus = 'none';
  @sgField state = 'none';
  @sgField volume = 50;

  private currentHandle?: WebSoundHandle;
  private currentControl = 'none';

  override get _subType(): string {
    return 'SoundEffect';
  }

  get control(): string {
    return this.currentControl;
  }

  set control(value: string) {
    this.currentControl = value;
    this.customFields.control = value;
    this['nodeFieldObserverManager']?.notifyChange('control', value);
    if (value === 'play') {
      this.play();
    } else if (value === 'stop') {
      this.stop();
    }
  }

  override render(): void {
    this.loadStatus = this.getLoadStatus();
  }

  private play(): void {
    this.loadStatus = this.getLoadStatus();
    if (this.loadStatus !== 'ready') {
      this.state = 'notready';
      return;
    }

    this.currentHandle?.stop();
    const handle = WebSoundEffectPlayer.play(this.uri, this.volume, () => {
      if (this.currentHandle === handle) {
        this.currentHandle = undefined;
        this.state = 'finished';
      }
    });
    if (!handle) {
      this.state = 'toomanysounds';
      return;
    }
    this.currentHandle = handle;
    this.state = 'playing';
  }

  private stop(): void {
    if (this.currentHandle?.isPlaying()) {
      this.currentHandle.stop();
    }
    this.currentHandle = undefined;
    this.state = 'stopped';
  }

  private getLoadStatus(): string {
    if (this.uri === '') {
      return 'none';
    }
    return 'ready';
  }
}
