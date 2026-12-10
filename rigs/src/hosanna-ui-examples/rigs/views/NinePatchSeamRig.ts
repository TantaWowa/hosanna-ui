// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { NinePatchSeamRigViewStruct, NinePatchSeamRig } from '@hs-generated/hosanna-ui-examples/rigs/views/NinePatchSeamRig-generated-struct';

export { NinePatchSeamRigViewStruct, NinePatchSeamRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment, ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SGImageLoadDisplayMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export type NinePatchSeamAsset = {
  id: string;
  label: string;
  uri: string;
  metadata: string;
  tint: string;
};

export type NinePatchSeamSizeVariant = {
  id: string;
  label: string;
  width: number;
  height: number;
};

export type NinePatchAlphaDiagnosticSizeVariant = {
  id: string;
  label: string;
  width: number;
  height: number;
};

export const NINE_PATCH_ALPHA_DIAGNOSTIC_URI = 'pkg:/assets/images/diagnostics/ninepatch-alpha-cutaway.9.png';
export const NINE_PATCH_ALPHA_DIAGNOSTIC_TINT = '#14b8a6';

export const NINE_PATCH_SEAM_ASSETS: NinePatchSeamAsset[] = [
  {
    id: 'buttonBackground',
    label: 'Button background',
    uri: 'pkg:/assets/images/controls/button-background@res.9.png',
    metadata: 'source 41x41, crop 39x39, caps L19 R19 T19 B19, stretch 1x1',
    tint: '#0f766e',
  },
  {
    id: 'buttonDetails',
    label: 'Button details',
    uri: 'pkg:/assets/images/controls/button-details@res.9.png',
    metadata: 'source 68x66, crop 66x64, caps L32 R32 T31 B31, stretch 2x2',
    tint: '#2563eb',
  },
  {
    id: 'inputFocusRect',
    label: 'Input focus rect',
    uri: 'pkg:/assets/images/input-focusrect.9.png',
    metadata: 'source 23x22, crop 21x20, caps L8 R8 T8 B6, stretch 5x6',
    tint: '#f59e0b',
  },
  {
    id: 'inputFocusRectThick',
    label: 'Input focus rect thick',
    uri: 'pkg:/assets/images/input-focusrect-thick.9.png',
    metadata: 'source 23x22, crop 21x20, caps L8 R8 T8 B6, stretch 5x6',
    tint: '#dc2626',
  },
  {
    id: 'solidRad25',
    label: 'Solid radius 25.5',
    uri: 'pkg:/assets/images/diagnostics/solid_rad_25.5@res.9.png',
    metadata: 'source 55x54, crop 53x52, caps L26 R26 T25 B26, stretch 1x1',
    tint: '#7c3aed',
  },
];

export const NINE_PATCH_SEAM_SIZE_VARIANTS: NinePatchSeamSizeVariant[] = [
  { id: 'compact', label: 'compact', width: 80, height: 44 },
  { id: 'widePill', label: 'wide pill', width: 216, height: 80 },
  { id: 'tall', label: 'tall', width: 96, height: 180 },
  { id: 'odd', label: 'odd pixels', width: 217, height: 81 },
  { id: 'large', label: 'large', width: 360, height: 120 },
];

export const NINE_PATCH_ALPHA_DIAGNOSTIC_SIZE_VARIANTS: NinePatchAlphaDiagnosticSizeVariant[] = [
  { id: 'compact', label: 'alpha compact', width: 128, height: 92 },
  { id: 'wide', label: 'alpha wide', width: 272, height: 124 },
  { id: 'tall', label: 'alpha tall', width: 136, height: 220 },
  { id: 'odd', label: 'alpha odd', width: 273, height: 125 },
];

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface NinePatchSeamRigState extends ViewState {}

@view('NinePatchSeamRig')
export class NinePatchSeamRigView extends BaseExampleScreenView<NinePatchSeamRigState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    const left = 88;
    const top = 110;
    const contentWidth = 1740;
    const viewportHeight = 860;

    return [
      ScrollView([
        VGroup([
          this.createHeader(contentWidth),
          this.createHero(contentWidth),
          this.createAlphaDiagnosticSection(contentWidth),
          ...NINE_PATCH_SEAM_ASSETS.map((asset) => this.createAssetSection(asset, contentWidth)),
        ])
          .itemSpacing(46),
      ])
        .horizontalAlignment(ScrollHorizontalAlignment.None)
        .verticalAlignment(ScrollVerticalAlignment.Floating)
        .viewportWidth(contentWidth)
        .viewportHeight(viewportHeight)
        .translation([left, top]),
    ];
  }

  private createHeader(contentWidth: number): ViewStruct<ViewState> {
    return VGroup([
      Label({
        text: 'Nine-patch seam diagnostic',
        width: contentWidth,
        height: 54,
        color: '#ffffff',
        fontKey: `pkg:/assets/fonts/Poppins-Medium.ttf,${34}`,
      }),
      Label({
        text: 'Same assets, same Image path. Compare join lines across native targets.',
        width: contentWidth,
        height: 42,
        wrap: true,
        color: '#cbd5e1',
        fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,24',
      }),
    ]).itemSpacing(8);
  }

  private createHero(contentWidth: number): ViewStruct<ViewState> {
    const backingWidth = 360;
    const buttonX = Math.max(0, (backingWidth - 216) / 2);

    const heroGraphic = Group([
      Rectangle({
        id: 'ninePatchSeamHeroBacking',
        width: backingWidth,
        height: 142,
        color: '#f8fafc',
      }),
      Image({
        id: 'ninePatchSeamHeroButtonBackground',
        imageUri: 'pkg:/assets/images/controls/button-background@res.9.png',
        color: '#0f766e',
        width: 216,
        height: 80,
        loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
      }).translation([buttonX, 31]),
      Image({
        id: 'ninePatchSeamHeroMicrophone',
        imageUri: 'pkg:/assets/images/icons/microphone.png',
        color: '#ffffff',
        width: 48,
        height: 48,
        loadDisplayMode: SGImageLoadDisplayMode.ScaleToFit,
      }).translation([buttonX + 84, 47]),
    ]);
    const heroText = VGroup([
        Label({
          text: 'Reproduction target',
          width: 520,
          height: 44,
          color: '#ffffff',
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,28',
        }),
        Label({
          text: 'button-background@res.9.png, teal tint #0f766e, 216x80. The visible horizontal and vertical joins should line up with the 19px fixed caps.',
          width: 620,
          height: 72,
          color: '#cbd5e1',
          wrap: true,
          fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,22',
        }),
      ]).itemSpacing(8);

    return HGroup([heroGraphic, heroText]).itemSpacing(40);
  }

  private createAssetSection(asset: NinePatchSeamAsset, contentWidth: number): ViewStruct<ViewState> {
    return VGroup([
      Label({
        text: `${asset.label} | ${asset.uri} | ${asset.metadata} | tint ${asset.tint}`,
        width: contentWidth,
        height: 42,
        wrap: true,
        color: '#ffffff',
        fontKey: `pkg:/assets/fonts/Poppins-Medium.ttf,${24}`,
      }),
      GridGroup(
        NINE_PATCH_SEAM_SIZE_VARIANTS.map((variant) => this.createSample(asset, variant))
      )
        .columns(NINE_PATCH_SEAM_SIZE_VARIANTS.length)
        .itemSpacing([24, 24]),
    ]).itemSpacing(16);
  }

  private createAlphaDiagnosticSection(contentWidth: number): ViewStruct<ViewState> {
    return VGroup([
      Label({
        text: `Alpha cutaway | ${NINE_PATCH_ALPHA_DIAGNOSTIC_URI} | source 67x67, crop 65x65, caps L30 R30 T30 B30, stretch 5x5, transparent rounded corners and center cutout | tint ${NINE_PATCH_ALPHA_DIAGNOSTIC_TINT}`,
        width: contentWidth,
        height: 54,
        wrap: true,
        color: '#ffffff',
        fontKey: `pkg:/assets/fonts/Poppins-Medium.ttf,${24}`,
      }),
      GridGroup(
        NINE_PATCH_ALPHA_DIAGNOSTIC_SIZE_VARIANTS.map((variant) => this.createAlphaDiagnosticSample(variant))
      )
        .columns(NINE_PATCH_ALPHA_DIAGNOSTIC_SIZE_VARIANTS.length)
        .itemSpacing([28, 28]),
    ]).itemSpacing(16);
  }

  private createAlphaDiagnosticSample(
    variant: NinePatchAlphaDiagnosticSizeVariant
  ): ViewStruct<ViewState> {
    const labelWidth = Math.max(variant.width, 220);

    return VGroup([
      Label({
        text: `${variant.label} ${variant.width}x${variant.height}`,
        width: labelWidth,
        height: 32,
        color: '#cbd5e1',
        fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,20',
      }),
      Group([
        ...this.createAlphaDiagnosticBacking(`ninePatchAlphaCutawayBacking-${variant.id}`, variant.width, variant.height),
        Image({
          id: `ninePatchAlphaCutawayImage-${variant.id}`,
          imageUri: NINE_PATCH_ALPHA_DIAGNOSTIC_URI,
          color: NINE_PATCH_ALPHA_DIAGNOSTIC_TINT,
          width: variant.width,
          height: variant.height,
          loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
        }),
      ]),
    ]).itemSpacing(8);
  }

  private createAlphaDiagnosticBacking(idPrefix: string, width: number, height: number): ViewStruct<ViewState>[] {
    const leftWidth = Math.floor(width / 2);
    const rightWidth = width - leftWidth;
    const topHeight = Math.floor(height / 2);
    const bottomHeight = height - topHeight;

    return [
      Rectangle({
        id: `${idPrefix}-topLeft`,
        width: leftWidth,
        height: topHeight,
        color: '#0f172a',
      }),
      Rectangle({
        id: `${idPrefix}-topRight`,
        width: rightWidth,
        height: topHeight,
        color: '#f8fafc',
      }).translation([leftWidth, 0]),
      Rectangle({
        id: `${idPrefix}-bottomLeft`,
        width: leftWidth,
        height: bottomHeight,
        color: '#fbbf24',
      }).translation([0, topHeight]),
      Rectangle({
        id: `${idPrefix}-bottomRight`,
        width: rightWidth,
        height: bottomHeight,
        color: '#ec4899',
      }).translation([leftWidth, topHeight]),
    ];
  }

  private createSample(asset: NinePatchSeamAsset, variant: NinePatchSeamSizeVariant): ViewStruct<ViewState> {
    const labelWidth = Math.max(variant.width, 190);
    const darkWidth = Math.floor(variant.width / 2);

    return VGroup([
      Label({
        text: `${variant.label} ${variant.width}x${variant.height}`,
        width: labelWidth,
        height: 32,
        color: '#cbd5e1',
        fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,20',
      }),
      Group([
        Rectangle({
          id: `ninePatchSeamBackingDark-${asset.id}-${variant.id}`,
          width: darkWidth,
          height: variant.height,
          color: '#111827',
        }),
        Rectangle({
          id: `ninePatchSeamBackingLight-${asset.id}-${variant.id}`,
          width: variant.width - darkWidth,
          height: variant.height,
          color: '#f9fafb',
        }).translation([darkWidth, 0]),
        Image({
          id: `ninePatchSeamSample-${asset.id}-${variant.id}`,
          imageUri: asset.uri,
          color: asset.tint,
          width: variant.width,
          height: variant.height,
          loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
        }),
      ]),
    ]).itemSpacing(8);
  }
}
