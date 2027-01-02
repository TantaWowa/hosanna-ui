import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGEntry } from './WebSGEntry';
import { WebSGGroup } from './WebSGGroup';
import { WebSGLayoutGroup } from './WebSGLayoutGroup';

// Roku exposes a LayoutGroup, not the private PIN or the verification service.
// Reuse the stock four-slot pad, retaining only a count of masked selections.
export class WebSGParentalControlPinPad extends WebSGGroup {
  @sgField showPinDisplay = true;
  @sgField keyColor = -1;
  @sgField focusedKeyColor = -1;
  @sgField pinDisplayTextColor = -1;
  readonly pinSuccess = '';
  readonly layout = new WebSGLayoutGroup();
  private readonly pad = WebSGEntry.forParental();

  constructor() {
    super();
    this.layout.focusable = false;
    this.appendChild(this.layout);
    this.layout.div!.append(this.pad.div!);
    this.pad.render();
    this.syncSize();
  }

  override get _subType() {
    return 'ParentalControlPinPad';
  }

  override mount() {
    super.mount();
    this.div!.append(this.layout.div!);
  }

  override localBoundingRect() {
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  protected override prepareRenderAfterFieldChange(key: string) {
    super.prepareRenderAfterFieldChange(key);
    if (this.pad && ['showPinDisplay', 'keyColor', 'focusedKeyColor', 'pinDisplayTextColor'].includes(key)) {
      this.pad.setParentalDisplay(this.showPinDisplay, this.keyColor, this.focusedKeyColor, this.pinDisplayTextColor);
      this.syncSize();
    }
  }

  private syncSize() {
    this.width = this.layout.width = this.pad.width;
    this.height = this.layout.height = this.pad.height;
  }

  override setFocus(on: boolean) {
    this.layout.setFocus(on);
    return this.pad.setFocus(on);
  }

  override isInFocusChain() {
    return this.pad.hasFocus();
  }

  handleKey(key: string) {
    return this.pad.handleKey(key);
  }
}
