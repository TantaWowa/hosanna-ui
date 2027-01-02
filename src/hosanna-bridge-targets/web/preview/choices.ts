import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import type { WebSGCollection, CollectionRow } from '../sg/WebSGCollection';
import { WebSGLabelList } from '../sg/WebSGLabelList';
import type { WebSGFont } from '../sg/WebSGFont';
import { WebSGGroup } from '../sg/WebSGGroup';

const scale = () => getWebDesignHeightFromGlobalAa() / 720;
const emptyRect = () => ({ x: 2147483647, y: 2147483647, width: 0, height: 0 });

interface ButtonFields {
  text: string;
  translation: number[];
  height: number;
  minwidth: number;
  maxwidth: number;
  showfocusfootprint: boolean;
  buttonselected?: number;
  setfocus(on: boolean): boolean;
}

interface GroupFields {
  buttons: string[];
  buttonfocused: number;
  buttonselected: number;
  focusbutton: number;
  buttonheight: number;
  itemspacings: number[];
  minwidth: number;
  maxwidth: number;
  getchild(index: number): ButtonFields | undefined;
  createchild(type: string): ButtonFields;
  removechildrenindex(count: number, index: number): boolean;
  isinfocuschain(): boolean;
}

// The HD Button reserves 24 on either side and 36 for its bullet and gap.
// Size from the focused face so focus movement never changes group layout.
let measure: CanvasRenderingContext2D | undefined;
function buttonWidth(text: string, min: number, max: number) {
  const unit = scale();
  measure ??= document.createElement('canvas').getContext('2d')!;
  measure.font = 'bold ' + 22.25 * unit + 'px Tahoma, system-ui';
  return Math.max(min, Math.min(max, Math.round(measure.measureText(text).width + 84 * unit)));
}

export class WebSGButton extends WebSGGroup {
  private fields?: ButtonFields;

  bind(fields: ButtonFields) {
    const unit = scale();
    Object.assign(fields, {
      text: '',
      minwidth: 250 * unit,
      maxwidth: 32767,
      showfocusfootprint: false,
      buttonselected: undefined,
    });
    this.height = 64 * unit;
    this.fields = fields;
    this.div!.classList.add('hs-choice-button');
    this.div!.dataset.focused = 'false';
    this.div!.style.setProperty('--unit', this.toCssPx(unit) + 'px');
    this.refresh();
  }

  override setFocus(on: boolean) {
    const result = super.setFocus(on);
    this.div!.dataset.focused = String(on);
    return result;
  }

  override localBoundingRect() {
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  handleKey(key: string) {
    if (key !== 'OK' || this.parent instanceof WebSGButtonGroup) return false;
    // The Button event carries invalid, even for consecutive presses.
    this.fields!.buttonselected = undefined;
    return true;
  }

  refresh(field?: string) {
    const f = this.fields;
    if (!f) return;
    if (!field || field === 'showfocusfootprint')
      this.div!.classList.toggle('hs-button-footprint', f.showfocusfootprint);
    if (!field || field === 'text') this.div!.textContent = f.text;
    if (!field || field === 'text' || field === 'minwidth' || field === 'maxwidth')
      this.width = buttonWidth(f.text, f.minwidth, f.maxwidth);
  }
}

export class WebSGButtonGroup extends WebSGGroup {
  private fields?: GroupFields;

  bind(fields: GroupFields) {
    Object.assign(fields, {
      buttons: [],
      buttonfocused: 0,
      buttonselected: 0,
      focusbutton: 0,
      minwidth: 0,
      maxwidth: 32767,
      buttonheight: 0,
      itemspacings: [-14 * scale()],
    });
    this.fields = fields;
  }

  override localBoundingRect() {
    if (!this.children.length) return emptyRect();
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  handleKey(key: string) {
    const f = this.fields!;
    const index = f.buttonfocused;
    const child = f.getchild(index);
    if (key === 'OK' && child) {
      f.buttonselected = index;
      child.buttonselected = undefined;
      return true;
    }
    if (key !== 'up' && key !== 'down') return false;
    const next = index + (key === 'down' ? 1 : -1);
    if (!f.getchild(next)) return false;
    f.buttonfocused = next;
    return true;
  }

  refresh(field: string, changed: boolean) {
    const f = this.fields;
    if (!f) return;
    if (field === 'focusbutton') {
      if (f.getchild(f.focusbutton)) f.buttonfocused = f.focusbutton;
      return;
    }
    if (field === 'buttonfocused') {
      const child = f.getchild(f.buttonfocused);
      if (child && f.isinfocuschain() && !this.children[f.buttonfocused].hasFocus()) child.setfocus(true);
      return;
    }
    if (!changed || !['buttons', 'minwidth', 'maxwidth', 'buttonheight', 'itemspacings'].includes(field)) return;
    const buttons = f.buttons;
    if (field === 'buttons') {
      const previous = f.getchild(f.buttonfocused);
      if (previous && f.isinfocuschain()) previous.showfocusfootprint = true;
      f.removechildrenindex(-1, 0);
      for (const text of buttons) f.createchild('Button').text = text;
    }
    const height = f.buttonheight || 64 * scale();
    const gaps = f.itemspacings;
    let width = 0;
    for (const text of buttons) width = Math.max(width, buttonWidth(text, f.minwidth, f.maxwidth));
    let y = 0;
    for (let i = 0; i < buttons.length; i++) {
      const button = f.getchild(i);
      if (!button) continue;
      if (i) y += gaps[Math.min(i - 1, gaps.length - 1)] ?? 0;
      button.maxwidth = f.maxwidth;
      // The group reports its bounds immediately. Child minWidth changes
      // after init, when the newly created buttons are first laid out.
      if (field === 'buttons') {
        const child = this.children[i];
        if (child instanceof WebSGButton) child.width = width;
        queueMicrotask(() => {
          if (f.getchild(i) === button) button.minwidth = this.width;
        });
      } else button.minwidth = width;
      button.height = height;
      button.translation = [0, y];
      y += height;
    }
    this.width = width;
    this.height = y;
  }
}

interface ListFields {
  checkedstate: boolean[];
  checkeditem: number;
  checkonselect: boolean;
  content?: { getchildcount(): number };
}

// Choice lists inherit LabelList's window, wrap divider, motion and key clock.
export class WebSGChoiceList extends WebSGLabelList {
  private readonly defaultFonts = new Map([
    [this.font, this.font.size],
    [this.focusedFont, this.focusedFont.size],
  ]);
  private values?: ListFields;
  private fields?: ListFields;
  private readonly radio: boolean;

  constructor(kind: string) {
    super();
    this.radio = kind === 'radiobuttonlist';
  }

  protected override get standaloneLabelList() {
    return false;
  }

  bind(values: ListFields, fields: ListFields) {
    this.values = values;
    this.fields = fields;
    values.checkonselect = true;
    if (this.radio) values.checkeditem = -1;
    else values.checkedstate = [];
    this.div!.style.setProperty('--unit', this.toCssPx(scale()) + 'px');
  }

  override localBoundingRect() {
    return this.values?.content?.getchildcount() ? super.localBoundingRect() : emptyRect();
  }

  override setRows(rows: CollectionRow[], options: Parameters<WebSGCollection['setRows']>[1] = {}) {
    super.setRows(rows, options);
    if (!this.hasFocus() && !options.edit) this.itemFocused = -1;
  }

  override handleKey(key: string, pressed = false) {
    if (key === 'OK' && !this.values?.content?.getchildcount()) return !!this.values?.checkonselect;
    return super.handleKey(key, pressed);
  }

  // During the checked callback, itemSelected still has its previous value.
  // With checkOnSelect off Roku selects the item and lets OK bubble.
  protected override selectItem(index: number) {
    const fields = this.fields!;
    const check = fields.checkonselect && (this.radio || index < this.values!.checkedstate.length);
    if (check) {
      if (this.radio) fields.checkeditem = index;
      else {
        const checked = fields.checkedstate;
        checked[index] = !checked[index];
        fields.checkedstate = checked;
      }
    }
    super.selectItem(index);
    return check;
  }

  protected override decorateRow(row: HTMLElement, index: number, font: WebSGFont) {
    row.classList.toggle('hs-default-face', this.defaultFonts.get(font) === font.size);
    const values = this.values!;
    const checked = this.radio ? values.checkeditem === index : !!values.checkedstate[index];
    if (!row.hasAttribute('role')) {
      row.classList.add('hs-choice-item');
      row.setAttribute('role', this.radio ? 'radio' : 'checkbox');
      // First presentation fills missing entries one row at a time. An app
      // can provide the complete array synchronously during component init.
      if (!this.radio && values.checkedstate.length <= index) {
        const content = values.content;
        queueMicrotask(() => {
          if (!row.isConnected || content !== values.content || values.checkedstate.length > index) return;
          const states = this.fields!.checkedstate;
          while (states.length <= index) states.push(false);
          this.fields!.checkedstate = states;
        });
      }
    }
    if (row.getAttribute('aria-checked') !== String(checked)) row.setAttribute('aria-checked', String(checked));
  }
}
