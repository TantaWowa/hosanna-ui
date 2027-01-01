import { WebSGGroup } from '../sg/WebSGGroup';

interface Content {
  getchildcount(): number;
  getchild(index: number): { title: string };
}

interface ChoiceFields {
  itemsize: number[];
  focusrow: number;
  text: string;
  minwidth: number;
  showfocusfootprint: boolean;
  buttons: string[];
  content?: Content;
  checkedstate: boolean[];
  checkeditem: number;
  itemfocused: number;
  itemselected: number;
  buttonfocused: number;
  buttonselected: number;
  selected: boolean;
}

// XML controls share a single remote focus target. The cursor within the
// control is independent of checked state and the last OK selection.
export class WebSGChoice extends WebSGGroup {
  private fields?: ChoiceFields;
  private panelWidth?: number;
  private explicitFocusRow = false;

  setPanelWidth(width?: number) {
    this.panelWidth = width;
    this.refresh();
  }

  constructor(private readonly kind: string) {
    super();
  }

  bind(fields: ChoiceFields) {
    Object.assign(fields, {
      text: '',
      minwidth: 0,
      itemsize: [],
      focusrow: -1,
      showfocusfootprint: false,
      buttons: [],
      checkedstate: [],
      checkeditem: -1,
      itemfocused: 0,
      itemselected: -1,
      buttonfocused: 0,
      buttonselected: -1,
      selected: false,
    });
    this.fields = fields;
    this.refresh();
  }

  private labels(fields: ChoiceFields) {
    if (this.kind === 'button') return [fields.text];
    if (this.kind === 'buttongroup') return fields.buttons;
    const content = fields.content;
    if (!content) return [];
    return Array.from({ length: content.getchildcount() }, (_, i) => content.getchild(i).title);
  }

  override setFocus(on: boolean) {
    const result = super.setFocus(on);
    this.refresh();
    return result;
  }

  handleKey(key: string) {
    const fields = this.fields!;
    const count = this.labels(fields).length;
    if (!count) return false;
    const group = this.kind === 'buttongroup';
    const cursor = group ? 'buttonfocused' : 'itemfocused';
    const index = fields[cursor];
    if (key === 'up' || key === 'down') {
      const next = index + (key === 'down' ? 1 : -1);
      if (next < 0 || next >= count) return false;
      fields[cursor] = next;
    } else if (key === 'OK') {
      if (this.kind === 'button') fields.selected = true;
      else if (group) fields.buttonselected = index;
      else {
        if (this.kind === 'checklist') {
          const checked = fields.checkedstate.slice();
          checked[index] = !checked[index];
          fields.checkedstate = checked;
        }
        if (this.kind === 'radiobuttonlist') fields.checkeditem = index;
        fields.itemselected = index;
      }
    } else return false;
    return true;
  }

  refresh(field?: string) {
    if (
      field &&
      ![
        'text',
        'minwidth',
        'itemsize',
        'focusrow',
        'buttons',
        'content',
        'itemfocused',
        'buttonfocused',
        'checkeditem',
        'checkedstate',
      ].includes(field)
    )
      return;
    const fields = this.fields;
    if (!fields || !this.div) return;
    if (field === 'focusrow') this.explicitFocusRow = true;
    const labels = this.labels(fields);
    const button = this.kind === 'button' || this.kind === 'buttongroup';
    const cursor = button ? fields.buttonfocused : fields.itemfocused;
    const spacing = button ? 10 : 0;
    // A ListPanel supplies its current width and fixed focus slot only
    // when the app has left the list geometry at its defaults.
    const implicit = this.panelWidth !== undefined && !fields.itemsize.length;
    const focusRow = implicit && !this.explicitFocusRow ? 0 : fields.focusrow;
    const fixed = this.kind === 'labellist' && focusRow >= 0;
    const [width = this.panelWidth ?? 520, height = implicit ? 48 : 60] = fields.itemsize;
    this.div.classList.toggle('hs-panel-list', implicit);
    this.width = Math.max(fields.minwidth, button ? 240 : width);
    this.height = Math.max(0, labels.length * (height + spacing) - spacing);
    const rows = labels.map((label, index) => {
      const row = document.createElement('div');
      const active = this.isFocused && cursor === index;
      row.dataset.focused = String(active);
      row.style.cssText = 'box-sizing:border-box;display:flex;align-items:center;padding:0 24px';
      row.style.font = implicit ? '24px sans-serif' : '26px sans-serif';
      if (implicit && active) row.style.fontWeight = 'bold';
      row.style.height = height + 'px';
      row.style.marginTop = index ? spacing + 'px' : '0';
      row.style.justifyContent = button ? 'center' : 'start';
      if (!implicit)
        row.style.backgroundColor = active
          ? '#f6f6f6'
          : fixed
            ? cursor === index
              ? '#ffffff25'
              : 'transparent'
            : '#15111ccc';
      row.style.color = active ? '#20182a' : 'white';
      if (this.kind === 'checklist' || this.kind === 'radiobuttonlist') {
        const radio = this.kind === 'radiobuttonlist';
        const checked = radio ? fields.checkeditem === index : !!fields.checkedstate[index];
        const icon = document.createElement('span');
        icon.style.cssText = 'width:40px;font:28px sans-serif';
        icon.textContent = radio ? (checked ? '◉' : '○') : checked ? '☑' : '☐';
        row.setAttribute('role', radio ? 'radio' : 'checkbox');
        row.setAttribute('aria-checked', String(checked));
        row.append(icon);
      }
      row.append(label);
      return row;
    });
    if (fixed && rows.length) {
      const first = (cursor - focusRow + rows.length) % rows.length;
      if (implicit && first) {
        rows[0].className = 'hs-panel-wrap';
        rows[0].style.marginTop = '24px';
      }
      rows.push(...rows.splice(0, first));
    }
    this.div.replaceChildren(...rows);
  }
}
