// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AnimationSpeedTestViewStruct, AnimationSpeedTest } from '@hs-generated/hosanna-ui-examples/rigs/animation/AnimationSpeedTest-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AnimationSpeedTestState } from '@hs-generated/hosanna-ui-examples/rigs/animation/AnimationSpeedTest-generated-struct';
export { AnimationSpeedTestViewStruct, AnimationSpeedTest };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { ViewAnimator, ViewJsonAnimator } from '@hs-src/hosanna-ui/lib/animation';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ScrollView, ScrollViewView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ComboBox } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';

@view('AnimationSpeedTest')
export class AnimationSpeedTestView extends BaseExampleScreenView<AnimationSpeedTestState> {

  private data: number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  private elWidth: number = 250;
  private elHeight: number = 120;
  private elSpacing: number = 10;
  private animator: ViewJsonAnimator | undefined = undefined;
  private animDuration: number = 30; // Default animation duration
  private translationStep = this.elHeight + this.elSpacing; // Step for each animation
  private animatedRenderer: ISGNGroup | undefined = undefined;
  private groupXOffset: number = 660;
  private scrollViewXOffset: number = 960;
  private groupsInitialYOffset: number = 400;
  private animaDurationItems: IComboBoxItem[] = [
    { label: '30 ms', value: 30 },
    { label: '60 ms', value: 60 },
    { label: '100 ms', value: 100 },
    { label: '200 ms', value: 200 },
    { label: '300 ms', value: 300 },
    { label: '500 ms', value: 500 },
    { label: '1000 ms', value: 1000 },
    { label: '5000 ms', value: 5000 },
  ]

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({
        width: 1920,
        height: 1080,
        color: '#121B24FF',
      }),

      VGroup([
        Label({
          text: "VGroup",
          verticalAlignment: 'center',
          horizontalAlignment: 'center',
          color: '#ffff00',
          width: this.elWidth
        }),

        ...this.data.map((value) => {
          return Group([
            Image({
              imageUri: 'pkg:/assets/images/controls/button-background@res.9.png',
              width: this.elWidth,
              height: this.elHeight,
              color: '#2F373F4D',
            }),
            Label({
              text: `Channel ${value}`,
              width: this.elWidth,
              height: this.elHeight,
              verticalAlignment: 'center',
              horizontalAlignment: 'center',
            })
          ])
        })
      ])
        .itemSpacing(this.elSpacing)
        .canReceiveFocus(false)
        .id('animationSpeedTestGroup')
        .translation([this.groupXOffset, this.groupsInitialYOffset]),


      ScrollView([
        VGroup([
          Label({
            text: "ScrollView",
            verticalAlignment: 'center',
            horizontalAlignment: 'center',
            color: '#ffff00',
            width: this.elWidth
          }),

          ...this.data.map((value) => {
            return Group([
              Image({
                imageUri: 'pkg:/assets/images/controls/button-background@res.9.png',
                width: this.elWidth,
                height: this.elHeight,
                color: '#2F373F4D',
              }),
              Label({
                text: `Channel ${value}`,
                width: this.elWidth,
                height: this.elHeight,
                verticalAlignment: 'center',
                horizontalAlignment: 'center',
              })
            ])
          })
        ])
          .itemSpacing(this.elSpacing)
          .id('animationSpeedTestGroup2'),
      ])
        .id('scrollView')
        .autoScroll(false)
        .canReceiveFocus(false)
        .translation([this.scrollViewXOffset, this.groupsInitialYOffset]),

      VGroup([
        Button({
          text: 'Animate up',
          width: 290,
          height: 50,
        })
          .isInitialFocus()
          .onClick(() => {
            this.animateTo(-1);
          }),

        Button({
          text: 'Animate down',
          width: 290,
          height: 50,
        })
          .onClick(() => {
            this.animateTo(1);
          }),

        Button({
          text: 'Timer anim up',
          width: 290,
          height: 50,
        })
          .onClick(() => {
            this.animateWithTimer(-1);
          }),

        Button({
          text: 'Timer anim down',
          width: 290,
          height: 50,
        })
          .onClick(() => {
            this.animateWithTimer(1);
          })
      ])
        .id('animationButtonsGroup')
        .translation([30, 30])
        .itemSpacing(20)
        .nextFocusMap({
          right: 'animDurationComboBox',
        }),

      ComboBox({
        id: 'animDurationComboBox',
        width: 290,
        height: 50,
        selectedIndex: 0,
        items: this.animaDurationItems,
      })
        .onSelectionChange((value) => {
          this.animDuration = this.animaDurationItems[value.index].value as number;
          if (this.animator) {
            this.animator.options.duration = this.animDuration;
          }
        })
        .translation([360, 30])
        .nextFocusMap({
          left: 'animationButtonsGroup',
        }),
    ];
  }

  override onViewPhaseChange(phase: ViewPhase) {
    super.onViewPhaseChange(phase);
    if (phase === ViewPhase.Mounted) {
      const group = this.getSubView('animationSpeedTestGroup', true);
      const renderer = group?.renderer;
      if (renderer) {
        this.animator = new ViewAnimator(renderer, {}, {}, { duration: this.animDuration });
        this.animatedRenderer = renderer;
      }
    }
  }

  startAnimation() {
    if (this.animator) {
      this.animator.start();
    }
  }

  stopAnimation() {
    if (this.animator) {
      this.animator.stop();
    }
  }

  animateTo(direction: number) {
    if (this.animator && this.animatedRenderer) {
      const animatedRendererTranslation = this.animatedRenderer.translation;
      const nextYTranslation = animatedRendererTranslation[1] + direction * this.translationStep;
      const values = { translation: [this.groupXOffset, nextYTranslation] };
      this.animator.animateTo(values, this.animDuration);
      this.getSubView<ScrollViewView>('scrollView', true)!.animateToPosition([this.scrollViewXOffset, nextYTranslation], this.animDuration);
    }
  }

  animateWithTimer(direction: number) {
    if (this.animator && this.animatedRenderer) {
      const animatedRendererTranslation = this.animatedRenderer.translation;
      const delta = 16.666667 // what we have in _tick
      const times: number[] = [];
      for (let i = 0; i < this.animDuration / delta; i++) {
        times.push(i * delta);
      }
      times.push(this.animDuration);
      times.forEach((time) => {
        setTimeout(() => {
          const fraction = time / this.animDuration;
          const nextYTranslation = animatedRendererTranslation[1] + direction * this.translationStep * fraction;
          this.animatedRenderer!.translation = [this.groupXOffset, nextYTranslation];
          this.getSubView<ScrollViewView>('scrollView', true)!.renderer!.translation = [this.scrollViewXOffset, nextYTranslation];
        }, time);
      })
    }
  }
}