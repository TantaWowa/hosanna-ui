// hs:exclude-from-platform roku
/*!
 * Adapted field defaults and control dispatch from SoundEffect.ts in
 * https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes
 *
 * MIT License
 *
 * Copyright (c) 2019-2026, Marcelo Lv Cabral
 * Copyright (c) 2018-2021, Sean Barag for original BRS parser/interpreter code
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNSoundEffect } from '../../common/sg-api';
import { WebSoundEffectPlayer, WebSoundHandle } from '../lib/audio/WebSoundEffectPlayer';
import { audioSession } from './audioResources';
import { WebSGNode } from './WebSGNode';

export class WebSGSoundEffect extends WebSGNode implements ISGNSoundEffect {
  override focusable = false;
  @sgField loadStatus = 'none';
  @sgField state = 'none';

  readPackage?: (uri: string) => Blob | undefined;
  private readonly session = audioSession(this.getScene() ?? GetGlobalAA());
  private currentHandle?: WebSoundHandle;
  private blob?: Blob;
  private objectUrl?: string;

  constructor() {
    super();
    this.customFields.control = 'none';
    this.customFields.volume = 50;
    this.customFields.uri = '';
  }

  override get _subType(): string {
    return 'SoundEffect';
  }

  get volume(): number {
    return this.customFields.volume;
  }

  set volume(value: number) {
    if (!Number.isFinite(value) || value < 0 || value > 100 || this.volume === value) return;
    this.customFields.volume = Math.trunc(value);
    this.nodeFieldObserverManager.notifyChange('volume', this.volume);
  }

  get uri(): string {
    return this.customFields.uri;
  }

  set uri(value: string) {
    if (this.session.closed || (this.uri === value && this.loadStatus !== 'failed')) return;
    this.stop();
    this.customFields.uri = value;
    this.blob = value ? this.readPackage?.(value) : undefined;
    const status = !value ? 'none' : this.readPackage && !this.blob ? 'failed' : 'ready';
    if (status !== this.loadStatus) this.loadStatus = status;
    if (!this.uri && this.state !== 'none') this.state = 'none';
    this.nodeFieldObserverManager.notifyChange('uri', this.uri);
  }

  get control(): string {
    return this.customFields.control;
  }

  set control(value: string) {
    if (this.session.closed) return;
    const command = value.toLowerCase();
    this.customFields.control = ['play', 'stop', 'none'].includes(command) ? command : '';
    if (command === 'play' && this.uri) this.play();
    if (command === 'stop') {
      this.stop();
      if (this.volume && this.state === 'playing') this.state = 'stopped';
    }
    this.nodeFieldObserverManager.notifyChange('control', this.control);
  }

  override unmount(): void {
    this.stop();
    super.unmount();
  }

  private play(): void {
    if (this.loadStatus !== 'ready') {
      this.state = 'notready';
      return;
    }

    this.stop();
    if (this.blob) this.objectUrl = URL.createObjectURL(this.blob);
    const handle = WebSoundEffectPlayer.play(this.objectUrl ?? this.uri, this.volume, failed => {
      if (this.currentHandle !== handle) return;
      this.stop();
      // On Ultra OS 16.0.4 a muted effect does release its stream, but
      // neither the end nor stop clears its last published playing state.
      if (failed) {
        this.loadStatus = 'failed';
        if (this.loadStatus === 'failed') this.state = 'notready';
      } else if (this.volume) this.state = 'finished';
    });
    if (!handle) {
      this.stop();
      this.state = 'toomanysounds';
      return;
    }
    this.currentHandle = handle;
    this.session.active.add(this);
    this.state = 'playing';
  }

  private stop(): void {
    const handle = this.currentHandle;
    this.currentHandle = undefined;
    handle?.stop();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = undefined;
    this.session.active.delete(this);
  }
}
