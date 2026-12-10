// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { HGroupViewStruct, HGroup } from '@hs-generated/hosanna-ui/views/groups/HGroup-generated-struct';

export { HGroupViewStruct, HGroup }

import { aggregateView, state } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { NextViewFocus, ViewState } from '../lib/view-api';
import { GroupFocusEntryStrategy } from './GroupFocusEntryStrategy';

import { SGHorizontalAlignment, SGVerticalAlignment, ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Direction } from '@hs-src/hosanna-bridge-core/api';
import type { IFocusable, INextFocusResolutionEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { getLayoutChildren } from '../lib/utils';

/**
 * State interface for {@link HGroupView}.
 */
export interface HGroupState extends ViewState {
  /** Whether to add item spacing after the last child. */
  addItemSpacingAfterChild?: boolean;
  /** Horizontal alignment of the group content. */
  horizAlignment?: SGHorizontalAlignment;
  /** Spacing between items. */
  itemSpacing?: number;
  /** Vertical alignment of the group content. */
  vertAlignment?: SGVerticalAlignment;
  /** How this group chooses a child when focus enters from outside the group. */
  focusEntryStrategy?: GroupFocusEntryStrategy;
}

/**
 * HGroupView is a composite view for displaying children in a horizontal layout.
 *
 * @remarks
 * - Supports configurable alignment and spacing.
 * - Handles focus navigation and layout measurement.
 *
 * @example
 * ```typescript
 * HGroup(
 *       // this.tabs.map(tabItem =>
 *       items.map(tabItem =>
 *         Button({ text: tabItem.title, styleKey: this.buttonStyleKey })
 *           .customData(tabItem)
 *           .hidden(!tabItem.title)
 *           .onClick((event) => this.handleTabClick(event))
 *           .isSelected(this.selectedItem?.title === tabItem?.title)
 *       )
 *     )
 * ```
 */
@aggregateView('HGroup')
export class HGroupView extends BaseView<HGroupState> {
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
  /** Maximum height among all children in the group. */
  private maxGroupHeight = 0;
  /** Horizontal offset for group alignment. */
  private xOffset = 0;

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
  override render(changes: HGroupState): void {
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
   * Lays out the child views in the group according to the current configuration.
   */
  override layoutChildren() {
    if (!this.includeInLayout) {
      return;
    }
    const w = this.calculatedWidth;
    const h = this.calculatedHeight;
    const space = this.itemSpacing;
    let x = this.xOffset;
    for (const child of this.layoutChildrenList) {
      const y = this.vertAlignment === SGVerticalAlignment.Top
        ? 0
        : this.vertAlignment === SGVerticalAlignment.Center
          ? (this.maxGroupHeight - child.calculatedHeight) / 2
          : this.maxGroupHeight - child.calculatedHeight;
      child.layoutAt(x, y, w, h);
      x += child.calculatedWidth + space;
    }
    x -= space;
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
    this.maxGroupHeight = this.getMaxGroupHeight();
    this.xOffset = this.getXOffset();

    let x = this.xOffset;
    const space = this.itemSpacing;
    for (const child of this.layoutChildrenList) {
      x += child.calculatedWidth + space;
    }
    x -= space;
    this.calculatedHeight = this.maxGroupHeight;
    this.calculatedWidth = this.width && this.width > 0 ? this.width : x;
  }

  /**
   * Returns the maximum height among all children in the group.
   * @returns The maximum child height.
   */
  private getMaxGroupHeight(): number {
    if (this.height) {
      if (this.height > 0) {
        return this.height;
      }
    }

    let maxHeight = 0;
    for (const child of this.layoutChildrenList) {
      if (child.calculatedHeight !== undefined) {
        if (child.calculatedHeight > maxHeight) {
          maxHeight = child.calculatedHeight;
        }
      }
    }
    return maxHeight;
  }

  /**
   * Calculates the horizontal offset for group alignment.
   * @returns The x offset.
   */
  private getXOffset(): number {
    if (!this.width || this.horizAlignment === SGHorizontalAlignment.Left) {
      return 0;
    }

    let sumChildrenWidth = 0;
    let validChildCount = 0;

    for (const child of this.layoutChildrenList) {
      if (child.calculatedWidth !== undefined) {
        sumChildrenWidth = sumChildrenWidth + child.calculatedWidth;
        validChildCount = validChildCount + 1;
      }
    }

    if (validChildCount > 1 && this.itemSpacing) {
      sumChildrenWidth = sumChildrenWidth + (validChildCount - 1) * this.itemSpacing;
    }

    let xOffset = 0;
    if (this.width && this.width > 0) {
      if (this.horizAlignment === SGHorizontalAlignment.Center) {
        xOffset = (this.width - sumChildrenWidth) / 2;
      } else if (this.horizAlignment === SGHorizontalAlignment.Right) {
        xOffset = this.width - sumChildrenWidth;
      }
    }

    return xOffset;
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
   * Finds the next focusable child in the specified direction.
   * @param event The focus resolution event.
   * @returns The next focusable view or undefined.
   */
  findNextFocusable(event: INextFocusResolutionEvent): IFocusable | NextViewFocus | undefined {
    if (this.eventHandlers['onFindNextFocusable']) {
      // User has completely overridden focus management
      const result = this.eventHandlers['onFindNextFocusable'](event);

      //FIXMETRANSPILER: The transpiler needs to warn us that this is a vague type that could cause problems
      if ((result && typeof result !== 'string') || (typeof result === 'string' && result !== NextViewFocus.None)) {
        return result;
      }
    }

    if (event.direction === Direction.Up || event.direction === Direction.Down) {
      // I don't handle left or right
      return this.findNextFocusableUsingFocusMap(event.direction);
    }

    if (event.direction === Direction.None) {
      const view = this.getViewToRestoreFocusTo();
      if (view) {
        return view;
      }
      // I have received focus directly
      // In this case we need to get the nearest to the fromView
      return this.findNextFocusableView(1, event);
    }

    const result = this.findNextFocusableView(event.direction === Direction.Left ? -1 : 1, event);
    if (result) {
      const entryTarget = (result as unknown as { resolveFocusEntryTarget?: (event: INextFocusResolutionEvent) => IFocusable | undefined }).resolveFocusEntryTarget?.(event);
      return entryTarget ?? result;
    } else {
      // I have left the group
      return this.findNextFocusableUsingFocusMap(event.direction);
    }
  }
}
