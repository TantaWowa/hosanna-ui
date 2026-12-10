// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ButtonShapeRigViewStruct, ButtonShapeRig } from '@hs-generated/hosanna-ui-examples/controls/ButtonShapeRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ButtonShapeRigState } from '@hs-generated/hosanna-ui-examples/controls/ButtonShapeRig-generated-struct';
export { ButtonShapeRigViewStruct, ButtonShapeRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';

export const BUTTON_SHAPE_RIG_IMAGE_URI = 'pkg:/assets/images/controls/button-background@res.9.png';
export const BUTTON_SHAPE_RIG_STYLE_KEY = 'primaryButton';

interface ButtonShadowSampleDefinition {
  id: string;
  title: string;
  buttonText: string;
  shadowLabel: string;
  supportLabel: string;
  shapeStyleKey: string;
  expectedOutsets: { left: number; top: number; right: number; bottom: number };
  expectedTranslationOffset: [number, number];
  expectedSizeOffset: [number, number];
}

/**
 * Known geometry shown in the rig and checked against ShapePatchResolver.
 * The first two effects demonstrate common detail-action styles. The final
 * effect is an honest Roku approximation built from visible zero-blur bands.
 */
export const BUTTON_SHADOW_SAMPLES: ButtonShadowSampleDefinition[] = [
  {
    id: 'shallow',
    title: '1 · Shallow detail action',
    buttonText: 'SHALLOW DROP',
    shadowLabel: 'outer x 0 · y 8 · blur 8',
    supportLabel: 'Inset is a parity probe; Roku currently skip it.',
    shapeStyleKey: 'buttonShadowShallow',
    expectedOutsets: { left: 8, top: 0, right: 8, bottom: 16 },
    expectedTranslationOffset: [-8, 0],
    expectedSizeOffset: [16, 16],
  },
  {
    id: 'deep',
    title: '2 · Deep TV glass intent',
    buttonText: 'DEEP FIGMA INTENT',
    shadowLabel: 'outer x 0 · y 8 · blur 20',
    supportLabel: 'Roku reserves blur reach, but currently paints a hard edge.',
    shapeStyleKey: 'buttonShadowFigmaDeep',
    expectedOutsets: { left: 20, top: 12, right: 20, bottom: 28 },
    expectedTranslationOffset: [-20, -12],
    expectedSizeOffset: [40, 40],
  },
  {
    id: 'stepped',
    title: '3 · Roku stepped approximation',
    buttonText: 'STEPPED FALLOFF',
    shadowLabel: '3 outer layers · max x 14 / y 22 / spread 24',
    supportLabel: 'Zero-blur bands approximate falloff and prove asymmetric outsets.',
    shapeStyleKey: 'buttonShadowRokuStepped',
    expectedOutsets: { left: 10, top: 2, right: 38, bottom: 46 },
    expectedTranslationOffset: [-10, -2],
    expectedSizeOffset: [48, 48],
  },
];

const SHADOW_BUTTON_WIDTH = 420;
const SHADOW_BUTTON_HEIGHT = 88;
const SHADOW_CARD_WIDTH = 520;
const LOGICAL_GUIDE_COLOR = '#48E5E8CC';

@view('ButtonShapeRig')
export class ButtonShapeRigView extends BaseExampleScreenView<ButtonShapeRigState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ color: '#07111FFF', width: 1920, height: 1080 }),
      VGroup([
        Label({
          text: 'Button nine-patch shadows · Roku offset diagnostics',
          width: 1500,
          height: 56,
          color: '#FFFFFFFF',
          fontKey: 'LargeBold,42',
        }),
        Label({
          text: 'Cyan guides are the logical Button bounds. Generated shadow pixels may cross them; fill and label must not move.',
          width: 1650,
          height: 36,
          color: '#B9C9DAFF',
          fontKey: 'Medium,22',
        }),
        this.label('Compatibility contract · plain image / generated image / both supplied'),
        HGroup([
          Button({
            id: 'buttonShapeRigImageOnly',
            text: 'IMAGE BACKGROUND',
            width: 340,
            height: 58,
            backgroundUri: BUTTON_SHAPE_RIG_IMAGE_URI,
            backgroundColor: '#0f766e',
          }),
          Button({
            id: 'buttonShapeRigShapeOnly',
            text: 'GENERATED BACKGROUND',
            width: 340,
            height: 58,
            backgroundImageStyleKey: BUTTON_SHAPE_RIG_STYLE_KEY,
          }),
          Button({
            id: 'buttonShapeRigShapePreferred',
            text: 'GENERATED IMAGE WINS',
            width: 340,
            height: 58,
            backgroundUri: BUTTON_SHAPE_RIG_IMAGE_URI,
            backgroundColor: '#dc2626',
            backgroundImageStyleKey: BUTTON_SHAPE_RIG_STYLE_KEY,
          }),
        ]).itemSpacing(26),
        this.label('Shadow gallery · all three are real focusable Button backgrounds'),
        HGroup(BUTTON_SHADOW_SAMPLES.map((sample, index) =>
          this.shadowSample(sample, index === 0)
        )).itemSpacing(32),
        Label({
          id: 'buttonShadowStretchLabel',
          text: 'Nine-patch stretch check · the deep style reused at 900 px wide keeps the same offset',
          width: 1500,
          height: 30,
          color: '#B9C9DAFF',
          fontKey: 'MediumBold,20',
        }),
        this.buttonWithLogicalGuide({
          id: 'buttonShadowStretchWide',
          text: 'SAME PATCH · WIDE BUTTON',
          shapeStyleKey: 'buttonShadowFigmaDeep',
          width: 900,
          height: SHADOW_BUTTON_HEIGHT,
        }),
        Label({
          text: 'Current Roku support: x/y, positive spread, RGBA and outer layers. Blur is outset-only; inset shadows are skipped.',
          width: 1650,
          height: 30,
          color: '#F2C46DFF',
          fontKey: 'MediumBold,20',
        }),
      ]).translation([96, 48]).itemSpacing(14),
    ];
  }

  private label(text: string): ViewStruct<ViewState> {
    return Label({
      text,
      width: 1500,
      height: 30,
      color: '#DDE8F4FF',
      fontKey: 'MediumBold,20',
    });
  }

  private shadowSample(
    sample: ButtonShadowSampleDefinition,
    isInitialFocus: boolean,
  ): ViewStruct<ViewState> {
    return VGroup([
      Label({
        text: sample.title,
        width: SHADOW_CARD_WIDTH,
        height: 32,
        color: '#FFFFFFFF',
        fontKey: 'MediumBold,24',
      }),
      Label({
        text: sample.shadowLabel,
        width: SHADOW_CARD_WIDTH,
        height: 28,
        color: '#9FB3C8FF',
        fontKey: 'Medium,18',
      }),
      this.buttonWithLogicalGuide({
        id: `buttonShadow-${sample.id}`,
        text: sample.buttonText,
        shapeStyleKey: sample.shapeStyleKey,
        width: SHADOW_BUTTON_WIDTH,
        height: SHADOW_BUTTON_HEIGHT,
        isInitialFocus,
      }),
      Label({
        text: `outsets L${sample.expectedOutsets.left} T${sample.expectedOutsets.top} R${sample.expectedOutsets.right} B${sample.expectedOutsets.bottom}`,
        width: SHADOW_CARD_WIDTH,
        height: 26,
        color: '#48E5E8FF',
        fontKey: 'MediumBold,18',
      }),
      Label({
        text: `translation ${this.tupleLabel(sample.expectedTranslationOffset)} · size +${this.tupleLabel(sample.expectedSizeOffset)}`,
        width: SHADOW_CARD_WIDTH,
        height: 26,
        color: '#DDE8F4FF',
        fontKey: 'Medium,18',
      }),
      Label({
        text: sample.supportLabel,
        width: SHADOW_CARD_WIDTH,
        height: 44,
        color: '#F2C46DFF',
        fontKey: 'Medium,17',
        wrap: true,
        maxLines: 2,
      }),
    ]).width(SHADOW_CARD_WIDTH).itemSpacing(6);
  }

  private buttonWithLogicalGuide(options: {
    id: string;
    text: string;
    shapeStyleKey: string;
    width: number;
    height: number;
    isInitialFocus?: boolean;
  }): ViewStruct<ViewState> {
    const x = 50;
    const y = 48;
    const line = 2;
    return Group([
      Button({
        id: options.id,
        text: options.text,
        width: options.width,
        height: options.height,
        backgroundImageStyleKey: options.shapeStyleKey,
      })
        .styleKey('controls.Button.rokuShadowDiagnostic')
        .translation([x, y])
        .isInitialFocus(options.isInitialFocus === true),
      Rectangle({ color: LOGICAL_GUIDE_COLOR, width: options.width, height: line })
        .translation([x, y]),
      Rectangle({ color: LOGICAL_GUIDE_COLOR, width: options.width, height: line })
        .translation([x, y + options.height - line]),
      Rectangle({ color: LOGICAL_GUIDE_COLOR, width: line, height: options.height })
        .translation([x, y]),
      Rectangle({ color: LOGICAL_GUIDE_COLOR, width: line, height: options.height })
        .translation([x + options.width - line, y]),
    ]).width(options.width + 100).height(options.height + 96);
  }

  private tupleLabel(value: [number, number]): string {
    return `[${value[0]}, ${value[1]}]`;
  }
}
