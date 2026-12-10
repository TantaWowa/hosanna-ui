// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { ButtonViewStruct, Button } from '@hs-generated/hosanna-ui/views/controls/Button-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { ButtonState } from '@hs-generated/hosanna-ui/views/controls/Button-generated-struct';
export { ButtonViewStruct, Button };

import { layoutState, state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '../lib/view-api';

import { Label } from '../primitives/Label';
import { Image } from '../primitives/Image';
import { ISGNEffect, ISGNRectangle, SGImageLoadDisplayMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Rectangle } from '../primitives/Rectangle';
import { FragmentView } from './FragmentView';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { HsInputEventType } from '@hs-src/hosanna-ui/lib/input/input-api';
import { ISGNGroup, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { MeasurementUtils } from '../../lib/MeasurementUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ViewPhase } from '../../lib/renderer-api';
import { IAudioGuideItem, ViewStatus } from '../../hosanna-api';
import { AnimationFieldBinding } from '../../lib/animation';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ButtonEvent extends ViewEvent<ButtonView> { }

/** Build-generated nine-patch metadata. Offsets keep shadows outside the logical button bounds. */
export interface ButtonBackgroundImage {
  uri: string;
  translationOffset: [number, number];
  sizeOffset: [number, number];
}

/**
 * Edge insets accepted by the Button padding props, in object form `{ top, right, bottom, left }`.
 * Any omitted edge defaults to 0.
 */
export type ButtonEdgeInsets = { top?: number; right?: number; bottom?: number; left?: number };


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
 *   console.debug('clicked on ', event.view.text);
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
  /** Icon size as [width, height]. Default 36x36. */
  @layoutState iconSize = [36, 36];
  /** Whether the button is focused. */
  @state isFocused = false;
  /** Click event handler. */
  @state onClick?: ViewEventHandler<ButtonEvent>;
  /** URI for the button background image. */
  @state backgroundUri = '';
  /** Generated image descriptor in theme.buttonBackgrounds, including shadow outsets. */
  @state backgroundImageStyleKey = '';
  /** Rectangle control style for the background. Uses Effect when supported; otherwise the generated image descriptor is used. */
  @state backgroundRectangleStyleKey = '';
  /** Configured Effect layers (native or hybrid). Uses the generated image when Effects are unavailable. */
  @state backgroundFragmentStyleKey = '';
  /** Padding for the image or rectangle background, as `{ top, right, bottom, left }`. */
  @state focusRectPadding: ButtonEdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Padding for the button label/content, as `{ top, right, bottom, left }`. */
  @state padding: ButtonEdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  @state labelOpacity = 1;
  /** Gap between icon and label when both present. */
  @state iconLabelGap = 12;
  /** Horizontal alignment from style (e.g. "left", "center"). */
  @state horizontalAlignment?: SGHorizontalAlignment;

  @inject({ eager: true }) private measurementUtils!: MeasurementUtils;

  /** Whether this is a composite view. */
  compositeView = false;
  /** Default style key for the button. */
  protected defaultStyleKey? = 'controls.Button.default';

  /**
   * Resolves an `{ top, right, bottom, left }` inset object to a `[left, top, right, bottom]`
   * tuple for layout math. Any omitted edge defaults to 0.
   */
  private resolveEdgeInsets(value: ButtonEdgeInsets): [number, number, number, number] {
    return [value.left ?? 0, value.top ?? 0, value.right ?? 0, value.bottom ?? 0];
  }

  /**
   * Returns the child views for the button, including background, label, and icon.
   * @returns An array of child view structures.
   */
  private backgroundEffectSupported?: boolean;

  private canUseBackgroundEffect(): boolean {
    if (this.backgroundEffectSupported === undefined) {
      const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
      this.backgroundEffectSupported = rectangle.hasField('effect');
      if (this.backgroundEffectSupported) {
        const effect = CreateObject<ISGNEffect>('roSGNode', 'Effect');
        this.backgroundEffectSupported = effect.supported;
      }
    }
    return this.backgroundEffectSupported;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const hasIcon = this.iconUri !== '';
    const w = this.calculatedWidth;
    const h = this.calculatedHeight;
    const iconW = this.iconSize[0];
    const iconH = this.iconSize[1];
    const iconLabelOffset = hasIcon ? iconW + this.iconLabelGap : 0;
    const pad = this.resolveEdgeInsets(this.focusRectPadding);
    const contentPad = this.resolveEdgeInsets(this.padding);
    const imageStyle = this.backgroundImageStyleKey
      ? this.appConfig.get<ButtonBackgroundImage>(`theme.buttonBackgrounds.${this.backgroundImageStyleKey}`)
      : undefined;
    const hasImageBackground = imageStyle !== undefined;
    const hasFragmentBackground = this.backgroundFragmentStyleKey !== '' && this.canUseBackgroundEffect();
    const hasRectangleBackground = this.backgroundRectangleStyleKey !== '' && (!hasImageBackground || this.canUseBackgroundEffect());
    const hasFocusRect = hasFragmentBackground || hasRectangleBackground || hasImageBackground || this.backgroundUri !== '';
    const bgW = hasFocusRect ? w - pad[0] - pad[2] : w;
    const bgH = hasFocusRect ? h - pad[1] - pad[3] : h;
    const bgX = hasFocusRect ? pad[0] : 0;
    const bgY = hasFocusRect ? pad[1] : 0;
    const contentW = Math.max(0, w - contentPad[0] - contentPad[2] - iconLabelOffset);
    const contentH = Math.max(0, h - contentPad[1] - contentPad[3]);
    const iconX = contentPad[0];
    const iconY = contentPad[1] + (contentH - iconH) / 2;
    const labelX = contentPad[0] + iconLabelOffset;
    const labelY = contentPad[1];
    const background = hasFragmentBackground
      ? FragmentView({
        id: 'backgroundImage',
        fragmentStyleKey: this.backgroundFragmentStyleKey,
        viewStatus: this.activeViewStatus,
        itemContent: { width: bgW, height: bgH },
        width: bgW,
        height: bgH,
        canReceiveFocus: false
      })
      : hasRectangleBackground
      ? Rectangle({
        id: 'backgroundImage',
        styleKey: this.backgroundRectangleStyleKey,
        viewStatus: this.activeViewStatus,
        width: bgW,
        height: bgH
      })
      : Image({
        id: 'backgroundImage',
        imageUri: imageStyle ? imageStyle.uri : this.backgroundUri,
        color: imageStyle ? '#FFFFFFFF' : this.backgroundColor,
        loadSync: imageStyle ? imageStyle.uri.startsWith('pkg:/') || imageStyle.uri.startsWith('cachefs:/') : false,
        width: bgW + (imageStyle?.sizeOffset[0] ?? 0),
        height: bgH + (imageStyle?.sizeOffset[1] ?? 0),
        loadDisplayMode: imageStyle ? SGImageLoadDisplayMode.ScaleToFill : SGImageLoadDisplayMode.LimitSize
      });
    return [
      background.translation([bgX + (!hasFragmentBackground && !hasRectangleBackground ? imageStyle?.translationOffset[0] ?? 0 : 0), bgY + (!hasFragmentBackground && !hasRectangleBackground ? imageStyle?.translationOffset[1] ?? 0 : 0)]),
      Label({
        id: 'sgLabel',
        text: this.text,
        opacity: this.labelOpacity
      })
        .hidden(this.collapsed === true)
        .translation([labelX, labelY])
        .fontKey(this.titleFontKey)
        .size(contentW, contentH)
        .horizontalAlignment(this.horizontalAlignment ?? (hasIcon ? SGHorizontalAlignment.Left : SGHorizontalAlignment.Center))
        .verticalAlignment(SGVerticalAlignment.Center)
        .color(this.color),
      Image({ imageUri: this.iconUri, color: this.iconColor, width: iconW, height: iconH })
        .visible(this.iconUri !== '')
        .imageUri(this.iconUri)
        .id('iconImage')
        .styleKey(this.iconStyleKey)
        .translation([iconX, iconY])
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
        numLines: 1,
        monospacedDigits: false
      });
      if (w === 0) {
        const iconSpace = this.iconUri !== '' ? this.iconSize[0] + 12 : 0;
        w = size.width + 60 + iconSpace;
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

  protected override updateViewStatus(viewStatus: ViewStatus) {
    let resolvedStatus = viewStatus;
    if (this.isSelected) {
      if (viewStatus === ViewStatus.Normal) resolvedStatus = ViewStatus.Selected;
      if (viewStatus === ViewStatus.Focused && this.activeStyle?.animated && this.activeStyle.focusSelected) {
        resolvedStatus = ViewStatus.FocusSelected;
      }
    }
    super.updateViewStatus(resolvedStatus);
  }

  /**
   * Keep the resting view status in sync with `isSelected` for buttons that drive selection
   * via that prop (e.g. TabSelector tabs). Focus/blur already resolve the focused-vs-resting
   * look, but when `isSelected` changes while the button is NOT focused (a sibling becomes
   * selected, or the initial selected item that never received focus) no focus/blur fires, so
   * the resting status would be stale.
   *
   * Deliberately narrow so it never clobbers callers that manage `viewStatus` themselves
   * without using selection (e.g. CheckBox passes a `viewStatus` and never sets `isSelected`):
   * - only force `Selected` when `isSelected` is explicitly true this render;
   * - only reset to `Normal` on a real true -> false transition (was selected, now not).
   * A button whose `isSelected` was never true is left untouched. Focused buttons are skipped
   * so a freshly-selected item that keeps focus stays in its focused style.
   */
  override applyStateChanges(nextState?: T): void {
    const pendingSelected = this.pendingState.isSelected;
    const wasSelected = this.state.isSelected === true;
    if (this.viewPhase === ViewPhase.Initial && pendingSelected === true && this.activeStyle?.animated) {
      if (this.pendingState.viewStatus === undefined || this.pendingState.viewStatus === ViewStatus.Normal) {
        this.pendingState.viewStatus = ViewStatus.Selected;
      }
    }
    super.applyStateChanges(nextState);
    if (this.isFocused) {
      if (pendingSelected !== undefined && this.activeStyle?.animated && this.activeStyle.focusSelected) {
        this.updateViewStatus(this.isSelected ? ViewStatus.FocusSelected : ViewStatus.Focused);
      }
      return;
    }
    if (pendingSelected === true) {
      this.updateViewStatus(ViewStatus.Selected);
    } else if (pendingSelected === false && wasSelected) {
      this.updateViewStatus(ViewStatus.Normal);
    }
  }

  /**
   * Handles key events, triggering the click handler on OK key.
   * @param keyEvent The key event.
   */
  override onInputEvent(keyEvent: HsInputEvent): void {
    console.debug(`[Button] onInputEvent called - text: "${this.text}", key: ${keyEvent.key}, isKeyPress: ${keyEvent.isKeyPress}, isActive: ${this.isActive}, hasOnClick: ${!!this.onClick}`);
    const isPointerClick = keyEvent.type === HsInputEventType.Click;
    const isOkKeyPress = keyEvent.key === Key.Ok && keyEvent.isKeyPress;
    if (isPointerClick || isOkKeyPress) {
      if (!this.isActive) {
        console.debug('ignoring click on inactive button', this.text);
        keyEvent.preventDefault = true;
        return;
      }
      if (this.onClick) {
        console.debug(`[Button] Calling onClick handler for button "${this.text}"`);
        const event: ButtonEvent = {
          view: this,
          type: 'click',
          preventDefault: false
        }
        this.onClick(event);
        console.debug(`[Button] onClick handler completed for button "${this.text}"`);
        keyEvent.preventDefault = true;
      } else {
        console.warn(`[Button] No onClick handler set for button "${this.text}"`);
      }
    }
    super.onInputEvent(keyEvent);
  }

  override getAudioGuideItem(): IAudioGuideItem {
    return this.configureAudioGuideItem(this.audioGuideItem || `Button: ${this.text} ${this.audioGuideHint}. `);
  }

  override getAnimationPropsForStateProperty(prop: string): AnimationFieldBinding[] | undefined {
    if (prop === 'labelOpacity') {
      return [{ view: this.getSubView('sgLabel')!, field: 'opacity' }];
    } else if (prop === 'backgroundColor') {
      if (this.backgroundImageStyleKey !== '' || this.backgroundRectangleStyleKey !== '' || this.backgroundFragmentStyleKey !== '') {
        return undefined;
      }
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
