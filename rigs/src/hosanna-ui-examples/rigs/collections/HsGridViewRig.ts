// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HsGridViewRigViewStruct, HsGridViewRig } from '@hs-generated/hosanna-ui-examples/rigs/collections/HsGridViewRig-generated-struct';

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';


export { HsGridViewRigViewStruct, HsGridViewRig }
import { FocusChildChangeEvent, IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { ITickable, TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment, ScrollView, ScrollViewView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * HsGridViewRig - Test rig for GridGroup with ScrollView integration
 *
 * Goal: Test grid layout functionality, scrolling behavior, focus management, and
 * dynamic activation/deactivation of grid content.
 *
 * Examined Features:
 * - GridGroup with 3-column layout and item spacing
 * - ScrollView integration with floating vertical alignment
 * - Focus management and focused child tracking
 * - Dynamic content activation/deactivation via key events
 * - Grid navigation with keyboard (Down/Up keys)
 * - ScrollView animateToChild functionality
 * - Focus indicator positioning (commented out but demonstrates pattern)
 *
 * Expected Behavior:
 * - Grid should display 100 items in a 3-column layout
 * - ScrollView should allow vertical scrolling through grid items
 * - Focus should move correctly between grid items
 * - OK key should toggle grid visibility
 * - Down/Up keys should navigate by rows (3 items at a time)
 * - ScrollView should animate to focused child when navigating
 * - Focus indicator should track focused item position
 */
export interface HsGridViewRigState extends ViewState {
  isActive?: boolean;
}

@view('HsGridViewRig')
export class HsGridViewRigView extends BaseExampleScreenView<HsGridViewRigState> implements ITickable {

  contentId?: string | undefined;

  private items = this.createItems();
  @state isActive = false;

  @inject()
  private timerService!: TimerService;

  protected override onViewPhaseChange(phase: ViewPhase): void {
    // if (phase === ViewPhase.Mounted) {
    //   this.getSubViewRenderer<ISGNRectangle>('focusIndicator')!.visible = false;
    //   this.timerService.registerTickable(this);
    // }
  }

  private focusedChild: IHosannaView<ViewState> | undefined;

  protected override getViews(): ViewStruct<ViewState>[] {
    if (!this.isActive) {
      return [
        Group([
          Label({
            text: 'Hello World',
          })
        ])
      ];
    }
    return [
      Group([

        ScrollView([
          GridGroup(
            this.items.map((item) => Image({
              imageUri: item.imageUri,
              width: 360,
              height: 360
            }).canReceiveFocus(true)
            ))
            .onFocusedChildChange((event: FocusChildChangeEvent) => {
              this.focusedChild = event.view;
            })
            .id('gridGroup')
            .columns(3)
            .itemSpacing(30)
        ]).id('scrollView')
          .viewportHeight(900)
          .horizontalAlignment(ScrollHorizontalAlignment.None)
          .verticalAlignment(ScrollVerticalAlignment.Floating),
        // FocusInidicator({
        //   defaultFocusSettings: {
        //     dropShadow: true;
        //     indicatorImageUri?: string;
        //     indicatorBlendColor?: string;
        //     feedbackOffsets?: [number, number, number, number];
        //   }
        //   focusedItemSettingsProvider:((focusedItmeEvent:) => ))
        // })
        Rectangle({
          width: 360,
          height: 360,
          color: '#ffffaa',
          opacity: 0.5,
        }).id('focusIndicator')
      ])
    ];
  }

  /*******************************************************************
   * Data
   *******************************************************************/

  private createItems() {
    const items = [];
    for (let i = 0; i < 100; i++) {
      items.push({
        title: `Item ${i}`,
        imageUri: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`
      });
    }
    return items;
  }


  _tick(delta: number): void {
    // if (this.focusedChild) {
    //   const bounds = this.focusedChild.getBoundsInParent(this);
    //   this.getSubViewRenderer<ISGNRectangle>('focusIndicator')!.translation = [bounds.x, bounds.y];
    // }

  }

  private childIndex = 0;
  onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Ok) {
      this.isActive = !this.isActive;
      console.info('setting active', this.isActive);
      return;
    }
    console.info('keyEvent', keyEvent);
    this.childIndex += keyEvent.key === Key.Down ? 3 : -3;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const children = (this.children[0] as any)?.children[0]?.children[0]?.children as IHosannaView<ViewState>[];
    if (this.childIndex < 0) {
      this.childIndex = 0;
    } else if (this.childIndex >= this.items.length) {
      this.childIndex = this.items.length - 1;
    }
    const child = children?.[this.childIndex];
    if (child) {
      const scrollView = this.getSubView<ScrollViewView>('scrollView');
      if (scrollView && child) {
        scrollView.animateToChild(child, 500);
      }
    }

  }
}