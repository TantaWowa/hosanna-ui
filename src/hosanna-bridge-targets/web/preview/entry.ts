import './controls.css';
import { WebSGGroup } from '../sg/WebSGGroup';
import {
  buildEmulatedKeyboardDom,
  EmulatedKeyboardViewHandle,
  resolveEmulatedKeyChar,
} from '../keyboard-emulation/EmulatedKeyboardView';
import { TvKeyboardFocusController } from '../keyboard-emulation/TvKeyboardFocusController';
import { ROKU_LAYOUT } from '../keyboard-emulation/layouts/roku';
import { EmulatedKeyDef, EmulatedKeyboardLayout, keys } from '../keyboard-emulation/keyboard-layout-types';

const pinLayout: EmulatedKeyboardLayout = {
  ...ROKU_LAYOUT,
  pages: [
    {
      id: 'digits',
      rows: [
        keys('1 2 3'),
        keys('4 5 6'),
        keys('7 8 9'),
        [...keys('0'), { action: 'backspace', label: '⌫', styleClass: 'hsk-key-fn' }],
      ],
    },
  ],
};

interface EntryFields {
  text: string;
  pin: string;
  pinlength: number;
  securemode: boolean;
  showtexteditbox: boolean;
}

// The script owns the value. Both remote and pointer input write through the
// same node fields so the component that registered a field observer runs.
export class WebSGEntry extends WebSGGroup {
  private fields!: EntryFields;
  private readonly display = document.createElement('div');
  private grid!: EmulatedKeyboardViewHandle;
  private cursor!: TvKeyboardFocusController;

  constructor(private readonly kind: string) {
    super();
  }

  bind(fields: EntryFields) {
    const digits = this.kind === 'pinpad';
    const compact = this.kind === 'minikeyboard';
    this.fields = fields;
    Object.assign(fields, digits ? { pin: '', pinlength: 4, securemode: true } : { text: '', showtexteditbox: true });
    this.width = digits ? 342 : compact ? 384 : 500;
    this.height = digits ? 360 : compact ? 374 : 500;
    const face = document.createElement('div');
    face.className = 'hs-entry hsk-host-roku';
    this.display.setAttribute('role', 'textbox');
    this.display.setAttribute('aria-label', digits ? 'PIN' : 'Text');
    if (digits) this.display.className = 'hs-digits';
    const host = document.createElement('div');
    host.className = 'hs-entry-keys';
    host.style.fontSize = compact ? '13px' : '17px';
    face.append(this.display, host);
    this.div!.append(face);
    this.grid = buildEmulatedKeyboardDom(host, {
      layout: digits ? pinLayout : ROKU_LAYOUT,
      onKey: key => this.select(key),
    });
    this.cursor = new TvKeyboardFocusController(() => this.grid.activePageKeys(), [], {
      onSelectKey: key => this.select(key),
      onSelectButton() {},
      onExitTop: () => this.cursor.refresh(),
    });
    this.refresh();
  }

  override setFocus(on: boolean) {
    const result = super.setFocus(on);
    if (on) this.cursor.refresh();
    else this.cursor.clearFocus();
    return result;
  }

  handleKey(key: string) {
    if (key === 'OK') this.cursor.select();
    else if (key === 'left' || key === 'right' || key === 'up' || key === 'down') this.cursor.move(key);
    else if (key === 'options' && this.kind !== 'pinpad') this.grid.setShiftState(!this.grid.shifted);
    else return false;
    return true;
  }

  private select(key: EmulatedKeyDef) {
    if (key.action === 'page' && key.targetPageId) {
      this.cursor.clearFocus();
      this.grid.setActivePage(key.targetPageId);
      this.cursor.refresh();
    } else if (key.action === 'shift') {
      this.grid.setShiftState(!this.grid.shifted);
    } else {
      const field = this.kind === 'pinpad' ? 'pin' : 'text';
      const value = this.fields[field];
      if (key.action === 'backspace') this.fields[field] = value.slice(0, -1);
      else if (field !== 'pin' || value.length < this.fields.pinlength) {
        this.fields[field] = value + resolveEmulatedKeyChar(key, this.grid.shifted);
      }
    }
  }

  refresh(field?: string) {
    if (!this.fields || (field && !['pin', 'pinlength', 'securemode', 'text', 'showtexteditbox'].includes(field)))
      return;
    const { pin, securemode, text, showtexteditbox } = this.fields;
    if (this.kind === 'pinpad') {
      const slots = Array.from({ length: this.fields.pinlength }, (_, i) => {
        const slot = document.createElement('span');
        slot.textContent = pin[i] ? (securemode ? '•' : pin[i]) : '';
        return slot;
      });
      this.display.replaceChildren(...slots);
    } else {
      this.display.hidden = !showtexteditbox;
      this.display.textContent = text;
      this.display.scrollLeft = this.display.scrollWidth;
    }
  }
}
