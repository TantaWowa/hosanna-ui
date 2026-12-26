// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { PopupViewStruct, Popup } from '@hs-generated/hosanna-ui/views/controls/Popup-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { PopupState } from '@hs-generated/hosanna-ui/views/controls/Popup-generated-struct';
export { PopupViewStruct, Popup };

import { aggregateView } from '../../lib/decorators';
import { IHosannaView, ViewState, ViewStruct } from '../lib/view-api';
import { BaseView } from '../lib/BaseView';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

declare function GetGlobalAA(): { popupHolder: ISGNGroup };

/**
 * PopupView is a composite view for displaying popup overlays.
 *
 * @remarks
 * - Used to display floating content above other views.
 * - Handles custom layout and renderer parenting.
 *
 * @example
 * Popup([
 *   Image({
 *     imageUri: this.listBackgroundImageUri,
 *     color: this.listBackgroundColor,
 *     width: this.width,
 *     height: this.items?.length ? this.height * this.items.length : 0,
 *     translation: dropdownTranslation,
 *   }),
 *   VGroup(
 *     this.items.map((item, index) =>
 *       ComboBoxCard({
 *         id: `comboBoxCard_${index}`,
 *         item,
 *         focusUri: this.getItemFocusUri(index),
 *         styleKey: 'controls.ComboBoxItem.default',
 *         width: this.width,
 *         height: this.height,
 *         customData: index,
 *       })
 *     ),
 *   )
 *     .id('cardsContainer')
 *     .canReceiveFocus(this.isDropdownOpen)
 *     .translation(dropdownTranslation)
 *     .onInputEvent(this.onCardsContainerHsInputEventHandler.bind(this))
 *     .focusMap({
 *       default: NextViewFocus.Maintain,
 *     })
 * ])
 */
@aggregateView('Popup')
export class PopupView<T extends PopupState = PopupState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /**
   * Constructs a new PopupView instance.
   */
  constructor() {
    super();
  }

  /**
   * Returns the view structure for rendering the popup.
   * @returns The view structure array.
   */
  override getViews(): ViewStruct<ViewState>[] | undefined {
    return super.getViews();
  }

  /**
   * Adds the renderer to the global popup holder instead of the normal parent.
   * @param parent The parent view.
   * @param childIndex The index at which to add the child.
   */
  override addRendererToParentViewRenderer(parent: IHosannaView<ViewState> | undefined, childIndex = -1) {
    if (this.renderer) {
      GetGlobalAA().popupHolder.appendChild(this.renderer);
    }

    if (this.isDirty) {
      //FIXME - Tgis is getting called a LOT while building view
      // console.debug('Mounted view was dirty, registering for invalidation', this.constructor.name, this.id);
      this.viewManager.invalidateViewState(this);
    }
  }

  /**
   * Lays out the popup at the specified position.
   * @param x The x-coordinate.
   * @param y The y-coordinate.
   * @param parentWidth The width of the parent container.
   * @param parentHeight The height of the parent container.
   */
  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number): void {
    // super.layoutAt(x, y, parentWidth, parentHeight);
    if (this.renderer) {
      const bounds = this.viewOwner.getBoundsInApp() ?? { x: 0, y: 0 }
      this.renderer.translation = [bounds.x, bounds.y];
      this._rendereredTranslation = [bounds.x, bounds.y];
    }
  }

  /**
   * Measures the popup view. Sets calculated width and height to 0.
   */
  protected override measure(): void {
    this.calculatedHeight = 0;
    this.calculatedWidth = 0;
  }
}
