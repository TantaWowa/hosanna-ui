// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AdvanceedAnimationRigViewStruct, AdvanceedAnimationRig } from '@hs-generated/hosanna-ui-examples/rigs/animation/AdvanceedAnimationRig-generated-struct';

export { AdvanceedAnimationRigViewStruct, AdvanceedAnimationRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { AnimatedRectangle } from './AnimatedRectangle';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label, LabelView } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AnimatedRectangleView } from './AnimatedRectangle';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { AnimationOptions } from '@hs-src/hosanna-ui/lib/animation';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ButtonEvent } from '@hs-src/hosanna-ui/views/controls/Button';
import { interpolateColors } from '@hs-src/hosanna-ui/lib/animation-utils';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface AdvanceedAnimationRigState extends ViewState {
}

@view('AdvanceedAnimationRig')
export class AdvanceedAnimationRigView extends BaseExampleScreenView<AdvanceedAnimationRigState> {
  @state colorInterPolationResult: string = '#ff0000';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        HGroup([
          Label({
            id: 'label1',
            text: 'Repeat: false, reverse: false',
          }),

          Button({
            id: 'button1',
            text: 'Start Animation',
            width: 300,
            height: 50,
          })
            .isInitialFocus()
            .onClick(this.onButton1Click.bind(this)),
          Button({
            id: 'newAnimationButton',
            text: 'NEW ANIMATION SYSTEM',
            width: 300,
            height: 50,
          })
            .onClick((event: ButtonEvent) => {
              this.animateViews({
                newAnimationButton: {
                  labelOpacity: 0.0,
                  scale: [1.0, 1.0]
                },
                button1: {
                  labelOpacity: 0.0,
                  backgroundColor: '#999999'
                },
                animatedRectangle1: {
                  // opacity: 0.0,
                  scale: [1.0, 1.0],
                  color: '#999999'
                }
              },
                500)
            }),
          Button({
            id: 'newAnimationButtonShow',
            text: 'NEW ANIMATION SYSTEM SHOW',
            width: 300,
            height: 50,
          })
            .onClick((event: ButtonEvent) => {
              this.animateViews({
                newAnimationButton: {
                  labelOpacity: 1.0,
                  scale: [1.5, 1.5]
                },
                button1: {
                  labelOpacity: 1.0,
                  backgroundColor: '#ff0000',
                },
                animatedRectangle1: {
                  // opacity: 1.0,
                  scale: [1.5, 1.5],
                  color: '#ff0000'
                }
              },
                500)
            }),

          Button({
            id: 'colorInterpolationTestButton',
            text: 'COLOR INTERPOLATION TEST (10 cases)',
            width: 400,
            height: 50,
            backgroundColor: this.colorInterPolationResult
          })
            .onClick(this.onColorInterpolationTestClick.bind(this)),

          AnimatedRectangle({
            id: 'animatedRectangle1',
            width: 300,
            height: 60,
            color: 'red',
          })
        ])
          .itemSpacing(21)
          .vertAlignment(SGVerticalAlignment.Center),

        Rectangle({
          width: 1600,
          height: 1,
          color: '#ffffff',
        }),

        HGroup([
          Label({
            id: 'label2',
            text: 'Repeat: false, reverse: true',
          }),

          Button({
            id: 'button2',
            text: 'Start Animation',
            width: 300,
            height: 50,
          })
            .onClick(this.onButton2Click.bind(this)),

          AnimatedRectangle({
            id: 'animatedRectangle2',
            width: 300,
            height: 60,
            color: 'red',
          })
        ])
          .itemSpacing(21)
          .vertAlignment(SGVerticalAlignment.Center),

        Rectangle({
          width: 1600,
          height: 1,
          color: '#ffffff',
        }),

        HGroup([
          Label({
            id: 'label3',
            text: 'Repeat: true, reverse: true',
          }),

          Button({
            id: 'button3',
            text: 'Start Animation',
            width: 300,
            height: 50,
          })
            .onClick(this.onButton3Click.bind(this)),

          Button({
            id: 'stopButton',
            text: 'Stop Animation',
            width: 300,
            height: 50,
          })
            .onClick(this.onStopButtonClick.bind(this)),

          Button({
            id: 'animateToButton',
            text: 'AnimateTo',
            width: 300,
            height: 50,
          })
            .onClick(this.onAnimateToButtonClick.bind(this)),

        ])
          .itemSpacing(21)
          .vertAlignment(SGVerticalAlignment.Center),

        Spacer({ height: 60 }),

        Rectangle({
          width: 1600,
          height: 1,
          color: '#ffffff',
        }),

        HGroup([
          Label({
            id: 'label4',
            text: 'Repeat: false, reverse: false',
          }),

          Button({
            id: 'animateToButton4',
            text: 'AnimateTo',
            width: 300,
            height: 50,
          })
            .onClick(this.onAnimateToButtonClick.bind(this)),

          Button({
            id: 'negativeInterpolationButton',
            text: 'NEGATIVE INTERPOLATION TEST',
            width: 350,
            height: 50,
          })
            .onClick(this.onNegativeInterpolationClick.bind(this)),

        ])
          .itemSpacing(21)
          .vertAlignment(SGVerticalAlignment.Center),

        // Color Interpolation Test Results
        Label({
          id: 'colorTestTitle',
          text: 'Color Interpolation Test Results:',
        }),

        VGroup([
          Label({
            id: 'colorTestResult1',
            text: 'Test 1: Not run yet',
          }),
          Label({
            id: 'colorTestResult2',
            text: 'Test 2: Not run yet',
          }),
          Label({
            id: 'colorTestResult3',
            text: 'Test 3: Not run yet',
          }),
          Label({
            id: 'colorTestResult4',
            text: 'Test 4: Not run yet',
          }),
          Label({
            id: 'colorTestResult5',
            text: 'Test 5: Not run yet',
          }),
          Label({
            id: 'colorTestResult6',
            text: 'Test 6: Not run yet',
          }),
          Label({
            id: 'colorTestResult7',
            text: 'Test 7: Not run yet',
          }),
          Label({
            id: 'colorTestResult8',
            text: 'Test 8: Not run yet',
          }),
          Label({
            id: 'colorTestResult9',
            text: 'Test 9: Not run yet',
          }),
          Label({
            id: 'colorTestResult10',
            text: 'Test 10: Not run yet',
          }),
        ])
          .itemSpacing(5)
          .translation([60, 300])
      ])
        .translation([60, 20])
        .itemSpacing(30),

      AnimatedRectangle({
        id: 'animatedRectangle3',
        width: 300,
        height: 60,
        color: 'red',
      })
        .translation([60, 330]),

      AnimatedRectangle({
        id: 'animatedRectangle4',
        width: 300,
        height: 60,
        color: 'red',
      })
        .translation([60, 630])
    ];
  }

  private onButton1Click() {
    this.onButtonClick('animatedRectangle1', { opacity: 0.5 }, { opacity: 1 }, { duration: 5000, repeat: false, reverse: false });
  }

  private onButton2Click() {
    this.onButtonClick('animatedRectangle2', { opacity: 0.5, color: '#FF00FF' }, { opacity: 1, color: '#FF0000' }, { duration: 3000, repeat: false, reverse: true });
  }

  private onButton3Click() {
    this.onButtonClick('animatedRectangle3', { opacity: 0.5, color: '#FF00FF', translation: [1800, 330] }, { opacity: 1, color: '#FF0000', translation: [60, 330] }, { duration: 3000, reverse: true, repeat: true });
  }

  private onStopButtonClick() {
    const animatedRectangle = this.getSubView<AnimatedRectangleView>('animatedRectangle3');
    if (animatedRectangle) {
      animatedRectangle.stopAnimation();
    }
  }

  private onAnimateToButtonClick() {
    const animatedRectangle = this.getSubView<AnimatedRectangleView>('animatedRectangle4');
    if (animatedRectangle) {
      animatedRectangle.animateTo({ translation: [1500, 900] }, 1000);
    }
  }

  private onButtonClick(animatedRectangleId: string, toValues: JsonData, fromValues: JsonData, options: AnimationOptions) {
    const animatedRectangle = this.getSubView<AnimatedRectangleView>(animatedRectangleId);
    if (animatedRectangle) {
      animatedRectangle.initAnimator(toValues, fromValues, options);
      animatedRectangle.startAnimation();
    }
  }

  private onColorInterpolationTestClick() {
    console.info('Starting Color Interpolation Test with 10 cases...');

    // Test cases covering the animation-utils.test.ts scenarios
    const testCases = [
      { c1: 255, c2: 10066329, p: 0.96, desc: 'Blue(255) to Gray(999999) at 96%' },
      { c1: 16723229, c2: 10066329, p: 0.96, desc: 'Reddish(FF2D1D) to Gray(999999) at 96%' },
      { c1: 255, c2: 10066329, p: 1, desc: 'Blue(255) to Gray(999999) at 100%' },
      { c1: 0, c2: 16711680, p: 0.032, desc: 'Black(0) to Red(FF0000) at 3.2%' },
      { c1: -367186433, c2: -65536, p: 1, desc: 'Negative AARRGGBB colors at 100%' },
      { c1: 255, c2: 10066329, p: 0.8, desc: 'Blue(255) to Gray(999999) at 80%' },
      { c1: 16723229, c2: 10066329, p: 0.8, desc: 'Reddish(FF2D1D) to Gray(999999) at 80%' },
      { c1: 16751001, c2: 16711680, p: 0.064, desc: 'Red variants at 6.4%' },
      { c1: 0, c2: 16711680, p: 0.128, desc: 'Black(0) to Red(FF0000) at 12.8%' },
      { c1: 16723229, c2: 10066329, p: 0.992, desc: 'Reddish(FF2D1D) to Gray(999999) at 99.2%' },
    ];

    testCases.forEach((testCase, index) => {
      const result = interpolateColors(testCase.c1, testCase.c2, testCase.p);
      setTimeout(() => {
        this.colorInterPolationResult = result;
        const resultLabel = `colorTestResult${index + 1}`;
        const label = this.getSubView(resultLabel);
        if (label) {
          (label as LabelView).setState({ text: `Test ${index + 1}: ${testCase.desc} -> ${result}` });
        }
        console.info(`Color Test ${index + 1}: ${testCase.c1} -> ${testCase.c2} at ${testCase.p} = ${result}`);
      }, index * 1000);
    });

    console.info('Color Interpolation Test completed!');
  }

  private onNegativeInterpolationClick() {
    console.info('Starting Negative Interpolation Test...');

    // Animate with negative values to test interpolation
    // This will test rotation from 0 to -360 (which should be treated as numbers, not colors)
    this.animateViews({
      animatedRectangle1: {
        rotation: -360,  // Negative target value
        translation: [-200, 100],  // Negative x translation
        scale: [0.5, 0.5]  // Scale down (not negative but testing mixed values)
      },
      animatedRectangle2: {
        rotation: -180,  // Another negative rotation
        translation: [200, -50]  // Negative y translation
      }
    }, 2000);

    console.info('Negative interpolation animation started - check console for interpolation details');
  }
}