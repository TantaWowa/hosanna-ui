import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { entryScale } from './WebSGEntry';
import { WebSGGroup } from './WebSGGroup';
import { WebSGDynamicKeyGrid } from './WebSGDynamicKeyGrid';
import { WebSGVoiceEntry } from './WebSGVoiceEntry';
import { nativeSubtype } from './VirtualNodeUtils';
import { keyboardUris, KeyMode, type DynamicKind } from './dynamicKeyLayout';

export class WebSGDynamicEntry extends WebSGGroup {
  @sgField text = '';
  @sgField domain = 'generic';
  @sgField hint = '';
  @sgField hideTextBox = false;
  @sgField constrainKeysToButtons = false;
  @sgField optionsKeyToggleFocus = false;

  readonly keyGrid = new WebSGDynamicKeyGrid();
  readonly textEditBox = new WebSGVoiceEntry();
  onKeySelected?: (value: string) => unknown;
  private readonly mode = new KeyMode();
  private readonly top = entryScale() === 1.5 ? 100 : 68;

  constructor(private readonly kind: DynamicKind) {
    super();
    const pin = kind === 'dynamicpinpad';
    const full = kind === 'dynamickeyboard';
    this.domain = full ? 'alphanumeric' : pin ? 'numeric' : 'generic';
    const grid = this.keyGrid;
    const box = this.textEditBox;
    this.appendChild(grid);
    this.appendChild(box);
    box.voiceEntryType = this.domain;
    box.maxTextLength = pin ? 4 : 75;
    box.secureMode = box.secureLastCharacter = box.showUnderscores = box.centerUnderscores = pin;
    box.textChanged = value => {
      if (this.text !== value) this.text = value;
    };
    grid.horizWrap = full;
    grid.mode = full ? 'ABC123Lower' : '';
    grid.keyDefinitionUri = keyboardUris[kind];
    grid.focused = on => {
      box.active = on;
    };
    grid.selected = value => this.select(value);
    grid.resized = () => this.arrange();
    this.arrange();
  }

  override get _subType() {
    return nativeSubtype(this.kind);
  }

  static forDialog(kind: 'keyboard' | 'pinpad', changed: (value: string) => void) {
    const entry = new WebSGDynamicEntry(kind === 'keyboard' ? 'dynamickeyboard' : 'dynamicpinpad');
    entry.render();
    entry.observeField('text', () => changed(entry.text));
    return entry;
  }

  get hintText() {
    return this.textEditBox.hintText;
  }
  set hintText(value: string) {
    this.textEditBox.hintText = value;
  }
  get maxTextLength() {
    return this.textEditBox.maxTextLength;
  }
  set maxTextLength(value: number | undefined) {
    this.textEditBox.maxTextLength = value;
  }
  get voiceEntryType() {
    return this.textEditBox.voiceEntryType;
  }
  set voiceEntryType(value: string) {
    this.textEditBox.voiceEntryType = value;
  }
  get voiceEnabled() {
    return this.textEditBox.voiceEnabled;
  }
  set voiceEnabled(value: boolean) {
    this.textEditBox.voiceEnabled = value;
  }

  setDialogValue(value: string) {
    if (this.text !== value) this.text = value;
  }

  toggleHighlight() {
    this.keyGrid.focusVisible = !this.keyGrid.focusVisible;
  }

  protected override prepareRenderAfterFieldChange(key: string) {
    super.prepareRenderAfterFieldChange(key);
    const box = this.textEditBox;
    if (!box) return;
    if (key === 'hideTextBox') this.arrange();
    if (key === 'domain') box.voiceEntryType = this.domain;
    if (key === 'text' && box.text !== this.text) {
      box.text = this.text;
      box.cursorPosition = this.text.length;
    }
  }

  private arrange() {
    const grid = this.keyGrid;
    const box = this.textEditBox;
    const top = this.hideTextBox ? 0 : this.top;
    grid.translation = [0, top];
    box.width = grid.width;
    box.visible = !this.hideTextBox;
    this.width = Math.max(grid.width, this.hideTextBox ? 0 : box.localBoundingRect().width);
    this.height = grid.height ? grid.height + top : this.hideTextBox ? 0 : box.localBoundingRect().height;
  }

  override mount() {
    super.mount();
    this.div!.classList.add('hs-dynamic-entry');
    this.div!.append(this.keyGrid.div!, this.textEditBox.div!);
  }

  override localBoundingRect() {
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  override setFocus(on: boolean) {
    return this.keyGrid.setFocus(on);
  }

  override isInFocusChain() {
    return this.keyGrid.hasFocus();
  }

  handleKey(key: string) {
    if (key === 'options' && this.kind === 'dynamicpinpad' && this.optionsKeyToggleFocus) {
      this.toggleHighlight();
      return true;
    }
    return this.keyGrid.handleKey(key);
  }

  private select(value: string) {
    if (this.kind === 'dynamiccustomkeyboard' && this.onKeySelected?.(value)) return;
    const grid = this.keyGrid;
    const change = this.kind === 'dynamickeyboard' ? this.mode.select(grid.mode, value) : undefined;
    if (change?.next) {
      grid.mode = change.next;
      return;
    }
    this.edit(value);
    if (change?.restore) grid.mode = grid.mode.replace(/(Lower|Upper|Shift)$/, change.restore);
  }

  private edit(value: string) {
    const box = this.textEditBox;
    const text = box.text;
    const cursor = Math.max(0, Math.min(text.length, box.cursorPosition));
    if (value === 'left' || value === 'right') {
      const next = Math.max(0, Math.min(text.length, cursor + (value === 'left' ? -1 : 1)));
      if (cursor !== next) box.cursorPosition = next;
    } else if (value === 'clear') {
      if (cursor) box.cursorPosition = 0;
      if (text) box.text = '';
    } else if (value === 'backspace') {
      if (!cursor) return;
      // The Ultra publishes cursor first on deletion, text first on insertion.
      box.cursorPosition = cursor - 1;
      box.text = text.slice(0, cursor - 1) + text.slice(cursor);
    } else {
      const room = (box.maxTextLength ?? 75) - text.length;
      if (room <= 0) return;
      const insert = (value === 'space' ? ' ' : value).slice(0, room);
      box.text = text.slice(0, cursor) + insert + text.slice(cursor);
      box.cursorPosition = cursor + insert.length;
    }
  }
}
