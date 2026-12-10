// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ButtonShadowRigViewStruct, ButtonShadowRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/ButtonShadowRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ButtonShadowRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/ButtonShadowRig-generated-struct';
export { ButtonShadowRigViewStruct, ButtonShadowRig };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISGNEffect, ISGNGroup, ISGNNode, ISGNRectangle, SGHorizontalAlignment, SGVerticalAlignment, SGImageLoadDisplayMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Mask } from '@hs-src/hosanna-ui/views/groups/Mask';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

interface ShadowLayer {
  x: number; y: number; blur: number; spread: number;
  linearEffect: string; radialEffect: string;
}
interface ButtonPreset {
  id: string; title: string; text: string; textColor: string;
  surface: { width: number; height: number; cornerRadius: number; fillColor: string; strokeWidth: number };
  backdropProbe: boolean;
  icon?: { uri: string; width: number; height: number };
  surfaceEffect: string; backdropEffect: string; leftStripeEffect: string; rightStripeEffect: string;
  shadows: ShadowLayer[][];
  rings: { width: number; effect: string }[];
  glowEffect?: string;
}
interface ButtonPatch {
  uri: string; translationOffset: [number, number]; sizeOffset: [number, number]; maskUri?: string;
}
interface ButtonFixtures { presets: ButtonPreset[]; compiled: { [key: string]: ButtonPatch } }
interface NativeCounts { assets: number; rectangles: number; effects: number; rotated: number }

const SHADOW_MODES = ['Authored shadows', '4x DIAGNOSTIC (not Figma)', 'OUTER SHADOWS OFF', 'SHADOWS ONLY (4x diagnostic)'];
const APPROACHES = ['linear', 'radial', 'poster', 'native-linear', 'native-radial'];
const STRIPES = ['#F9D98CFF', '#BCD9F4FF', '#F3C3CCFF', '#B4E4D1FF'];

/** Concentrated public-API proof of the native BRS experiment, authored in Hosanna. */
@view('ButtonShadowRig')
export class ButtonShadowRigView extends BaseExampleScreenView<ButtonShadowRigState> {
  protected override showUniversalBackButton = false;
  @state private presetIndex = 0;
  @state private gallery = true;
  @state private nativeOnly = false;
  @state private galleryApproach = 2;
  @state private shadowMode = 0;
  @state private forceFallback = false;
  @state private wide = false;
  @state private light = true;
  @state private showBevel = true;
  @state private supported = false;
  @state private report = '{}';
  private auditIds: string[] = [];
  private auditTimer: ReturnType<typeof setInterval> | undefined;

  override onAppear(): void {
    super.onAppear();
    const probe = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    this.supported = probe.hasField('effect') && CreateObject<ISGNEffect>('roSGNode', 'Effect').supported;
    this.auditTimer = setInterval(() => this.updateReport(), 250);
  }

  override onDisappear(): void {
    if (this.auditTimer !== undefined) clearInterval(this.auditTimer);
    this.auditTimer = undefined;
    super.onDisappear();
  }

  protected override getInitialFocusId(): string { return 'buttonShadowContent'; }

  private fixtures(): ButtonFixtures {
    const fixtures = this.appConfig.get<ButtonFixtures>('buttonShadowFixtures');
    if (!fixtures) throw new Error('Button shadow fixtures are missing');
    return fixtures;
  }

  private label(text: string, x: number, y: number, width: number, height: number, color = '#FFFFFFFF', size = 26): ViewStruct<ViewState> {
    return Label({ text, width, height, color, fontKey: `Medium,${size}` }).translation([x, y]);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    this.auditIds = [];
    const preset = this.fixtures().presets[this.presetIndex];
    const status = `Effect=${this.supported} | ${this.forceFallback ? 'FORCED EFFECTS OFF / IMAGE FALLBACK' : 'AUTO'} | ${SHADOW_MODES[this.shadowMode]}`;
    const content: ViewStruct<ViewState>[] = [
      Rectangle({ width: 1920, height: 1080, color: '#303043FF' }),
      this.label(this.nativeOnly ? 'Hosanna native buttons - Rectangles + Effects only' : 'Hosanna hybrid and fully native buttons', 96, 40, 1728, 60, '#FFFFFFFF', 38),
      Label({ id: 'buttonShadowStatus', text: status, width: 1728, height: 42, fontKey: 'Medium,24', color: '#BBD8FFFF' }).translation([96, 108]),
    ];
    if (this.gallery) {
      const presets = this.fixtures().presets;
      for (let index = 0; index < presets.length; index++) {
        const item = presets[index];
        const approach = APPROACHES[this.galleryApproach];
        content.push(this.panel(`buttonShadowPanel${index}`, `${index + 1}  ${item.title}`, item, approach,
          96 + index % 3 * 576, 176 + Math.floor(index / 3) * 254, 552, 238, item.surface.width, true, index === this.presetIndex));
      }
    } else {
      const width = this.wide ? 688 : preset.surface.width;
      content.push(Label({ id: 'buttonShadowSelection', text: `${this.presetIndex + 1}/9 ${preset.title} | width=${width} | bevel=${this.showBevel} | ${preset.id}`,
        width: 1728, height: 44, fontKey: 'Medium,24', color: '#BBD8FFFF' }).translation([96, 170]));
      const approaches = this.nativeOnly ? ['native-linear', 'native-radial'] : ['reference', 'linear', 'native-linear', 'poster', 'radial', 'native-radial'];
      const titles = this.nativeOnly ? ['Native surface + linear shadow', 'Native surface + radial shadow']
        : ['1  Image baseline', '2  Hybrid linear', '3  Fully native linear', '4  Shadow Poster', '5  Hybrid radial', '6  Fully native radial'];
      for (let index = 0; index < approaches.length; index++) {
        const columns = this.nativeOnly ? 2 : 3;
        content.push(this.panel(`buttonShadowPanel${index}`, titles[index], preset, approaches[index],
          96 + index % columns * (this.nativeOnly ? 896 : 576), 254 + Math.floor(index / columns) * 340,
          this.nativeOnly ? 832 : 552, 304, width, false, false));
      }
      if (this.nativeOnly) content.push(this.label('No shape images or masks. Gradients approximate blurred shadows; backdrop blur is omitted.', 96, 650, 1728, 90, '#BBD8FFFF'));
    }
    content.push(this.label(this.gallery
      ? 'D-pad: choose  OK: compare  Play: method  Rewind: shadows  *: effects  Replay: backdrop'
      : 'L/R: style  OK: resize  Up: effects  Down: backdrop  Play: bevel  Rewind: shadows  Back: gallery', 96, 946, 1728, 40, '#FFFFFFFF', 23));
    content.push(this.label('Forward: native / hybrid. Native uses no images/masks; glass restores only this known backdrop. No backdrop blur.', 96, 988, 1728, 36, '#BBD8FFFF', 21));
    content.push(Label({ id: 'buttonShadowReport', text: this.report, width: 1728, height: 32, fontKey: 'Medium,12', color: '#BBD8FFFF' }).translation([96, 1030]));
    return [Group(content).id('buttonShadowContent').width(1920).height(1080).canReceiveFocus(true).isInitialFocus()
      .onInputEvent(event => this.onInputEvent(event))];
  }

  private panel(id: string, title: string, preset: ButtonPreset, approach: string, x: number, y: number,
    panelWidth: number, panelHeight: number, width: number, gallery: boolean, selected: boolean): ViewStruct<ViewState> {
    const height = preset.surface.height;
    const isNative = approach === 'native-linear' || approach === 'native-radial';
    const bodyId = `${id}Body-${preset.id}-${approach}`;
    if (isNative) this.auditIds.push(bodyId);
    const body = isNative ? this.nativeButton(preset, approach, width, id) : this.hybridButton(preset, approach, width, id);
    const color = this.light ? '#172A40FF' : '#FFFFFFFF';
    const scale = this.nativeOnly && !gallery ? 1 : 0.72;
    const views = [
      Rectangle({ width: panelWidth, height: panelHeight, color: this.panelColor() }),
      this.label(title, 24, 10, panelWidth - 44, 46, color, gallery ? 25 : 26),
      Group(body).id(bodyId).width(width).height(height).canReceiveFocus(false).scale([scale, scale]).translation([28, gallery ? 90 : 94]),
    ];
    if (selected) views.push(Rectangle({ width: 16, height: panelHeight, color: '#48E5E8FF' }));
    if (!gallery) {
      const caption = isNative ? (this.effectsEnabled() ? 'Zero shape images or masks' : 'Effects off; no image fallback')
        : approach === 'reference' ? 'Surface image + baked shadow' : this.effectsEnabled() && approach !== 'poster' ? 'Native gradient + surface PNG' : 'Shadow PNG + surface PNG';
      views.push(Label({ text: caption, width: panelWidth - 56, height: 80, color, wrap: true, maxLines: 2, fontKey: 'Medium,22' }).translation([28, 218]));
    }
    return Group(views).id(id).width(panelWidth).height(panelHeight).canReceiveFocus(false).translation([x, y]);
  }

  private panelColor(): string { return this.light ? '#EEF3FAFF' : '#25364CFF'; }
  private effectsEnabled(): boolean { return this.supported && !this.forceFallback; }

  private shadows(preset: ButtonPreset, approach: string, width: number): ViewStruct<ViewState>[] {
    if (this.shadowMode === 2) return [];
    const views: ViewStruct<ViewState>[] = [];
    const layers = preset.shadows[this.shadowMode === 0 ? 0 : 1];
    for (const layer of layers) {
      const reach = layer.blur + layer.spread;
      const radial = approach === 'radial' || approach === 'native-radial';
      views.push(Rectangle({ width: width + (radial ? reach * 2 : 0), height: preset.surface.height + (radial ? reach * 2 : layer.blur),
        color: '#00000000', effectStyleKey: radial ? layer.radialEffect : layer.linearEffect })
        .translation([layer.x - (radial ? reach : 0), layer.y - (radial ? reach : 0)]));
    }
    return views;
  }

  private bevel(preset: ButtonPreset, width: number): ViewStruct<ViewState>[] {
    const views: ViewStruct<ViewState>[] = [];
    if (!this.showBevel) return views;
    if (preset.glowEffect) views.push(Rectangle({ width, height: preset.surface.height, color: '#00000000', effectStyleKey: preset.glowEffect }));
    for (const ring of preset.rings) views.push(Rectangle({ width: width - ring.width * 2, height: preset.surface.height - ring.width * 2,
      color: '#00000000', effectStyleKey: ring.effect }).translation([ring.width, ring.width]));
    return views;
  }

  private probe(preset: ButtonPreset, width: number, inside: boolean): ViewStruct<ViewState>[] {
    const views: ViewStruct<ViewState>[] = [];
    for (let index = 0; index < STRIPES.length; index++) {
      const left = -16 + index * (width + 32) / 4;
      const right = left + (width + 32) / 4;
      views.push(Rectangle({ width: inside ? Math.min(width, right) - Math.max(0, left) : right - left,
        height: preset.surface.height + (inside ? 0 : 60), color: STRIPES[index],
        effectStyleKey: inside ? (index === 0 ? preset.leftStripeEffect : index === 3 ? preset.rightStripeEffect : undefined) : undefined })
        .translation([inside ? Math.max(0, left) : left, inside ? 0 : -12]));
    }
    return views;
  }

  private nativeButton(preset: ButtonPreset, approach: string, width: number, scope: string): ViewStruct<ViewState>[] {
    const height = preset.surface.height;
    const views = preset.backdropProbe ? this.probe(preset, width, false) : [];
    if (!this.effectsEnabled()) {
      views.push(this.label('Effects disabled', 0, 0, width, 120, this.light ? '#172A40FF' : '#FFFFFFFF', 22));
      return views;
    }
    views.push(...this.shadows(preset, approach, width));
    if (this.shadowMode === 3) return views;
    // Restore this controlled backdrop, not arbitrary backdrop sampling/blur.
    if (preset.surface.fillColor.slice(-2) !== 'FF') {
      if (preset.backdropProbe) views.push(...this.probe(preset, width, true));
      else views.push(Rectangle({ width, height, color: this.panelColor(), effectStyleKey: preset.backdropEffect }));
    }
    const stroke = preset.surface.strokeWidth;
    views.push(Rectangle({ width: width - stroke * 2, height: height - stroke * 2, color: preset.surface.fillColor,
      effectStyleKey: preset.surfaceEffect }).translation([stroke, stroke]));
    views.push(...this.bevel(preset, width));
    if (preset.icon) {
      const bars = [[width / 2 - 32, height / 2 - 4, 64, 0], [width / 2 - 6.625, height / 2 - 20, 45.25, -Math.PI / 4], [width / 2 - 6.625, height / 2 + 12, 45.25, Math.PI / 4]];
      // Arrow bars are distinct logical layers, never positional backdrop stripes.
      for (let index = 0; index < bars.length; index++) {
        const bar = bars[index];
        views.push(Rectangle({ id: `${scope}Arrow${index}`, width: bar[2], height: 8, color: '#FFFFFFFF', effectStyleKey: 'buttonShadow-arrow',
          rotation: bar[3], scaleRotateCenter: [bar[2] / 2, 4] }).translation([bar[0], bar[1]]));
      }
    } else views.push(this.buttonLabel(preset, width));
    return views;
  }

  private patch(key: string, width: number, height: number, scope: string): ViewStruct<ViewState> {
    const patch = this.fixtures().compiled[key];
    return Image({ id: `${scope}Patch-${key}`, width: width + patch.sizeOffset[0], height: height + patch.sizeOffset[1], imageUri: patch.uri,
      loadSync: true, loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill }).translation(patch.translationOffset);
  }

  private buttonLabel(preset: ButtonPreset, width: number): ViewStruct<ViewState> {
    return Label({ text: preset.text, width, height: preset.surface.height, color: preset.textColor,
      horizontalAlignment: SGHorizontalAlignment.Center, verticalAlignment: SGVerticalAlignment.Center, fontKey: 'MediumBold,28' });
  }

  private hybridButton(preset: ButtonPreset, approach: string, width: number, scope: string): ViewStruct<ViewState>[] {
    const views = preset.backdropProbe ? this.probe(preset, width, false) : [];
    const diagnostic = this.shadowMode === 1 || this.shadowMode === 3;
    const shadow = `${preset.id}${diagnostic ? 'DiagnosticShadow' : 'Shadow'}`;
    const height = preset.surface.height;
    if (approach === 'reference') {
      const key = this.shadowMode === 3 ? shadow : this.shadowMode === 2 ? `${preset.id}Surface` : `${preset.id}${diagnostic ? 'DiagnosticReference' : 'Reference'}`;
      views.push(this.patch(key, width, height, scope));
    } else {
      if (this.shadowMode !== 2) {
        if (this.effectsEnabled() && approach !== 'poster') views.push(...this.shadows(preset, approach, width));
        else views.push(this.patch(shadow, width, height, scope));
      }
      if (this.shadowMode === 3) return views;
      if (preset.backdropProbe) {
        const patch = this.fixtures().compiled[`${preset.id}${this.wide && !this.gallery ? 'WideSurface' : 'Surface'}`];
        if (!patch.maskUri) throw new Error('Translucent probe mask is missing');
        views.push(Mask(this.probe(preset, width, false)).width(width).height(height).canReceiveFocus(false).maskUri(patch.maskUri).maskSize([width, height]).clippingRect([0, 0, width, height]));
      }
      views.push(this.patch(`${preset.id}Surface`, width, height, scope));
      if (this.effectsEnabled()) views.push(...this.bevel(preset, width));
    }
    if (this.shadowMode !== 3) {
      if (preset.icon) views.push(Image({ width: preset.icon.width, height: preset.icon.height, imageUri: preset.icon.uri, loadSync: true })
        .translation([(width - preset.icon.width) / 2, (height - preset.icon.height) / 2]));
      else views.push(this.buttonLabel(preset, width));
    }
    return views;
  }

  override onInputEvent(event: HsInputEvent): void {
    if (!event.isKeyPress) { super.onInputEvent(event); return; }
    const key = event.key;
    const count = this.fixtures().presets.length;
    let handled = true;
    if (key === Key.FastForward) {
      this.nativeOnly = !this.nativeOnly;
      this.galleryApproach = this.nativeOnly ? 3 : 2;
      this.forceFallback = false;
    } else if (key === Key.Rewind) this.shadowMode = (this.shadowMode + 1) % SHADOW_MODES.length;
    else if (key === Key.Ok) {
      if (this.gallery) { this.gallery = false; this.wide = false; }
      else this.wide = !this.wide;
    } else if (key === Key.Play) {
      if (this.gallery) this.galleryApproach = this.nativeOnly ? 3 + (this.galleryApproach - 2) % 2 : (this.galleryApproach + 1) % APPROACHES.length;
      else this.showBevel = !this.showBevel;
    } else if (this.gallery) {
      if (key === Key.Left && this.presetIndex % 3 > 0) this.presetIndex--;
      else if (key === Key.Right && this.presetIndex % 3 < 2 && this.presetIndex + 1 < count) this.presetIndex++;
      else if (key === Key.Up && this.presetIndex >= 3) this.presetIndex -= 3;
      else if (key === Key.Down && this.presetIndex + 3 < count) this.presetIndex += 3;
      else if (key === Key.Options) this.forceFallback = !this.forceFallback;
      else if (key === Key.Replay) this.light = !this.light;
      else if (key === Key.Left || key === Key.Right || key === Key.Up || key === Key.Down) handled = true;
      else handled = false;
    } else {
      if (key === Key.Left) this.presetIndex = (this.presetIndex + count - 1) % count;
      else if (key === Key.Right) this.presetIndex = (this.presetIndex + 1) % count;
      else if (key === Key.Up) this.forceFallback = !this.forceFallback;
      else if (key === Key.Down) this.light = !this.light;
      else handled = false;
    }
    if (handled) event.preventDefault = true;
    super.onInputEvent(event);
  }

  protected override handleBackAction(): void {
    if (!this.gallery) this.gallery = true;
    else super.handleBackAction();
  }

  private countNative(node: ISGNNode): NativeCounts {
    const kind = node.subtype();
    const result = { assets: kind === 'Poster' || kind === 'MaskGroup' ? 1 : 0, rectangles: kind === 'Rectangle' ? 1 : 0,
      effects: node.hasField('effect') && (node as ISGNRectangle).effect ? 1 : 0,
      rotated: node.hasField('rotation') && (node as ISGNGroup).rotation !== 0 ? 1 : 0 };
    for (let index = 0; index < node.getChildCount(); index++) {
      const child = this.countNative(node.getChild(index));
      result.assets += child.assets; result.rectangles += child.rectangles; result.effects += child.effects;
      result.rotated += child.rotated;
    }
    return result;
  }

  private updateReport(): void {
    const native: NativeCounts[] = [];
    for (const id of this.auditIds) {
      const renderer = this.getSubView(id, true)?.renderer;
      if (renderer) native.push(this.countNative(renderer));
    }
    const report = JSON.stringify({ preset: this.fixtures().presets[this.presetIndex].id, gallery: this.gallery, nativeOnly: this.nativeOnly,
      supported: this.supported, forceFallback: this.forceFallback, wide: this.wide, light: this.light, bevel: this.showBevel, shadowMode: this.shadowMode, native });
    if (report !== this.report) {
      this.report = report;
      console.info('HOSANNA_BUTTON_SHADOW', report);
    }
  }
}
