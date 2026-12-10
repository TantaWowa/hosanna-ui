// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PosterEffectRigViewStruct, PosterEffectRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/PosterEffectRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { PosterEffectRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/PosterEffectRig-generated-struct';
export { PosterEffectRigViewStruct, PosterEffectRig };

import { ISGNEffect, ISGNGroup, ISGNPoster, SGGradientStyle, SGImageLoadDisplayMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const POSTER_URI = 'pkg:/assets/images/rigs/paris.jpg';
const POSTER_WIDTH = 300;
const POSTER_HEIGHT = 170;
const CAPTIONS = [
  'shaderCompatible: false',
  'true before uri · dynamic',
  'true after bitmap is ready',
  'TL / TR / BR / BL radii',
  'Border + 8px padding',
  'Linear content gradient',
  'Radial content gradient',
  'Gradient border only',
];

/** Exercises public SceneGraph fields directly, including their assignment order. */
@view('PosterEffectRig')
export class PosterEffectRigView extends BaseExampleScreenView<PosterEffectRigState> {
  @state private status = 'Preparing Poster effects';
  @state private report = '{}';
  private samples: ISGNGroup | undefined;
  private posters: ISGNPoster[] = [];
  private effects: ISGNEffect[] = [];
  private available = false;
  private supported = false;
  private lateApplied = false;
  private mode = 'initial';
  private reportTimer: ReturnType<typeof setInterval> | undefined;

  override onAppear(): void {
    super.onAppear();
    this.createSamples();
    this.updateReport();
    this.reportTimer = setInterval(() => this.updateReport(), 100);
  }

  override onDisappear(): void {
    if (this.reportTimer !== undefined) clearInterval(this.reportTimer);
    this.reportTimer = undefined;
    if (this.samples) this.renderer?.removeChild(this.samples);
    this.samples = undefined;
    this.posters = [];
    this.effects = [];
    super.onDisappear();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const views: ViewStruct<ViewState>[] = [
      Rectangle({ width: 1920, height: 1080, color: '#10243A' }),
      Label({ id: 'posterEffectTitle', text: 'Poster Effect · Roku OS 16', width: 1700, height: 60, fontKey: 'LargeBold,42' }).translation([120, 85]),
      Label({ id: 'posterEffectStatus', text: this.status, width: 1680, height: 52, fontKey: 'Medium,25' }).translation([120, 145]),
      Label({ text: 'Portable order: shaderCompatible before uri. Some native builds also round unprepared images.', width: 1680, height: 50, fontKey: 'Medium,24' }).translation([120, 735]),
      HGroup([
        Button({ id: 'posterEffectMutate', text: 'Mutate effect', width: 300, height: 64 }).isInitialFocus().onClick(() => this.mutateEffect()),
        Button({ id: 'posterEffectReplace', text: 'Replace effect', width: 300, height: 64 }).onClick(() => this.replaceEffect()),
        Button({ id: 'posterEffectRemove', text: 'Remove effect', width: 300, height: 64 }).onClick(() => this.removeEffect()),
        Button({ id: 'posterEffectRestore', text: 'Restore effect', width: 300, height: 64 }).onClick(() => this.restoreEffect()),
      ]).itemSpacing(32).translation([120, 800]),
      Label({ text: 'Controls change the second image. Four radii run clockwise from top left on the tested Roku.', width: 1680, height: 48, fontKey: 'Medium,24' }).translation([120, 895]),
      Label({ id: 'posterEffectReport', text: this.report, width: 1680, height: 72, maxLines: 3, wrap: true, fontKey: 'Medium,13' }).translation([120, 955]),
    ];
    for (let index = 0; index < CAPTIONS.length; index++) {
      views.push(Label({ text: CAPTIONS[index], width: 375, height: 48, fontKey: 'Medium,24' })
        .translation([120 + (index % 4) * 410, index < 4 ? 210 : 475]));
    }
    return views;
  }

  private createSamples(): void {
    if (!this.renderer || this.samples) return;
    this.samples = this.renderer.createChild<ISGNGroup>('Group');
    this.samples.id = 'posterEffectSamples';
    this.mode = 'initial';
    this.lateApplied = false;
    for (let index = 0; index < CAPTIONS.length; index++) {
      const poster = this.samples.createChild<ISGNPoster>('Poster');
      poster.id = `posterEffectSample${index}`;
      poster.translation = [120 + (index % 4) * 410, index < 4 ? 270 : 535];
      poster.width = POSTER_WIDTH;
      poster.height = POSTER_HEIGHT;
      poster.loadDisplayMode = SGImageLoadDisplayMode.ScaleToFill;
      this.posters.push(poster);
    }
    // Inspect an existing node before creating Effect: older Roku OS versions
    // do not expose these Poster fields or the Effect node type.
    this.available = this.posters[0].hasField('effect') && this.posters[0].hasField('shaderCompatible');
    this.supported = false;
    if (this.available) {
      for (let index = 0; index < this.posters.length; index++) {
        const effect = CreateObject<ISGNEffect>('roSGNode', 'Effect');
        this.effects.push(effect);
        this.posters[index].effect = effect;
        this.posters[index].shaderCompatible = index !== 0 && index !== 2;
      }
      this.supported = this.effects[0].supported === true;
      this.effects[0].borderRadius = [52];
      this.effects[1].borderRadius = [52];
      this.effects[2].borderRadius = [52];
      this.effects[3].borderRadius = [12, 64, 24, 48];
      this.effects[4].borderRadius = [32];
      this.effects[4].borderWidth = 10;
      this.effects[4].borderPadding = 8;
      this.effects[4].borderColor = '#FFFFFFFF';
      this.effects[5].gradientStyle = SGGradientStyle.Linear;
      this.effects[5].gradientColors = ['#10243ACC', '#00C8FFA0'];
      this.effects[5].gradientStops = [0, 1];
      this.effects[5].gradientAngle = 90;
      this.effects[6].gradientStyle = SGGradientStyle.Radial;
      this.effects[6].gradientColors = ['#FFFFFFFF', '#FFFFFF00'];
      this.effects[6].gradientCentre = [0.35, 0.35];
      this.effects[6].gradientRadius = [0.7, 0.9];
      this.effects[7].borderRadius = [32];
      this.effects[7].borderWidth = 12;
      this.effects[7].gradientStyle = SGGradientStyle.Linear;
      this.effects[7].gradientColors = ['#FF00FFFF', '#00FFFFFF'];
      this.effects[7].gradientAngle = 90;
      this.effects[7].gradientFillContent = false;
      this.effects[7].gradientFillBorder = true;
    }
    // This order is intentional: compatibility is chosen when the URI is decoded.
    for (const poster of this.posters) poster.uri = POSTER_URI;
  }

  private mutateEffect(): void {
    if (!this.available) return;
    const effect = this.posters[1].effect;
    if (!effect) return;
    effect.borderRadius = [12, 54, 12, 54];
    effect.borderWidth = 8;
    effect.borderColor = '#FF8040FF';
    this.mode = 'mutated';
    this.updateReport();
  }

  private replaceEffect(): void {
    if (!this.available) return;
    const effect = CreateObject<ISGNEffect>('roSGNode', 'Effect');
    effect.borderRadius = [80];
    effect.borderWidth = 12;
    effect.borderColor = '#FF00FFFF';
    this.posters[1].effect = effect;
    this.mode = 'replaced';
    this.updateReport();
  }

  private removeEffect(): void {
    if (!this.available) return;
    this.posters[1].effect = undefined;
    this.mode = 'removed';
    this.updateReport();
  }

  private restoreEffect(): void {
    if (!this.available) return;
    this.effects[1].borderRadius = [52];
    this.effects[1].borderWidth = 0;
    this.posters[1].effect = this.effects[1];
    this.mode = 'restored';
    this.updateReport();
  }

  private updateReport(): void {
    if (this.posters.length === 0) return;
    if (this.available && !this.lateApplied && this.posters[2].loadStatus === 'ready') {
      this.posters[2].shaderCompatible = true;
      this.lateApplied = true;
    }
    const loaded = this.posters.every(poster => poster.loadStatus === 'ready' && (poster.bitmapWidth ?? 0) > 0 && (poster.bitmapHeight ?? 0) > 0);
    const defaultGradientRadius = this.available ? this.effects[0].getField('gradientRadius') : undefined;
    this.status = !this.available
      ? 'Effect unavailable: Poster fields require Roku OS 16. Ordinary images remain visible.'
      : !this.supported
        ? 'Effect.supported is false on this device. Ordinary images remain visible.'
        : `${loaded ? 'Images ready' : 'Loading images'} · Effect.supported: true · default radius: ${JSON.stringify(defaultGradientRadius)} · ${this.mode}`;
    this.report = JSON.stringify({
      available: this.available,
      supported: this.supported,
      defaultGradientRadius,
      loaded,
      lateApplied: this.lateApplied,
      mode: this.mode,
      samples: this.posters.map(poster => ({
        id: poster.id,
        uri: poster.uri,
        loadStatus: poster.loadStatus,
        width: poster.width,
        height: poster.height,
        bitmapWidth: poster.bitmapWidth,
        bitmapHeight: poster.bitmapHeight,
        shaderCompatible: this.available ? poster.shaderCompatible : false,
        hasEffect: this.available && poster.effect !== undefined,
        borderRadius: this.available ? poster.effect?.borderRadius ?? [] : [],
        borderWidth: this.available ? poster.effect?.borderWidth ?? 0 : 0,
        borderPadding: this.available ? poster.effect?.borderPadding ?? 0 : 0,
        gradientStyle: this.available ? poster.effect?.gradientStyle ?? SGGradientStyle.None : SGGradientStyle.None,
        gradientFillContent: this.available ? poster.effect?.gradientFillContent ?? false : false,
        gradientFillBorder: this.available ? poster.effect?.gradientFillBorder ?? false : false,
      })),
    });
  }
}
