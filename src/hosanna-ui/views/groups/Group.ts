// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { GroupViewStruct, Group } from '@hs-generated/hosanna-ui/views/groups/Group-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { GroupState } from '@hs-generated/hosanna-ui/views/groups/Group-generated-struct';
export { GroupViewStruct, Group }

import { BaseView } from '../lib/BaseView';
import { IHosannaView, NextViewFocus, ViewState } from '../lib/view-api';
import { ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Direction } from '@hs-src/hosanna-bridge-core/api';
import type { IFocusable, INextFocusResolutionEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { getLayoutChildren } from '../lib/utils';
import { aggregateView } from '../../lib/decorators';

/**
 * GroupView is a composite view for grouping child views together.
 *
 * @remarks
 * - Handles layout and measurement of children.
 * - Supports focus navigation among children.
 */
@aggregateView('Group')
export class GroupView extends BaseView<GroupState, ISGNRectangle> {
  /** Indicates this is a composite view. */
  compositeView = true;

  /**
   * Creates the native renderer for this group view.
   * @returns The native rectangle renderer instance.
   */
  protected override createRenderer(): ISGNRectangle {
    return this.reserveRenderer('Group') as ISGNRectangle;
  }

  /**
   * Renders the group view with the given state changes.
   * @param changes Partial state changes to apply.
   */
  override render(changes: GroupState): void {
    if (this.renderer) {
      if (this.visible) {
        this.renderer.visible = true;
        super.render(changes);
      } else {
        this.renderer.visible = false;
      }
    }
  }

  /**
   * Lays out the child views within the group.
   */
  override layoutChildren() {
    if (!this.includeInLayout) {
      return;
    }
    let w = this.calculatedWidth ?? 0;
    let h = this.calculatedHeight ?? 0;

    for (const child of getLayoutChildren(this.children)) {
      // Can only layout if the child is created
      if (!child.calculatedHeight || !child.calculatedWidth) {
        continue;
      }
      const translation = child.translation ?? [0, 0];
      child.layoutAt(translation[0], translation[1], w, h);
      if (child.calculatedWidth + translation[0] > w) {
        w = child.calculatedWidth;
      }
      if (child.calculatedHeight + translation[1] > h) {
        h = child.calculatedHeight;
      }
    }
  }

  /**
   * Measures the group and its children, updating layout properties.
   */
  override measure() {
    if (this.height !== 0 && this.width !== 0) {
      this.calculatedWidth = this.width;
      this.calculatedHeight = this.height;
      return;
    }

    let w = this.width;
    let h = this.height;

    for (const child of getLayoutChildren(this.children)) {
      const translation = child.translation ?? [0, 0];

      if (child.calculatedWidth + translation[0] > w) {
        w = child.calculatedWidth + translation[0];
      }
      if (child.calculatedHeight + translation[1] > h) {
        h = child.calculatedHeight + translation[1];
      }
    }
    if (this.width !== 0) {
      this.calculatedWidth = this.width;
    } else {
      this.calculatedWidth = w;
    }
    if (this.height !== 0) {
      this.calculatedHeight = this.height;
    } else {
      this.calculatedHeight = h;
    }
  }

  /**
   * Finds the next focusable child in the specified direction.
   * @param event The focus resolution event.
   * @returns The next focusable view or undefined.
   */
  override findNextFocusable(event: INextFocusResolutionEvent): IFocusable | NextViewFocus | undefined {
    const result = super.findNextFocusable(event);
    if (result) {
      return result;
    }
    return this.getClosestChild(event);
  }

  /**
   * Finds the closest child view in the direction of focus movement.
   * @param event The focus resolution event.
   * @returns The closest focusable child or undefined.
   */
  getClosestChild(event: INextFocusResolutionEvent): IFocusable | undefined {
    if (!event.originView) {
      return this.children[0];
    }

    let closestIndex: number | undefined;
    // eslint-disable-next-line @hosanna-eslint/no-infinity-usage
    let minDistance = Infinity;

    const origin: IFocusable & Partial<Pick<BaseView<ViewState>, 'isDescendantOf'>> = event.originView;
    const fromViewBounds = this.getViewBounds(event.originView as IHosannaView<ViewState>);
    fromViewBounds.width = 0;
    fromViewBounds.height = 0;

    for (let index = 0; index < this.children.length; index++) {
      const view = this.children[index];
      if (view.canReceiveFocus && view.visible) {
        if (!origin.isDescendantOf) throw new Error('Focus origin does not implement isDescendantOf');
        if (origin.isDescendantOf(view)) continue;
        const viewBounds = this.getViewBounds(view);
        const isInDirection = this.isInDirection(fromViewBounds, viewBounds, event.direction);
        if (isInDirection) {
          const distance = this.calculateDistance(fromViewBounds, viewBounds);
          if (distance < minDistance) {
            minDistance = distance;
            closestIndex = index;
          }
        }
      }
    }

    if (closestIndex !== undefined) {
      return this.children[closestIndex];
    } else {
      return undefined;
    }
  }

  /**
   * Determines if the target bounds are in the specified direction from the source bounds.
   * @param fromBounds The source bounds.
   * @param toBounds The target bounds.
   * @param direction The direction of focus movement.
   * @returns True if in direction, false otherwise.
   */
  private isInDirection(
    fromBounds: { x: number; y: number; width: number; height: number },
    toBounds: { x: number; y: number; width: number; height: number },
    direction: Direction
  ): boolean {
    switch (direction) {
      case Direction.Left:
        return toBounds.x + toBounds.width <= fromBounds.x;
      case Direction.Right:
        return toBounds.x >= fromBounds.x + fromBounds.width;
      case Direction.Up:
        return toBounds.y + toBounds.height <= fromBounds.y;
      case Direction.Down:
        return toBounds.y >= fromBounds.y + fromBounds.height;
      default:
        return false;
    }
  }

  /**
   * Gets the bounding rectangle of a view from its renderer.
   * @param view The view to get bounds for.
   * @returns The bounding rectangle.
   */
  private getViewBounds(view: IHosannaView<ViewState>) {
    return view.getBoundsInApp()
  }

  /**
   * Calculates the Euclidean distance between the centers of two rectangles.
   * @param bounds1 The first rectangle.
   * @param bounds2 The second rectangle.
   * @returns The distance between centers.
   */
  private calculateDistance(
    bounds1: { x: number; y: number; width: number; height: number },
    bounds2: { x: number; y: number; width: number; height: number }
  ): number {
    const center1 = {
      x: bounds1.x + bounds1.width / 2,
      y: bounds1.y + bounds1.height / 2,
    };
    const center2 = {
      x: bounds2.x + bounds2.width / 2,
      y: bounds2.y + bounds2.height / 2,
    };
    return Math.sqrt(Math.pow(center1.x - center2.x, 2) + Math.pow(center1.y - center2.y, 2));
  }

  /**
   * Finds the next focusable index in the specified direction and axis.
   * @param currentIndex The current index.
   * @param offset The offset to move.
   * @param axis The axis ('x' or 'y').
   * @returns The next focusable index.
   */
  private findNextFocusableIndex(currentIndex: number, offset: number, axis: 'x' | 'y'): number {
    let nextIndex = currentIndex;
    while (true) {
      nextIndex += offset;
      if (nextIndex < 0 || nextIndex >= this.children.length) {
        return currentIndex;
      }
      const nextView = this.children[nextIndex];
      if (nextView && nextView.canReceiveFocus && nextView.visible) {
        return nextIndex;
      }
    }
  }
}
