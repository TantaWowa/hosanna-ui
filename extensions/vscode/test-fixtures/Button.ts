// eslint-disable-next-line @hosanna-tools/no-hosanna-generated-imports
import { ButtonViewStruct, Button, ButtonState } from '@hosanna-generated/test-files/Button-generated-struct';
export { ButtonViewStruct, Button };
import { layoutState, state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '../lib/view-api';

import { Label } from '../primitives/Label';
import { Image } from '../primitives/Image';
import { Key } from '../../../hosanna-bridge-lib/api';
import { KeyEvent } from '../../../hosanna-bridge-lib/IFocusManager';
import { ISGNGroup, SGHorizontalAlignment, SGVerticalAlignment } from '../../../hosanna-bridge-targets/common/sg-api';
import { MeasurementUtils } from '../../lib/MeasurementUtils';
import { inject } from '../../../hosanna-bridge-lib/decorators';
import { ViewPhase } from '../../lib/renderer-api';
import { IAudioGuideItem } from '../../hosanna-api';
import { AnimationFieldBinding } from '../../lib/animation';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ButtonEvent extends ViewEvent<ButtonView> { }


/**
 * ButtonView is a composite view for displaying a customizable button with text, icon, and background.
 *
 * @remarks
 * - Supports custom text, icon, background color, and font.
 * - Handles focus, selection, and expand/collapse behavior.
 * - Integrates with measurement utilities for dynamic sizing.
 * - Emits click events and supports keyboard interaction.
 *
 * @example
 * ```typescript
 * Button({
 *   translation: [100, 900],
 *   styleKey: 'controls.Button.primary',
 *   text: "Button 1: ",
 *   color: this.white,
 * }).onClick((event: ButtonEvent) => {
 *   console.info('clicked on ', event.view.text);
 *   this.isOn = true;
 * }).isInitialFocus()
 * ```
 */
@view('Button')
export class ButtonView<T extends ButtonState = ButtonState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /** The button text. */
  @state text = 'Click me';
  /** Whether the button is active. */
  @state isActive = true;
  /** Whether the button is selected. */
  @state isSelected = false;
  /** Whether the button is collapsed. */
  @state collapsed = false;
  /** Whether the button expands on focus. */
  @state expandOnFocus = false;
  /** URI for the button icon. */
  @state iconUri = '';
  /** Text color. */
  @state color = '#ffffff';
  /** Background color. */
  @state backgroundColor = '#ffffff';
  /** Icon color. */
  @state iconColor = '#ffffff';
  /** Font key for the button title. */
  @state titleFontKey = 'Medium,30';
  /** Button width. */
  @layoutState width = 300;
  /** Button height. */
  @layoutState height = 50;
  /** Style key for the icon. */
  @state iconStyleKey = '';
  /** Whether the button is focused. */
  @state isFocused = false;
  /** Click event handler. */
  @state onClick?: ViewEventHandler<ButtonEvent>;
  /** URI for the button background image. */
  @state backgroundUri = '';
  @state labelOpacity = 1;

  @inject() private measurementUtils!: MeasurementUtils;

  /** Whether this is a composite view. */
  compositeView = false;
  /** Default style key for the button. */
  protected defaultStyleKey? = 'controls.Button.default';

  /**
   * Returns the child views for the button, including background, label, and icon.
   * @returns An array of child view structures.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    const hasIcon = this.iconUri !== '';
    const w = this.calculatedWidth;
    const h = this.calculatedHeight;
    return [
      Image({
        id: 'backgroundImage',
        imageUri: this.backgroundUri,
        color: this.backgroundColor,
        width: w,
        height: this.height
      }),
      Label({
        id: 'sgLabel',
        text: this.text,
        opacity: this.labelOpacity
      })
        .hidden(this.collapsed === true)
        .translation([hasIcon ? 90 : 0, 0])
        .fontKey(this.titleFontKey)
        .size(w, h)
        .horizontalAlignment(hasIcon ? SGHorizontalAlignment.Left : SGHorizontalAlignment.Center)
        .verticalAlignment(SGVerticalAlignment.Center)
        .color(this.color),
      Image({ imageUri: this.iconUri, color: this.iconColor })
        .visible(this.iconUri !== '')
        .imageUri(this.iconUri)
        .id('iconImage')
        .styleKey(this.iconStyleKey)
    ];
  }

  /**
   * Measures and sets the calculated width and height of the button based on its content.
   */
  override measure() {
    let w = this.width;
    if (this.collapsed) {
      w = 70;
    }
    let h = this.height;
    if (w === 0 || h === 0) {
      const size = this.measurementUtils.getTextSize({
        text: this.text,
        fontKey: this.titleFontKey,
        wrap: false,
        maxLines: 1,
        lineSpacing: 0,
        size: [this.width, this.height],
        fontStyleKey: '',
        numLines: 1
      });
      if (w === 0) {
        w = size.width + 60 + (this.iconUri !== '' ? 90 : 0);
      }
      if (h === 0) {
        h = size.height;
      }
    }
    this.calculatedWidth = w;
    this.calculatedHeight = h;
  }

  /**
   * Handles view phase changes, such as mounting and expanding/collapsing.
   * @param phase The current view phase.
   */
  override onViewPhaseChange(phase: ViewPhase) {
    super.onViewPhaseChange(phase);
    if (phase === ViewPhase.Mounted && this.expandOnFocus === true) {
      this.collapsed = true;
    }
  }

  /**
   * Handles focus event, expanding the button if needed.
   */
  override onFocus() {
    super.onFocus();
    if (this.expandOnFocus) {
      this.collapsed = false;
    }
  }

  /**
   * Handles blur event, collapsing the button if needed.
   */
  override onBlur() {
    super.onBlur();
    if (this.expandOnFocus) {
      this.collapsed = true;
    }
  }

  /**
   * Handles key events, triggering the click handler on OK key.
   * @param keyEvent The key event.
   */
  override onKeyEvent(keyEvent: KeyEvent): void {
    if (keyEvent.key === Key.Ok && keyEvent.isKeyPress) {
      if (!this.isActive) {
        console.info('ignoring click on inactive button', this.text);
        keyEvent.preventDefault = true;
        return;
      }
      if (this.onClick) {
        const event: ButtonEvent = {
          view: this,
          type: 'click',
          preventDefault: false
        }
        this.onClick(event);
        keyEvent.preventDefault = true;
      }
    }
    super.onKeyEvent(keyEvent);
  }

  override getAudioGuideItem(): IAudioGuideItem {
    return this.configureAudioGuideItem(this.audioGuideItem || `Button: ${this.text} ${this.audioGuideHint}. `);
  }

  override getAnimationPropsForStateProperty(prop: string): AnimationFieldBinding[] | undefined {
    if (prop === 'labelOpacity') {
      return [{ view: this.getSubView('sgLabel')!, field: 'opacity' }];
    } else if (prop === 'backgroundColor') {
      // Return the properties for the sgLabel only
      return [{
        view: this.getSubView('backgroundImage')!,
        field: 'color'
      }];
    } else if (prop === 'color') {
      return [{ view: this.getSubView('sgLabel')!, field: 'color' }];
    } else if (prop === 'iconColor') {
      return [{ view: this.getSubView('iconImage')!, field: 'color' }];
    }
    return super.getAnimationPropsForStateProperty(prop);
  }

}
