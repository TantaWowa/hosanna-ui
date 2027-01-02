import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGTextEditBox } from './WebSGTextEditBox';
import { displayBuffer, entryScale, entryColor } from './WebSGEntry';

// Text editing on the remote is local to the SceneGraph field. The JS
// application host can still supply its explicit manual/speech input adapter.
export class WebSGVoiceEntry extends WebSGTextEditBox {
  @sgField isDictating = false;
  @sgField voiceEnabled = false;
  @sgField voiceEntryType = 'generic';
  @sgField voiceInputRegexFilter?: string;
  @sgField secureLastCharacter = false;
  @sgField showUnderscores = false;
  @sgField centerUnderscores = false;
  @sgField disableVoiceUnderscoreControl = false;
  @sgField fontSize = -1;
  @sgField fontUri = '';
  textChanged?: (value: string) => void;
  editorChanged?: () => void;
  private readonly buffer = document.createElement('div');
  private readonly before = document.createElement('span');
  private readonly after = document.createElement('span');
  private readonly slots = document.createElement('div');
  private readonly unit = entryScale();

  constructor(manual = false) {
    super();
    this.useBrowserEditor = manual;
    this.voiceEnabled = manual;
    if (manual) return;
    this.width = -1;
    this.height = -1;
    this.maxTextLength = 15;
    this.active = false;
    this.backgroundUri = '';
    this.voiceInputRegexFilter = '';
    this.buffer.className = 'hs-entry-edit hs-voice-buffer';
    this.buffer.setAttribute('role', 'textbox');
    this.buffer.setAttribute('aria-readonly', 'true');
    this.buffer.style.setProperty('--unit', this.toCssPx(this.unit) + 'px');
    this.slots.className = 'hs-entry-slots';
    this.buffer.append(this.before, this.after, this.slots);
  }

  override get _subType() {
    return 'VoiceTextEditBox';
  }

  protected override prepareRenderAfterFieldChange(key: string) {
    super.prepareRenderAfterFieldChange(key);
    if (key === 'text') this.textChanged?.(this.text);
    if (key === 'secureMode' || key === 'maxTextLength') this.editorChanged?.();
  }

  override localBoundingRect() {
    if (this.useBrowserEditor) return super.localBoundingRect();
    const custom = !!this.backgroundUri;
    return {
      x: 0,
      y: custom ? -12 * this.unit : 0,
      width: this.width < 0 ? 370 * this.unit : Math.max(this.width, 48 * this.unit),
      height: this.height > 0 ? this.height : custom ? (this.unit === 1.5 ? 38 : 26) : this.unit === 1.5 ? 79 : 54,
    };
  }

  override render() {
    super.render();
    if (this.useBrowserEditor) return;
    if (this.buffer.parentNode !== this.div) this.div!.append(this.buffer);
    const { width, height } = this.localBoundingRect();
    this._style.width = this.toCssPx(width) + 'px';
    this._style.height = this.toCssPx(height) + 'px';
    const { style } = this.buffer;
    const color = (value: typeof this.textColor) =>
      typeof value === 'number' ? entryColor(value) : typeof value === 'string' ? value.replace(/^0x/i, '#') : '';
    style.color = color(this.textColor);
    style.setProperty('--hint', color(this.hintTextColor));
    style.fontSize = this.fontSize > 0 ? this.toCssPx(this.fontSize) + 'px' : '';
    this.buffer.toggleAttribute('data-custom', !!this.backgroundUri);
    this.buffer.toggleAttribute('data-centered', this.centerUnderscores);
    this.slots.hidden = !this.showUnderscores;
    const count = this.showUnderscores
      ? Math.max(0, Math.min(this.maxTextLength ?? 0, Math.ceil(width / this.unit), 1280))
      : 0;
    if (count !== this.slots.childElementCount)
      this.slots.replaceChildren(...Array.from({ length: count }, () => document.createElement('span')));
    displayBuffer(
      this.buffer,
      this.before,
      this.after,
      this.text,
      this.hintText,
      this.cursorPosition,
      this.active && !this.showUnderscores,
      this.secureMode
    );
    if (this.active) {
      const offset = this.before.offsetWidth;
      this.buffer.scrollLeft = Math.max(0, offset - this.buffer.clientWidth + this.toCssPx(48 * this.unit));
    }
  }

  handleKey(key: string) {
    if (key !== 'down' || !this.clearOnDownKey) return false;
    this.cursorPosition = 0;
    this.text = '';
    return true;
  }
}
