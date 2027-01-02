// Delimiters and item layout adapt brs-engine's StdDlg* classes.
// See WebSGStandardModal.ts for the source revision and MIT notice.
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import type { ISGNNode } from '../../common/sg-api';
import { WebSGScrollableText } from './WebSGScrollableText';
import { WebSGPoster } from './WebSGPoster';
import { WebSGGroup } from './WebSGGroup';
import { WebSGStandardDialog } from './WebSGStandardDialog';
import { WebSGDynamicEntry } from './WebSGDynamicEntry';
import { nativeSubtype } from './VirtualNodeUtils';
import { metrics } from './fontMetrics';
import { wrapParagraph } from './textLayout';
import { paintLine } from './labelPaint';
import { parseMultiStyleFragments } from './WebSGMultiStyleLabel';
import { bounds } from './WebSGNodeBounds';

// Keep each node's public fields separate. In particular, a Button is not
// an ItemBase and the two custom widths have different roles on the device.
const item = { scrollable: false };
const text = { ...item, text: '' };
const defaults = {
  stddlgbackground: {},
  stddlgtitlearea: {
    primaryTitle: '',
    primaryIcon: '',
    secondaryIcon: '',
    primaryIconVertOffset: 0,
    secondaryIconVertOffset: 0,
  },
  stddlgcontentarea: {},
  stddlgsidecardarea: { horizAlign: 'right', width: 0, extendToDialogEdge: true, showDivider: false },
  stddlgbuttonarea: { numVisibleButtons: 0 },
  stddlgbutton: { text: '', disabled: false },
  stddlgtextitem: {
    ...text,
    namedTextStyle: 'normal',
    audioGuideText: '',
    scrollbarThumbColor: -1,
    scrollbarFocusedThumbColor: -1,
  },
  stddlgbullettextitem: { ...item, bulletText: [] as string[], bulletType: 'bullet' },
  stddlgmultistyletextitem: { ...text, drawingStyles: {}, numLines: 0, audioGuideText: '' },
  stddlgactioncarditem: { ...item, iconType: 'none', iconStatus: false, selected: false },
  stddlggraphicitem: { ...text, graphicUri: '', graphicAlign: 'left', graphicWidth: 0, graphicHeight: 0 },
  stddlgitemgroup: { ...item, selectedIndex: 0 },
  stddlgcustomitem: { ...item, fixedWidth: 0, width: 0, autoManagedFocus: true },
  stddlgdeterminateprogressitem: { ...text, percent: 0 },
  stddlgprogressitem: text,
  stddlgkeyboarditem: { ...text, keyLayoutType: 'unspecified', textEditBox: undefined },
};
export type DialogPartKind = keyof typeof defaults;
type DrawingStyle = { color?: string; fontSize?: number | { hd?: number; fhd?: number }; fontUri?: string };

export function installDialogFields(node: WebSGGroup, values: Record<string, unknown>) {
  sgField(node, 'focusedChild');
  for (const [name, value] of Object.entries(values)) {
    if (!(name in node)) sgField(node, name);
    Reflect.set(node, name, Array.isArray(value) ? [] : value && typeof value === 'object' ? {} : value);
  }
  return Object.keys(values);
}

function prefix(type: string, index: number) {
  if (type === 'numbered') return index + 1 + '.';
  if (type === 'lettered') return String.fromCodePoint(97 + (index % 26)) + '.';
  return '•';
}

export class WebSGDialogPart extends WebSGGroup {
  readonly dialogFields: string[];
  declare primaryTitle: string;
  declare text: string;
  declare bulletText: string[];
  declare bulletType: string;
  declare namedTextStyle: string;
  declare numLines: number;
  declare drawingStyles: Record<string, DrawingStyle>;
  declare disabled: boolean;
  declare selected: boolean;
  declare iconType: string;
  declare iconStatus: boolean;
  declare selectedIndex: number;
  declare graphicAlign: string;
  declare graphicUri: string;
  declare graphicWidth: number;
  declare graphicHeight: number;
  readonly graphic?: WebSGPoster;
  setGraphicUri?: (uri: string) => void;
  declare percent: number;
  declare horizAlign: string;
  declare showDivider: boolean;
  declare extendToDialogEdge: boolean;
  declare numVisibleButtons: number;
  declare fixedWidth: number;
  declare scrollable: boolean;
  declare keyLayoutType: string;
  entry?: WebSGDynamicEntry;
  declare textEditBox?: WebSGDynamicEntry['textEditBox'];
  onEntry?: (entry: WebSGDynamicEntry) => void;
  private scrolling?: WebSGScrollableText;
  private box = { width: 0, height: 0 };
  private readonly paint = document.createElement('span');

  constructor(readonly kind: DialogPartKind) {
    super();
    this.focusable = ['stddlgbutton', 'stddlgactioncarditem', 'stddlgkeyboarditem'].includes(kind);
    this.dialogFields = installDialogFields(this, defaults[kind]);
    if (kind === 'stddlggraphicitem' || kind === 'stddlgbackground') {
      this.graphic = new WebSGPoster();
      this.appendChild(this.graphic);
      if (kind === 'stddlgbackground') this.graphic.div!.classList.add('hs-std-panel');
      else
        this.graphic.observeField('loadStatus', () => {
          if (this.graphic?.loadStatus === 'ready' && (!this.graphicWidth || !this.graphicHeight)) this.render();
        });
    }
  }

  override get _subType() {
    return nativeSubtype(this.kind);
  }

  override mount() {
    super.mount();
    const div = this.div!;
    div.classList.add('hs-std-part');
    div.dataset.part = this.kind.slice(6);
    this.paint.className = 'hs-std-ink';
    div.prepend(this.paint);
    if (this.graphic) div.append(this.graphic.div!);
    if (this.kind === 'stddlgbutton') div.setAttribute('role', 'button');
    if (this.kind === 'stddlgitemgroup') div.setAttribute('role', 'radiogroup');
  }

  override localBoundingRect() {
    if (this.kind === 'stddlgcustomitem') return { x: 0, y: 0, width: 0, height: 0 };
    return { x: 0, y: 0, ...this.box };
  }

  override isInFocusChain() {
    return this.hasFocus() || this.children.some(child => child.hasFocus() || child.isInFocusChain());
  }

  get itemGroup(): WebSGDialogPart | undefined {
    const parent = this.getParent();
    return parent instanceof WebSGDialogPart && parent.kind === 'stddlgitemgroup' ? parent : undefined;
  }

  override setParent(parent: ISGNNode, index?: number) {
    super.setParent(parent, index);
    if (this.iconType === 'radiobutton') this.itemGroup?.syncSelection();
  }

  // Roku updates the old and new indicators, in that order, before
  // selectedIndex observers run. A repeated selection emits no icon events.
  private syncSelection() {
    const next = this.children[this.selectedIndex];
    for (const card of this.children) {
      if (card !== next && card instanceof WebSGDialogPart && card.iconType === 'radiobutton' && card.iconStatus)
        card.iconStatus = false;
    }
    if (next instanceof WebSGDialogPart && next.iconType === 'radiobutton' && !next.iconStatus) next.iconStatus = true;
  }

  protected override prepareRenderAfterFieldChange(field?: string) {
    super.prepareRenderAfterFieldChange(field);
    if (field === 'selectedIndex') this.syncSelection();
    if (field === 'iconType' && this.iconType === 'radiobutton') this.itemGroup?.syncSelection();
    if (this.graphic) {
      if (field === 'graphicWidth') this.graphic.width = this.graphicWidth;
      if (field === 'graphicHeight') this.graphic.height = this.graphicHeight;
      if (field === 'graphicUri') {
        if (this.setGraphicUri) this.setGraphicUri(this.graphicUri);
        else this.graphic.uri = this.graphicUri;
      }
    }
  }

  protected override renderAfterFieldChange(field?: string) {
    if (field === 'iconStatus') this.div?.setAttribute('aria-checked', String(this.iconStatus));
    else if (field !== 'focusedChild' && field !== 'selected' && field !== 'selectedIndex')
      super.renderAfterFieldChange();
  }

  override render() {
    super.render();
    let parent = this.getParent();
    while (parent instanceof WebSGDialogPart) parent = parent.getParent();
    if (parent instanceof WebSGStandardDialog && parent.div) parent.render();
  }

  place(x: number, y: number, width: number, height: number) {
    this.box = { width, height };
    if (this.kind === 'stddlgbackground' && this.graphic) {
      if (this.graphic.width !== width) this.graphic.width = width;
      if (this.graphic.height !== height) this.graphic.height = height;
    }
    if (this.translation[0] !== x || this.translation[1] !== y) this.translation = [x, y];
    const style = this.div!.style;
    style.width = this.toCssPx(width) + 'px';
    style.height = this.toCssPx(height) + 'px';
  }

  override setFocus(on: boolean) {
    this.div?.toggleAttribute('data-active', on);
    this.entry?.setFocus(on);
    this.scrolling?.setFocus(on);
    return super.setFocus(on);
  }

  attachEntry(entry: WebSGDynamicEntry) {
    if (this.entry === entry) return;
    if (this.entry) this.removeChild(this.entry);
    this.entry = entry;
    this.appendChild(entry);
    this.onEntry?.(entry);
    this.textEditBox = entry.textEditBox;
  }

  handleKey(key: string) {
    if (this.scrolling?.div?.isConnected) return this.scrolling.handleKey(key);
    return this.entry?.handleKey(key) ?? false;
  }

  scrollViewport(width: number, height: number, unit: number) {
    const label = (this.scrolling ??= new WebSGScrollableText());
    if (!label.div) label.mount();
    this.paint.replaceChildren(label.div!);
    label.width = width;
    label.height = height;
    label.wrap = true;
    label.lineSpacing = 8 * unit;
    if (label.font && typeof label.font !== 'string') label.font.size = 22 * unit;
    label.text = this.text;
    label.setFocus(this.hasFocus());
    label.render();
  }

  // Adapt StdDlgSideCardArea.layoutSideCard to the shared SG bounds.
  // Preserve translations and use intrinsic Poster dimensions if omitted.
  childExtent() {
    let width = 0;
    let height = 0;
    for (const child of this.children) {
      if (!(child instanceof WebSGGroup) || !child.visible) continue;
      const rect = bounds(child);
      width = Math.max(width, rect.x + (rect.width || (child instanceof WebSGPoster ? child.bitmapWidth : 0)));
      height = Math.max(height, rect.y + (rect.height || (child instanceof WebSGPoster ? child.bitmapHeight : 0)));
    }
    return { width, height };
  }

  // Drawing is separate from SG children. Updating a title, checkbox or
  // progress readout must not destroy an app's custom nodes or steal focus.
  measure(width: number, unit: number) {
    const div = this.div!;
    const surface = this.paint;
    const px = (value: number) => this.toCssPx(value) + 'px';
    const line = (value: string, size: number, bold = false) => {
      const font = metrics({ size: size * unit, bold }, true);
      const run = paintLine(value, font, 0, this.getDpiScale());
      run.style.font = font.css;
      run.style.fontSize = px(size * unit);
      run.style.lineHeight = px(font.height);
      return run;
    };
    let height = 0;
    function paragraph(value: string, size: number, bold: boolean, marker?: string) {
      const font = metrics({ size: size * unit, bold }, true);
      const indent = marker ? 28 * unit : 0;
      const rows = value.split('\n').flatMap(part => wrapParagraph(part, Math.max(1, width - indent), font));
      const pitch = (size + 10) * unit;
      rows.forEach((row, index) => {
        if (height) height += pitch - (size + 2) * unit;
        if (marker && !index) {
          const bullet = line(marker, size);
          bullet.style.position = 'absolute';
          bullet.style.top = px(height + font.offset);
          surface.append(bullet);
        }
        const run = line(row, size, bold);
        run.style.position = 'absolute';
        run.style.left = px(indent);
        run.style.top = px(height + font.offset);
        surface.append(run);
        height += (size + 2) * unit;
      });
    }
    surface.replaceChildren();
    switch (this.kind) {
      case 'stddlgtitlearea':
        surface.append(line(this.primaryTitle, 30));
        return (68 * unit) / 1.5;
      case 'stddlgbutton': {
        div.setAttribute('aria-disabled', String(this.disabled));
        const label = line(this.text, 22);
        label.style.setProperty('--normal', label.style.font);
        label.style.setProperty('--focused', metrics({ size: this.toCssPx(22 * unit), bold: true }).css);
        label.style.font = 'var(--button-face, var(--normal))';
        surface.append(label);
        return 24 * unit;
      }
      case 'stddlgtextitem':
        div.dataset.style = this.namedTextStyle;
        paragraph(this.text, this.namedTextStyle === 'secondary' ? 16 : 22, this.namedTextStyle === 'bold');
        return height;
      case 'stddlggraphicitem':
        return this.graphicHeight || this.graphic?.bitmapHeight || 0;
      case 'stddlgitemgroup':
        for (const card of this.children) {
          if (!(card instanceof WebSGDialogPart) || !card.visible) continue;
          if (height) height += 10 * unit;
          const size = card.measure(width, unit);
          card.place(0, height, width, size);
          height += size;
        }
        return height;
      case 'stddlgbullettextitem':
        this.bulletText.forEach((value, index) => paragraph(value, 22, false, prefix(this.bulletType, index)));
        return height;
      case 'stddlgmultistyletextitem': {
        const styles = this.drawingStyles;
        for (const fragment of parseMultiStyleFragments(this.text, styles)) {
          const style = styles[fragment.style] ?? styles.default;
          const span = document.createElement('span');
          span.textContent = fragment.text;
          span.style.color = style?.color?.replace(/^0x/i, '#') ?? '';
          const size = style?.fontSize;
          const resolved = typeof size === 'number' ? size : size?.[unit === 1.5 ? 'fhd' : 'hd'];
          span.style.font = metrics({
            size: this.toCssPx(resolved || 22 * unit),
            bold: style?.fontUri === 'font:BoldSystemFontFile',
          }).css;
          surface.append(span);
        }
        surface.style.width = px(width);
        const lines = Math.max(1, Math.ceil(surface.scrollHeight / this.toCssPx(32 * unit)));
        return (Math.min(this.numLines || lines, lines) * 32 - 8) * unit;
      }
      case 'stddlgprogressitem':
      case 'stddlgdeterminateprogressitem': {
        const indicator = document.createElement('span');
        indicator.className = 'hs-std-progress';
        indicator.setAttribute('role', 'progressbar');
        if (this.kind === 'stddlgdeterminateprogressitem') {
          const pct = Math.min(100, Math.max(0, this.percent));
          indicator.setAttribute('aria-valuenow', String(pct));
          indicator.style.setProperty('--pct', pct + '%');
          indicator.append(line(Math.floor(pct) + '%', 22));
        }
        surface.append(indicator, line(this.text, 22));
        return 80 * unit;
      }
      case 'stddlgcustomitem':
      case 'stddlgactioncarditem': {
        const card = this.kind === 'stddlgactioncarditem';
        if (card) {
          div.dataset.icon = this.iconType;
          div.setAttribute(
            'role',
            this.iconType === 'checkbox' ? 'checkbox' : this.iconType === 'radiobutton' ? 'radio' : 'button'
          );
          div.setAttribute('aria-checked', String(this.iconStatus));
        } else if (this.width !== (this.fixedWidth || width)) this.width = this.fixedWidth || width;
        height = this.childExtent().height;
        return card ? Math.max(66 * unit, height + 40 * unit) : height;
      }
      case 'stddlgkeyboarditem':
        if (!this.entry && (this.keyLayoutType === 'keyboard' || this.keyLayoutType === 'pinpad')) {
          this.attachEntry(
            WebSGDynamicEntry.forDialog(this.keyLayoutType, value => {
              this.text = value;
            })
          );
        }
        if (this.entry) {
          this.entry.setDialogValue(this.text);
          return this.entry.height;
        }
        return 0;
      default:
        return 0;
    }
  }
}
