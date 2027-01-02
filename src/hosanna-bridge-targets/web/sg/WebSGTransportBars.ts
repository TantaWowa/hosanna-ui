/*!
 * Child order, track layout, hash-mark reuse, time formatting and field defaults
 * adapted from TrickPlayBar.ts and ProgressBar.ts in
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
import type { IColor } from '@hs-src/hosanna-bridge-core/brs-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { SGHorizontalAlignment, SGVerticalAlignment, type ISGNProgressBar, type ISGNTrickPlayBar } from '../../common/sg-api';
import { getResolvableFont } from './WebSGFont';
import { WebSGGroup } from './WebSGGroup';
import { WebSGMeasuredLabel } from './WebSGMeasuredLabel';
import { WebSGPoster } from './WebSGPoster';
import { hdScene } from './fontMetrics';
import { effectColor } from './posterEffectStyles';

function timeLabel(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (hours ? hours + ':' + pad(minutes) : minutes) + ':' + pad(Math.floor(seconds % 60));
}

function size(poster: WebSGPoster, width: number, height: number) {
  if (poster.width !== width) poster.width = width;
  if (poster.height !== height) poster.height = height;
}

// Native artwork has an empty URI. Paint its tint on the actual poster so
// applications can inspect, move, hide or replace each child independently.
function tint(poster: WebSGPoster, value: IColor) {
  const color = effectColor(value);
  if (poster.blendColor !== color) poster.blendColor = color;
  if (poster.div) poster.div.style.backgroundColor = color;
}

// A hidden native bar keeps its measured artwork even when the browser
// returns zero clientWidth for the hidden subtree.
class BarPoster extends WebSGPoster {
  override localBoundingRect() {
    if (this.uri) return super.localBoundingRect();
    return { x: 0, y: 0, width: this.width, height: this.height };
  }
}

abstract class TransportBar extends WebSGGroup {
  override focusable = false;
  @sgField trackBlendColor: IColor = -1;
  @sgField filledBarBlendColor: IColor = -1;
  @sgField trackImageUri = '';
  @sgField filledBarImageUri = '';

  // A package resolves the URI through its existing Poster binding.
  setImage = (poster: WebSGPoster, uri: string) => { poster.uri = uri; };

  protected poster(width = 0, height = 0, visible = true) {
    const poster = new BarPoster();
    poster.focusable = false;
    poster.visible = visible;
    size(poster, width, height);
    this.appendChild(poster);
    poster.render();
    poster.div!.style.borderRadius = '999px';
    return poster;
  }

  override mount() {
    super.mount();
    for (const child of this.children) {
      if (child instanceof WebSGGroup && child.div) this.div!.appendChild(child.div);
    }
  }

  protected artwork(name: string, poster: WebSGPoster, uri: string, color: IColor, key?: string) {
    if (key === name + 'ImageUri') this.setImage(poster, uri);
    if (!key || key === name + 'BlendColor' || key === name + 'ImageUri') {
      tint(poster, color);
      if (uri && poster.div) poster.div.style.backgroundColor = '';
    }
  }
}

export class WebSGProgressBar extends TransportBar implements ISGNProgressBar {
  @sgField percentage = 0;
  @sgField emptyBarBlendColor: IColor = -1;
  @sgField emptyBarImageUri = '';

  private readonly track = this.poster();
  private readonly empty = this.poster();
  private readonly fill = this.poster();
  private readonly marker = this.poster(5, 10, false);

  constructor() {
    super();
    this.track.opacity = 0.08;
    this.empty.opacity = 0.06;
    for (const part of [this.track, this.empty, this.fill]) part.div!.style.borderRadius = '3px';
    this.layout();
  }

  override get _subType() { return 'ProgressBar'; }

  protected override prepareRenderAfterFieldChange(key?: string) {
    super.prepareRenderAfterFieldChange(key);
    if (this.marker) this.layout(key);
  }

  private layout(key?: string) {
    this.artwork('track', this.track, this.trackImageUri, this.trackBlendColor, key);
    this.artwork('emptyBar', this.empty, this.emptyBarImageUri, this.emptyBarBlendColor, key);
    this.artwork('filledBar', this.fill, this.filledBarImageUri, this.filledBarBlendColor, key);
    const width = Math.max(0, this.width);
    const height = Math.max(0, this.height);
    if (!key || key === 'width' || key === 'height') {
      size(this.track, width || 32, height || 32);
      size(this.empty, width, height);
      this.marker.translation = [Math.round((width - 5) / 2), ((height || 32) - 10) / 2];
    }
    if (!key || key === 'width' || key === 'height' || key === 'percentage') {
      const fraction = Math.max(0, Math.min(100, this.percentage)) / 100;
      size(this.fill, fraction ? width * fraction : 32, fraction ? height : 32);
      this.fill.visible = fraction > 0;
    }
  }
}

export class WebSGTrickPlayBar extends TransportBar implements ISGNTrickPlayBar {
  @sgField textColor: IColor = 0;
  @sgField thumbBlendColor: IColor = -1;
  @sgField currentTimeMarkerBlendColor: IColor = -1;
  @sgField hashMarkBlendColor: IColor = -1;
  @sgField hashMarkPositions: number[] = [];

  // Video owns the bar even while hidden. Only an open transport display
  // advances the ticker and labels. A standalone bar starts at zero.
  private readonly unit = hdScene() ? 2 / 3 : 1;
  private readonly span = 1716 * this.unit;
  private sized = false;
  private readonly thickness = 18 * this.unit;
  private readonly track = this.poster(this.span, this.thickness);
  private readonly fill = this.poster(this.span, this.thickness);
  private readonly thumb = this.poster();
  private readonly ticker = this.poster();
  private readonly marks: WebSGPoster[] = [];
  private readonly elapsed: WebSGMeasuredLabel;
  private readonly remaining: WebSGMeasuredLabel;
  private readonly live: WebSGMeasuredLabel;
  marksChanged?: (added: WebSGPoster[], removed: WebSGPoster[]) => void;

  constructor() {
    super();
    this.layoutMarks();
    const holder = this.poster(75 * this.unit, 45 * this.unit);
    holder.translation = [(this.span - holder.width) / 2, 33 * this.unit];
    const frame = new WebSGPoster();
    frame.visible = false;
    size(frame, holder.width, holder.height);
    holder.appendChild(frame);
    this.elapsed = this.label('0:00');
    this.remaining = this.label('0:00', true);
    const icon = this.poster(36 * this.unit, 36 * this.unit, false);
    icon.translation = [1585 * this.unit, 36 * this.unit];
    this.live = this.label('LIVE', true);
    this.live.visible = false;
    this.live.translation = [1621 * this.unit, 36 * this.unit];
    this.styleParts();
    this.setPositionTime(0, 0);
    // Before the artwork is measured, immediate reads return the mark
    // center. The first render then accounts for half of its actual width.
    queueMicrotask(() => {
      this.sized = true;
      this.layoutMarks();
    });
  }

  override get _subType() { return 'TrickPlayBar'; }

  private label(text: string, right = false) {
    const label = new WebSGMeasuredLabel();
    label.focusable = false;
    const font = getResolvableFont(text === 'LIVE' ? 'font:LargeSystemFont' : 'font:MediumSystemFont');
    font.size = (text === 'LIVE' ? 45 : 36) * this.unit;
    label.font = font;
    label.text = text;
    label.color = '#fefefeff';
    label.horizAlign = right ? SGHorizontalAlignment.Right : SGHorizontalAlignment.Left;
    label.vertAlign = SGVerticalAlignment.Top;
    label.height = 36 * this.unit;
    this.appendChild(label);
    label.render();
    return label;
  }

  useVideoStyle() {
    this.track.opacity = 0.3;
    tint(this.fill, 0x671dc5ff);
    this.visible = false;
  }

  protected override prepareRenderAfterFieldChange(key?: string) {
    super.prepareRenderAfterFieldChange(key);
    if (!this.live) return;
    if (key === 'hashMarkPositions') this.layoutMarks();
    else this.styleParts(key);
  }

  private styleParts(key?: string) {
    this.artwork('track', this.track, this.trackImageUri, this.trackBlendColor, key);
    this.artwork('filledBar', this.fill, this.filledBarImageUri, this.filledBarBlendColor, key);
    if (key === 'textColor') {
      for (const label of [this.elapsed, this.remaining, this.live]) label.color = effectColor(this.textColor);
    }
    if (!key || key === 'thumbBlendColor') tint(this.thumb, key ? this.thumbBlendColor : 0x671dc5ff);
    if (!key || key === 'currentTimeMarkerBlendColor') tint(this.ticker, this.currentTimeMarkerBlendColor);
    if (key === 'hashMarkBlendColor') for (const mark of this.marks) tint(mark, this.hashMarkBlendColor);
  }

  private layoutMarks() {
    const positions = this.hashMarkPositions.filter(Number.isFinite);
    const targets = positions.length ? positions : [0.25, 0.5, 0.75];
    // Shrinking removes actual children. Growing appends to the end, so the
    // elapsed label can move from child 8 to 6 and stay there after a reset.
    const removed = this.marks.splice(targets.length);
    for (const mark of removed) this.removeChild(mark);
    const added = [];
    for (const [i, fraction] of targets.entries()) {
      let mark = this.marks[i];
      if (!mark) {
        mark = this.poster(10 * this.unit, 10 * this.unit);
        tint(mark, this.hashMarkBlendColor);
        this.marks.push(mark);
        added.push(mark);
      }
      const center = 6 * this.unit + fraction * (this.span - 12 * this.unit);
      mark.translation = [center - (this.sized ? mark.width / 2 : 0), 4 * this.unit];
      mark.visible = !!positions.length;
    }
    if (added.length || removed.length) this.marksChanged?.(added, removed);
  }

  setPositionTime(position: number, duration: number) {
    const seconds = Math.max(0, Math.min(position, duration));
    const offset = duration > 0 ? (seconds / duration) * (this.span - this.thickness) : 0;
    this.elapsed.text = timeLabel(seconds);
    this.remaining.text = timeLabel(duration - seconds);
    const y = 36 * this.unit;
    this.elapsed.translation = [0, y];
    this.remaining.translation = [this.span - this.remaining.localBoundingRect().width, y];
    const clip = Math.floor(offset + this.thickness / 2);
    this.fill.clippingRect = [0, 0, clip, this.thickness];
    this.fill.div!.style.clipPath = 'inset(0 ' + (this.span - clip) * this.getDpiScale() + 'px 0 0)';
    for (const poster of [this.thumb, this.ticker]) {
      size(poster, this.thickness, this.thickness);
      poster.translation = [offset, 0];
    }
  }
}
