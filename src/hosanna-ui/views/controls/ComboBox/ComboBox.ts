// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { ComboBoxViewStruct, ComboBox } from '@hs-generated/hosanna-ui/views/controls/ComboBox/ComboBox-generated-struct';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { ComboBoxState } from '@hs-generated/hosanna-ui/views/controls/ComboBox/ComboBox-generated-struct';

export { ComboBoxViewStruct, ComboBox }
import { state, view } from '../../../lib/decorators';
import { Group, GroupView } from '../../groups/Group';
import { VGroup } from '../../groups/VGroup';
import { BaseView } from '../../lib/BaseView';
import { NextViewFocus, ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '../../lib/view-api';
import { Popup } from '.././Popup';
import { Spacer } from '../../groups/Spacer';
import { Image } from '../../primitives/Image';
import { Rectangle } from '../../primitives/Rectangle';
import { IComboBoxItem, DropdownPosition, IAudioGuideItem } from '../../../hosanna-api';
import { ComboBoxCard } from './ComboBoxCard';
import { ComboBoxButton } from './ComboBoxButton';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment, ScrollView } from '../ScrollView';

/**
 * Event type for selection change in {@link ComboBoxView}.
 */
export interface ComboBoxEvent extends ViewEvent<ComboBoxView> {
  /** The selected index. */
  index: number;
}

/**
 * ComboBoxView is a composite view for displaying a dropdown combo box.
 *
 * @remarks
 * - Renders a button and a dropdown list of selectable items.
 * - Supports custom rendering, focus management, and selection events.
 *
 * @example
 * ComboBox({
 *   items: this.appInfo.languages,
 *   isDropdownOpen: false,
 *   width: this.formWidth,
 * })
 *   .selectedIndex(this.appInfo.languages.findIndex((lang) => lang.id === this.sharedProfile.languageId))
 *   .onSelectionChange((event) => this.sharedProfile.languageId = event.item.id)
 */
@view('ComboBox')
export class ComboBoxView<T extends ComboBoxState = ComboBoxState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /** The items to display in the dropdown. */
  @state items: IComboBoxItem[] = [];
  /** The selected item index. */
  @state selectedIndex: number | undefined = undefined;
  /** Whether the dropdown is open. */
  @state isDropdownOpen = false;
  /** Placeholder text for the button. */
  @state placeholder = '';
  /** Text color for the button. */
  @state color = '';
  /** Background color for the button. */
  @state backgroundColor = '';
  /** Background image URI for the button. */
  @state backgroundUri = '';
  /** Focus image URI for the button. */
  @state buttonFocusUri = '';
  /** Focus color for the button. */
  @state buttonFocusColor = '';
  /** Font key for the button title. */
  @state buttonTitleFontKey = 'theme.fonts.text-bold-24';
  /** Background image URI for the dropdown list. */
  @state listBackgroundImageUri = '';
  /** Background color for the dropdown list. */
  @state listBackgroundColor = '';
  /** Gap between button and list. */
  @state buttonListGap = 9;
  /** Horizontal padding for the button. */
  @state horizPadding = { right: 33, left: 33 };
  /** Icon image URI for the button. */
  @state iconUri = '';
  /** Icon color for the button. */
  @state iconColor = '';
  /** Focus image URI for a single item. */
  @state itemAloneFocusUri = '';
  /** Focus image URI for the top item. */
  @state itemTopFocusUri = '';
  /** Focus image URI for a middle item. */
  @state itemMiddleFocusUri = '';
  /** Focus image URI for the bottom item. */
  @state itemBottomFocusUri = '';
  /** Focus color for items. */
  @state itemFocusColor = '';
  @state isButtonFocusShown = false;
  /** Dropdown position (top or bottom). */
  @state dropdownPosition = DropdownPosition.Bottom;
  /** Maximum number of visible dropdown items before the list scrolls. 0 means uncapped. */
  @state maxVisibleItems = 0;
  /** Event handler called when selection changes. */
  @state onSelectionChange?: ViewEventHandler<ComboBoxEvent>;

  /** Default style key for the ComboBox. */
  protected defaultStyleKey? = 'controls.ComboBox.default';
  /** Number of items in the dropdown. */
  private itemsCount = 0;

  /**
   * Returns the view structure for rendering the ComboBox.
   * @returns An array of ComboBoxButton and dropdown Group.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    const buttonText = this.getButtonText();
    this.itemsCount = this.items.length;
    const dropdownTranslation = this.getDropdownTranslation();
    const visibleItemsCount = this.getVisibleItemsCount();
    const dropdownHeight = this.height * visibleItemsCount;
    return [
      ComboBoxButton({
        id: 'button',
        text: buttonText,
        width: this.width,
        height: this.height,
        titleFontKey: this.buttonTitleFontKey,
        color: this.color,
        backgroundColor: this.backgroundColor,
        backgroundUri: this.backgroundUri,
        focusUri: this.buttonFocusUri,
        focusColor: this.buttonFocusColor,
        isOpened: this.isDropdownOpen,
        horizPadding: this.horizPadding,
        iconUri: this.iconUri,
        iconColor: this.iconColor,
        dropdownPosition: this.dropdownPosition,
      })
        .isInitialFocus()
        .onClick(() => {
          this.isDropdownOpen = !this.isDropdownOpen
          this.speakAudioGuideItem();
        })
        .nextFocusMap({
          down: this.dropdownPosition === DropdownPosition.Bottom ? 'cardsContainer' : undefined,
          up: this.dropdownPosition === DropdownPosition.Top ? 'cardsContainer' : undefined,
          right: this.isDropdownOpen ? NextViewFocus.Maintain : NextViewFocus.None,
          default: undefined
        }),
      Image({
        imageUri: this.buttonFocusUri,
        color: '#ffffff',
        width: this.width,
        height: this.height,
      }).hidden(!this.isButtonFocusShown),

      Group([
        this.isDropdownOpen ?
          Popup([
            this.listBackgroundImageUri ? Image({
              imageUri: this.listBackgroundImageUri,
              color: this.listBackgroundColor,
              width: this.width,
              height: dropdownHeight,
              translation: dropdownTranslation,
            }) : Rectangle({
              color: this.listBackgroundColor,
              width: this.width,
              height: dropdownHeight,
              translation: dropdownTranslation,
            }),

            this.getDropdownCardsView(dropdownTranslation, dropdownHeight)
          ])
            .id('popup')
          :
          Spacer({
            width: 0,
            height: 0
          })
            .id('spacer'),
      ])
        .id('container')
    ];
  }

  /**
   * Calculates the translation for the dropdown popup.
   * @returns The [x, y] translation array.
   */
  private getDropdownTranslation(): number[] {
    const dropdownContainer = this.getSubView<GroupView>('container');
    let dropdownContainerTranslation: [number, number];
    if (dropdownContainer) {
      const dropdownContainerBounds = dropdownContainer.getBoundsInApp();
      if (dropdownContainerBounds) {
        dropdownContainerTranslation = [dropdownContainerBounds.x, dropdownContainerBounds.y];
      } else {
        dropdownContainerTranslation = [0, 0];
      }
    } else {
      dropdownContainerTranslation = [0, 0];
    }

    const dropdownHeight = this.getVisibleItemsCount() * this.height;
    const dropdownTranslation = this.dropdownPosition === DropdownPosition.Top ? [0, - this.buttonListGap - dropdownHeight] : [0, this.height + this.buttonListGap];
    return [dropdownContainerTranslation[0] + dropdownTranslation[0], dropdownContainerTranslation[1] + dropdownTranslation[1]];
  }

  private getDropdownCardsView(dropdownTranslation: number[], dropdownHeight: number): ViewStruct<ViewState> {
    const cards = VGroup(
      this.items.map((item, index) =>
        ComboBoxCard({
          id: `comboBoxCard_${index}`,
          item,
          focusUri: this.getItemFocusUri(index),
          styleKey: 'controls.ComboBoxItem.default',
          width: this.width,
          height: this.height,
          customData: index,
          audioGuideItem: `${item.label}, ComboBox item ${index + 1} of ${this.itemsCount}`,
        })
      ),
    );

    if (this.maxVisibleItems > 0 && this.itemsCount > this.maxVisibleItems) {
      return Group([
        ScrollView([cards.id('comboBoxCards')])
          .id('cardsContainer')
          .canReceiveFocus(this.isDropdownOpen)
          .horizontalAlignment(ScrollHorizontalAlignment.None)
          .verticalAlignment(ScrollVerticalAlignment.Floating)
          .viewportWidth(this.width)
          .viewportHeight(dropdownHeight)
          .onFocusedChildChange((event) => {
            event.preventDefault = true;
          })
          .onInputEvent(this.onCardsContainerHsInputEventHandler.bind(this))
          .nextFocusMap({
            default: NextViewFocus.Maintain,
          })
      ])
        .id('cardsViewport')
        .clippingRect([0, 0, this.width, dropdownHeight])
        .translation(dropdownTranslation)
        .width(this.width)
        .height(dropdownHeight);
    }

    return cards
      .id('cardsContainer')
      .canReceiveFocus(this.isDropdownOpen)
      .onFocusedChildChange((event) => {
        event.preventDefault = true;
      })
      .translation(dropdownTranslation)
      .onInputEvent(this.onCardsContainerHsInputEventHandler.bind(this))
      .nextFocusMap({
        default: NextViewFocus.Maintain,
      });
  }

  private getVisibleItemsCount(): number {
    if (this.maxVisibleItems <= 0) {
      return this.itemsCount;
    }
    return Math.min(this.itemsCount, this.maxVisibleItems);
  }

  /**
   * Gets the focus URI for a dropdown item based on its index.
   * @param index The item index.
   * @returns The focus URI string.
   */
  private getItemFocusUri(index: number): string {
    if (!this.itemsCount || this.itemsCount === 1) {
      return this.itemAloneFocusUri;
    } else if (index === 0) {
      return this.itemTopFocusUri;
    } else if (index === this.itemsCount - 1) {
      return this.itemBottomFocusUri;
    } else {
      return this.itemMiddleFocusUri;
    }
  }

  /**
   * Handles key events in the dropdown list (selects item on OK).
   * @param event The key event.
   */
  private onCardsContainerHsInputEventHandler(event: HsInputEvent): void {
    if (event.key === Key.Ok && event.isKeyPress) {
      event.preventDefault = true;
      this.selectedIndex = (event.view as BaseView<ViewState>).getCustomData<number>();
      this.isDropdownOpen = false;
      this.setFocusedSubview('button');
      if (this.onSelectionChange) {
        const item = this.items[this.selectedIndex];
        HosannaAppUtils.sayText(`ComboBox: ${this.audioGuideHint} Selected item: ${item.label}`, 10, this, true);
        this.onSelectionChange({
          view: this,
          type: 'selectionChange',
          index: this.selectedIndex,
        });
      }
    }
  }

  /**
   * Handles key events for the ComboBox (closes dropdown on Back).
   * @param keyEvent The key event.
   */
  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.isKeyPress) {
      if (keyEvent.key === Key.Back || keyEvent.key === Key.Right || keyEvent.key === Key.Left || keyEvent.key === Key.Up) {
        if (this.isDropdownOpen) {
          this.isDropdownOpen = false;
          keyEvent.preventDefault = true;
          if (keyEvent.key === Key.Back) {
            this.speakAudioGuideItem();
          };
          return;
        }
      }
    }
    super.onInputEvent(keyEvent);
  }


  override onBlur(): void {
    this.isButtonFocusShown = false
  }
  /**
   * Handles focus event for the ComboBox.
   */
  override onFocus(): void {
    console.info(`ComboBox ${this.id} onFocus triggered`);
    this.setFocusedSubview('button');
    this.isButtonFocusShown = true;
    this.speakAudioGuideItem();
  }


  /**
   * Checks if this ComboBox or any child is focused.
   * @returns True if focused, otherwise false.
   */
  private isFocusedOrHasFocusedChild(): boolean {
    if (this.isFocused) {
      console.info(`ComboBox ${this.id} is directly focused`);
      return true;
    }
    for (const child of this.children) {
      if (child.isFocused) {
        console.info(`Child ${child.id} of ComboBox ${this.id} is focused`);
        return true;
      }
      if ((child as ComboBoxView).isFocusedOrHasFocusedChild?.()) {
        console.info(`Descendant of child ${child.id} in ComboBox ${this.id} is focused`);
        return true;
      }
    }
    console.info(`No focus found in ComboBox ${this.id} or its children`);
    return false;
  }

  /**
   * Measures the ComboBox view.
   */
  override measure() {
    this.calculatedWidth = this.width;
    this.calculatedHeight = this.height;
  }

  override getAudioGuideItem(): IAudioGuideItem {
    return this.configureAudioGuideItem(this.audioGuideItem || `ComboBox ${this.audioGuideHint}: Selected item: ${this.getButtonText()} ${this.isDropdownOpen ? 'opened' : 'closed'}`);
  }


  private getButtonText(): string {
    return this.selectedIndex !== undefined && this.selectedIndex >= 0 ? this.items[this.selectedIndex]?.label : this.placeholder;
  }


  private speakAudioGuideItem() {
    if (this.audioGuideItem && !(this.audioGuideItem instanceof String)) {
      const item = this.audioGuideItem as IAudioGuideItem;
      HosannaAppUtils.sayText(item.text, item.priority, this, item.flushPrevious);
    } else {
      const text = this.audioGuideItem || `${this.getButtonText()} ${this.isDropdownOpen ? 'opened' : 'closed'}`;
      HosannaAppUtils.sayText(`ComboBox: ${this.audioGuideHint} Selected ${text}`, 10, this, true);
    }
  }


}
