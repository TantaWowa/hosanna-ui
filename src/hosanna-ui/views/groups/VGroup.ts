// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { VGroupViewStruct, VGroup } from '@hs-generated/hosanna-ui/views/groups/VGroup-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { VGroupState } from '@hs-generated/hosanna-ui/views/groups/VGroup-generated-struct';
export { VGroupViewStruct, VGroup };

import { Direction } from '@hs-src/hosanna-bridge-core/api';
import type { IFocusable, INextFocusResolutionEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { SGHorizontalAlignment, SGVerticalAlignment, ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { aggregateView, state } from '../../lib/decorators';
import { NextViewFocus, ViewState } from '../lib/view-api';
import { GroupFocusEntryStrategy } from './GroupFocusEntryStrategy';
import { BaseView } from '../lib/BaseView';
import { getLayoutChildren } from '../lib/utils';


/**
 * VGroupView is a composite view for displaying children in a vertical layout.
 *
 * @remarks
 * - Supports configurable alignment and spacing.
 * - Handles focus navigation and layout measurement.
 *
 * @example
 * VGroup(
 *      items.map(item =>
 *          Label({ text: text, fontStyleKey: this.labelFontStyleKey })
 *              .canReceiveFocus(true)
 *      )
 *  )
 */
@aggregateView('VGroup')
export class VGroupView extends BaseView<VGroupState> {
  /** Whether to add item spacing after the last child. */
  @state addItemSpacingAfterChild = false;
  /** Horizontal alignment of the group content. */
  @state horizAlignment = SGHorizontalAlignment.Left;
  /** Spacing between items. */
  @state itemSpacing = 0;
  /** Vertical alignment of the group content. */
  @state vertAlignment = SGVerticalAlignment.Top;
  /** How this group chooses a child when focus enters from outside the group. */
  @state focusEntryStrategy = GroupFocusEntryStrategy.Default;

  /** List of child views to be laid out in the group. */
  private layoutChildrenList: BaseView<ViewState>[] = [];
  /** Maximum width among all children in the group. */
  private maxGroupWidth = 0;
  /** Vertical offset for group alignment. */
  private yOffset = 0;

  /** Indicates this is a composite view. */
  compositeView = true;

  /**
   * Creates the native renderer for this group view.
   * @returns The native group renderer instance.
   */
  protected override createRenderer(): ISGNGroup {
    return this.reserveRenderer('Group') as ISGNGroup;
  }

  /**
   * Renders the group view with the given state changes.
   * @param changes Partial state changes to apply.
   */
  override render(changes: VGroupState): void {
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
   * Lays out the group view at the specified position.
   * @param x The x-coordinate.
   * @param y The y-coordinate.
   * @param parentWidth The width of the parent container.
   * @param parentHeight The height of the parent container.
   */
  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number): void {
    this.calculatedX = x;
    this.calculatedY = y;

    if (this.renderer) {
      if (this.renderer.translation) {
        this.renderer.translation = [x, y];
        this._rendereredTranslation = [x, y];
      }
    }
  }

  /**
   * Lays out the child views in the group according to the current configuration.
   */
  override layoutChildren() {
    if (!this.includeInLayout) {
      return;
    }
    const oh = this.calculatedHeight;
    const ow = this.calculatedWidth;
    const space = this.itemSpacing;

    let y = this.yOffset;
    for (const child of this.layoutChildrenList) {
      const x = this.horizAlignment === SGHorizontalAlignment.Left
        ? 0
        : this.horizAlignment === SGHorizontalAlignment.Center
          ? (this.maxGroupWidth - child.calculatedWidth) / 2
          : this.maxGroupWidth - child.calculatedWidth;
      child.layoutAt(x, y, oh, ow);
      y += child.calculatedHeight + space;
    }
    y -= space;
  }

  /**
   * Measures the group and its children, updating layout properties.
   */
  override measure() {
    if (!this.includeInLayout) {
      this.calculatedHeight = 0;
      this.calculatedWidth = 0;
      return;
    }
    this.layoutChildrenList = getLayoutChildren(this.children);
    this.maxGroupWidth = this.getMaxGroupWidth();
    this.yOffset = this.getYOffset();

    let y = this.yOffset;
    const space = this.itemSpacing;
    for (const child of this.layoutChildrenList) {
      y += child.calculatedHeight + space;
    }
    y -= space;
    this.calculatedWidth = this.maxGroupWidth;
    this.calculatedHeight = this.height && this.height > 0 ? this.height : y;
  }

  /**
   * Returns the maximum width among all children in the group.
   * @returns The maximum child width.
   */
  private getMaxGroupWidth(): number {
    if (this.width) {
      if (this.width > 0) {
        return this.width;
      }
    }

    let maxWidth = 0;
    for (const child of this.layoutChildrenList) {
      if (child.calculatedWidth !== undefined) {
        if (child.calculatedWidth > maxWidth) {
          maxWidth = child.calculatedWidth;
        }
      }
    }
    return maxWidth;
  }

  /**
   * Calculates the vertical offset for group alignment.
   * @returns The y offset.
   */
  private getYOffset(): number {
    if (!this.height || this.vertAlignment === SGVerticalAlignment.Top) {
      return 0;
    }

    let sumChildrenHeight = 0;
    let validChildCount = 0;

    for (const child of this.layoutChildrenList) {
      if (child.calculatedHeight !== undefined) {
        sumChildrenHeight = sumChildrenHeight + child.calculatedHeight;
        validChildCount = validChildCount + 1;
      }
    }

    if (validChildCount > 1 && this.itemSpacing) {
      sumChildrenHeight = sumChildrenHeight + (validChildCount - 1) * this.itemSpacing;
    }

    let yOffset = 0;
    if (this.height && this.height > 0) {
      if (this.vertAlignment === SGVerticalAlignment.Center) {
        yOffset = (this.height - sumChildrenHeight) / 2;
      } else if (this.vertAlignment === SGVerticalAlignment.Bottom) {
        yOffset = this.height - sumChildrenHeight;
      }
    }

    return yOffset;
  }

  /**
   * Finds the next focusable child in the specified direction.
   * @param event The focus resolution event.
   * @returns The next focusable view or undefined.
   */
  findNextFocusable(event: INextFocusResolutionEvent): IFocusable | NextViewFocus | undefined {
    if (this.eventHandlers['onFindNextFocusable']) {
      // User has completely overridden focus management
      return this.eventHandlers['onFindNextFocusable'](event);
    }

    if (event.direction === Direction.Left || event.direction === Direction.Right) {
      // I don't handle left or right
      return this.findNextFocusableUsingFocusMap(event.direction);
    }

    if (event.direction === Direction.None || !this.focusedChildId) {
      // Try to restore to the previous focused child, or find a suitable one
      if (!this.restoreFocusToFocusedChildId()) {
        // I have received focus directly
        // In this case we need to get the nearest to the fromView
        return this.findNextFocusableView(1, event);
      }
    }

    const result = this.findNextFocusableView(event.direction === Direction.Up ? -1 : 1, event);
    if (result) {
      const entryTarget = (result as unknown as { resolveFocusEntryTarget?: (event: INextFocusResolutionEvent) => IFocusable | undefined }).resolveFocusEntryTarget?.(event);
      return entryTarget ?? result;
    } else {
      // I have left the group
      return this.findNextFocusableUsingFocusMap(event.direction);
    }
  }
}
