import './WebSGEntry.css';
import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import { WebSGGroup } from './WebSGGroup';
import { entryRows, entrySize, type EntryKind, type Page } from './entryLayout';

export const entryScale = () => getWebDesignHeightFromGlobalAa() / 720;
export const entryColor = (rgba: number) => '#' + (rgba >>> 0).toString(16).padStart(8, '0');

export function displayBuffer(
  display: HTMLElement, before: HTMLElement, after: HTMLElement,
  value: string, hint: string, cursor: number, active: boolean, secure: boolean
) {
  const text = secure ? '•'.repeat(value.length) : value;
  display.setAttribute('aria-placeholder', hint);
  display.toggleAttribute('data-empty', !text);
  before.toggleAttribute('data-caret', active);
  const index = Math.max(0, Math.min(text.length, cursor));
  before.textContent = text.slice(0, index);
  after.textContent = text.slice(index);
}

interface EditFields {
  text: string;
  hinttext: string;
  hinttextcolor: number;
  textcolor: number;
  backgrounduri: string;
  width: number;
  height: number;
  securemode: boolean;
  active: boolean;
  maxtextlength: number;
  cursorposition: number;
  clearondownkey: boolean;
}

// A native SG TextEditBox displays a buffer. Focus by itself neither opens
// an editor nor invites the browser to autofill the field.
export class WebSGEntryEditBox extends WebSGGroup {
  private fields?: EditFields;
  private readonly display = document.createElement('div');
  private readonly before = document.createElement('span');
  private readonly after = document.createElement('span');
  private compact = false;
  private defaultWidth = 370 * entryScale();

  // The compact edit box has a centered vertical anchor in SG coordinates.
  // Its parent still paints the strip flush with the top of the keyboard.
  attach(compact: boolean, host: HTMLDivElement) {
    this.compact = compact;
    const fhd = entryScale() === 1.5;
    if (compact) {
      host.style.transform = 'translate(' + this.toCssPx(10 * entryScale()) + 'px, 0)';
    } else {
      this.defaultWidth = fhd ? 1372 : 912;
      this.translation = [fhd ? 22 : 15, 0];
    }
    this.refresh();
    host.append(this.div!);
  }

  bind(fields: EditFields) {
    this.focusable = false;
    Object.assign(fields, {
      text: '',
      hinttext: '',
      securemode: false,
      active: false,
      clearondownkey: true,
      maxtextlength: 15,
      cursorposition: 0,
      hinttextcolor: -1,
      textcolor: -1,
      backgrounduri: '',
      width: -1,
      height: -1,
    });
    this.fields = fields;
    this.display.className = 'hs-entry-edit';
    this.display.setAttribute('role', 'textbox');
    this.display.setAttribute('aria-readonly', 'true');
    this.display.style.setProperty('--unit', this.toCssPx(entryScale()) + 'px');
    this.display.append(this.before, this.after);
    this.div!.append(this.display);
    this.refresh();
  }

  override localBoundingRect() {
    const y = this.fields?.backgrounduri ? -12 * entryScale() : this.compact ? -this.height / 2 : 0;
    return { x: 0, y, width: this.width, height: this.height };
  }

  handleKey(key: string) {
    if (key !== 'down' || !this.fields?.clearondownkey) return false;
    this.fields.cursorposition = 0;
    this.fields.text = '';
    return true;
  }

  refresh(field?: string) {
    const f = this.fields;
    if (!f) return;
    if (!field || field === 'width' || field === 'height' || field === 'backgrounduri') {
      this.width = f.width > 0 ? f.width : this.defaultWidth;
      const custom = !!f.backgrounduri;
      this.height = f.height > 0 ? f.height : custom ? (entryScale() === 1.5 ? 38 : 26) : 48 * entryScale();
      this.display.toggleAttribute('data-custom', custom);
    }
    if (field === 'textcolor') this.display.style.color = entryColor(f.textcolor);
    if (field === 'hinttextcolor')
      this.display.style.setProperty('--hint', f.hinttextcolor === -1 ? '' : entryColor(f.hinttextcolor));
    if (field && !['text', 'hinttext', 'securemode', 'cursorposition', 'active', 'width'].includes(field)) return;
    displayBuffer(this.display, this.before, this.after, f.text, f.hinttext, f.cursorposition, f.active, f.securemode);
    if (f.active) {
      const start = this.before.offsetWidth;
      const width = this.display.clientWidth - 48 * this.toCssPx(entryScale());
      this.display.scrollLeft = Math.max(0, Math.min(this.display.scrollLeft, start), start - width);
    }
  }
}

interface EntryFields {
  text: string;
  texteditbox: EditFields;
  pin: string;
  itemfocused: number;
  pinlength: number;
  securemode: boolean;
  focusvisible: boolean;
  keycolor: number;
  focusedkeycolor: number;
  showpindisplay: boolean;
  showtexteditbox: boolean;
}

const entryLegends: Record<string, string> = {
  letters: 'ABC123',
  symbols: '!?#$%&',
  accents: 'åéåøØ¡',
};

// Stock keyboards have discrete navigation rules. In particular, changing
// rows keeps the column across the full keyboard's split cursor key.
export class WebSGEntry extends WebSGGroup {
  private fields?: EntryFields;
  private readonly grid = document.createElement('div');
  private readonly indicator = document.createElement('div');
  private readonly display = document.createElement('div');
  private rows: ReturnType<typeof entryRows> = [];
  private buttons: HTMLButtonElement[][] = [];
  private focused?: HTMLButtonElement;
  private row = 0;
  private col = 0;
  private compactColumn = 0;
  private page: Page = 'letters';
  private shift = false;
  private caps = false;
  private parental = false;

  constructor(private readonly kind: EntryKind) {
    super();
  }

  // Native JS dialogs have no channel field proxy. Keep the same edit
  // buffer, cursor ordering and focus renderer for both hosts.
  static forDialog(kind: 'keyboard' | 'pinpad', changed: (value: string) => void) {
    const entry = new WebSGEntry(kind);
    entry.mount();
    let ready = false;
    const fields = new Proxy({} as EntryFields, {
      set(target, key: string, value) {
        if (Reflect.get(target, key) === value) return true;
        Reflect.set(target, key, value);
        entry.refresh(key);
        if (ready && (key === 'text' || key === 'pin')) changed(value);
        return true;
      },
    });
    if (kind === 'pinpad') entry.bind(fields);
    else {
      const edit = new WebSGEntryEditBox();
      edit.mount();
      fields.texteditbox = new Proxy({} as EditFields, {
        set(target, key: string, value) {
          if (Reflect.get(target, key) === value) return true;
          Reflect.set(target, key, value);
          edit.refresh(key);
          if (key === 'text') fields.text = value;
          return true;
        },
      });
      edit.bind(fields.texteditbox);
      entry.bind(fields, edit);
    }
    ready = true;
    return entry;
  }

  static forParental() {
    const pad = WebSGEntry.forDialog('pinpad', () => {});
    pad.parental = true;
    return pad;
  }

  setParentalDisplay(show: boolean, keyColor: number, focusedColor: number, textColor: number) {
    const fields = this.fields!;
    fields.showpindisplay = show;
    fields.keycolor = keyColor;
    fields.focusedkeycolor = focusedColor;
    this.display.style.setProperty('--pin-color', entryColor(textColor));
  }

  setDialogValue(value: string) {
    const f = this.fields!;
    if (this.kind === 'pinpad') {
      if (f.pin !== value) f.pin = value;
    } else if (f.text !== value) f.text = value;
  }

  toggleHighlight() {
    if (this.kind === 'pinpad') this.fields!.focusvisible = !this.fields!.focusvisible;
  }

  bind(fields: EntryFields, edit?: WebSGEntryEditBox) {
    const unit = entryScale();
    this.width = entrySize(this.kind, unit === 1.5)[0];
    this.grid.className = 'hs-entry-keys hs-' + this.kind;
    this.grid.style.transform = 'scale(' + this.toCssPx(unit) + ')';
    this.indicator.className = 'hs-entry-focus';
    this.indicator.hidden = true;
    if (edit) {
      const compact = this.kind === 'minikeyboard';
      Object.assign(fields, { text: '', showtexteditbox: true });
      fields.texteditbox.maxtextlength = compact ? 25 : 75;
      edit.attach(compact, this.display);
    } else {
      Object.assign(fields, {
        pin: '',
        pinlength: 4,
        securemode: true,
        showpindisplay: true,
        itemfocused: 1,
        focusvisible: true,
      });
      this.display.className = 'hs-entry-pin';
      this.display.style.setProperty('--unit', this.toCssPx(unit) + 'px');
      this.display.setAttribute('role', 'textbox');
      this.display.setAttribute('aria-label', 'PIN');
      this.display.setAttribute('aria-readonly', 'true');
    }
    this.fields = fields;
    this.div!.append(this.display, this.grid);
    this.refresh();
    this.drawKeys();
  }

  override localBoundingRect() {
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  override setFocus(on: boolean) {
    const result = super.setFocus(on);
    const f = this.fields!;
    if (f.texteditbox) f.texteditbox.active = on;
    if (on && this.kind === 'pinpad') f.itemfocused = this.row * 3 + this.col;
    this.drawFocus(on);
    return result;
  }

  handleKey(key: string) {
    if (key === 'OK') {
      // MiniKeyboard briefly compresses the focus tile when a key is pressed.
      if (this.kind === 'minikeyboard') this.indicator.animate({ scale: ['1', '0.94', '1'] }, 130);
      this.select(this.rows[this.row][this.col].name);
    } else if (key === 'options' && this.kind === 'keyboard') this.select('caps');
    else {
      const pin = this.kind === 'pinpad';
      if (key === 'left' || key === 'right') {
        if (!this.horizontal(key === 'left' ? -1 : 1)) return false;
      } else if (key === 'up' || key === 'down') {
        if (!this.vertical(this.row + (key === 'up' ? -1 : 1))) return false;
      } else if (pin && (key === 'rewind' || key === 'fastforward')) {
        if (!this.vertical(key === 'rewind' ? 0 : 3)) return false;
      } else return false;
      if (pin) this.fields!.itemfocused = this.row * 3 + this.col;
      else this.drawFocus(true);
    }
    return true;
  }

  private horizontal(delta: number) {
    const count = this.rows[this.row].length;
    const next = this.col + delta;
    if (this.kind !== 'keyboard' && (next < 0 || next >= count)) return false;
    this.col = (next + count) % count;
    if (this.kind === 'minikeyboard' && this.row === 6) this.compactColumn = [0, 2, 5][this.col];
    return true;
  }

  private vertical(next: number) {
    if (next === this.row || !this.rows[next]) return false;
    if (this.kind === 'minikeyboard') {
      // Each bottom action spans two columns. Down then Up returns to
      // the exact original digit, including the odd-numbered columns.
      if (next === 6) {
        this.compactColumn = this.col;
        this.col = Math.floor(this.col / 2);
      } else if (this.row === 6) this.col = this.compactColumn;
    } else if (this.kind === 'keyboard' && this.col > 0) {
      this.col += this.rows[next].length - this.rows[this.row].length;
    }
    this.row = next;
    return true;
  }

  private select(key: string) {
    const f = this.fields!;
    if (this.kind === 'pinpad') {
      if (key === 'clear') f.pin = '';
      else if (key === 'backspace') f.pin = f.pin.slice(0, -1);
      else if (f.pin.length < f.pinlength) f.pin += this.parental ? '•' : key;
      return;
    }
    if (key === 'shift') this.shift = !this.shift;
    else if (key === 'caps') this.caps = !this.caps;
    else if (key === 'letters' || key === 'symbols' || key === 'accents') this.page = key;
    else {
      this.edit(key);
      if (!this.shift) return;
      this.shift = false;
    }
    this.drawKeys();
  }

  private edit(key: string) {
    const f = this.fields!;
    const box = f.texteditbox;
    const value = f.text;
    const pos = Math.max(0, Math.min(value.length, box.cursorposition));
    if (key === 'cursor-left' || key === 'cursor-right') {
      box.cursorposition = Math.max(0, Math.min(value.length, pos + (key === 'cursor-left' ? -1 : 1)));
      return;
    }
    if (key === 'clear') {
      box.cursorposition = 0;
      box.text = '';
    } else if (key === 'backspace') {
      if (pos === 0) return;
      box.cursorposition = pos - 1;
      box.text = value.slice(0, pos - 1) + value.slice(pos);
    } else if (key !== ' ' && value.length < box.maxtextlength) {
      // MiniKeyboard publishes cursor movement first. Full Keyboard
      // publishes both text fields before moving the cursor on insertion.
      if (this.kind === 'minikeyboard') box.cursorposition = pos + 1;
      box.text = value.slice(0, pos) + (key === 'space' ? ' ' : key) + value.slice(pos);
      if (this.kind === 'keyboard') box.cursorposition = pos + 1;
    }
  }

  private drawKeys() {
    this.rows = entryRows(this.kind, this.page, this.caps !== this.shift);
    this.grid.replaceChildren(this.indicator);
    this.buttons = this.rows.map((row, y) =>
      row.map(({ name, left, width, focusLeft, focusWidth }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.tabIndex = -1;
        button.setAttribute('aria-label', name);
        button.style.left = left + 'px';
        button.style.top = (this.kind === 'pinpad' ? 1 + 55 * y : 56 * y) + 'px';
        button.style.width = width + 'px';
        // The full keyboard has a 56-unit pitch but its final row ends
        // one unit short of the next pitch, including inside a dialog.
        if (this.kind === 'keyboard' && y === this.rows.length - 1) button.style.height = '55px';
        const label = document.createElement('span');
        if (name.length === 1) {
          label.textContent = name;
          // The label stays centered in the focus tile as the row advances.
          if (this.kind !== 'pinpad') label.style.left = focusLeft + focusWidth / 2 - (left + width / 2) + 'px';
          if (this.kind !== 'pinpad' && /[0-9]/.test(name)) label.className = 'hs-key-digit';
        } else {
          label.className = 'hs-key-' + name;
          label.textContent = entryLegends[name] ?? '';
          if (entryLegends[name]) button.setAttribute('aria-pressed', String(name === this.page));
          if (name === 'caps') button.setAttribute('aria-pressed', String(this.caps));
        }
        button.append(label);
        button.onclick = () => this.select(name);
        this.grid.append(button);
        return button;
      })
    );
    this.drawFocus(this.hasFocus());
  }

  private drawFocus(on: boolean) {
    this.focused?.removeAttribute('data-focused');
    const show = on && this.fields!.focusvisible !== false;
    this.indicator.hidden = !show;
    if (!show) return;
    const { focusLeft, focusWidth } = this.rows[this.row][this.col];
    this.focused = this.buttons[this.row][this.col];
    this.focused.setAttribute('data-focused', '');
    this.indicator.style.width = focusWidth + 'px';
    const top = this.row * (this.kind === 'pinpad' ? 55 : 56);
    this.indicator.style.transform = 'translate(' + focusLeft + 'px,' + top + 'px)';
  }

  refresh(field?: string) {
    const f = this.fields;
    if (!f) return;
    if (!field || field === 'showtexteditbox' || field === 'showpindisplay') {
      this.display.hidden = !(f.showtexteditbox ?? f.showpindisplay);
      const offset = this.display.hidden ? 48 : 0;
      this.height = entrySize(this.kind, entryScale() === 1.5)[1] - offset * entryScale();
      // A full FHD keyboard starts the keys 94 display pixels below the
      // node, truncating the half pixel before the per-row transform.
      const top = (63 - offset) * entryScale();
      this.grid.style.top = this.toCssPx(this.kind === 'keyboard' ? Math.trunc(top) : top) + 'px';
    }
    if (field === 'text' && f.texteditbox && f.texteditbox.text !== f.text) {
      if (this.kind === 'minikeyboard') f.texteditbox.cursorposition = f.text.length;
      f.texteditbox.text = f.text;
    }
    if (field === 'keycolor') this.grid.style.setProperty('--key-color', entryColor(f.keycolor));
    if (field === 'focusedkeycolor')
      this.grid.style.setProperty('--focus-color', f.focusedkeycolor === -1 ? '' : entryColor(f.focusedkeycolor));
    if (field === 'itemfocused' || field === 'focusvisible') {
      if (field === 'itemfocused' && f.itemfocused >= 0 && f.itemfocused < 12) {
        this.row = Math.floor(f.itemfocused / 3);
        this.col = f.itemfocused % 3;
      }
      this.drawFocus(this.hasFocus());
    }
    if (this.kind === 'pinpad' && (!field || field === 'pin' || field === 'pinlength' || field === 'securemode')) {
      const slots = Array.from({ length: Math.min(f.pinlength, this.width) }, (_, i) => {
        const slot = document.createElement('span');
        slot.textContent = f.pin[i] ? (f.securemode ? '•' : f.pin[i]) : '';
        return slot;
      });
      this.display.replaceChildren(...slots);
    }
  }
}
