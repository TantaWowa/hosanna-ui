/*!
 * Dialog layout, focus traversal and item composition adapted from
 * StandardDialog.ts, StandardMessageDialog.ts, StdDlgContentArea.ts,
 * StdDlgSideCardArea.ts, StdDlgActionCardItem.ts, StdDlgBulletTextItem.ts and StdDlgTextItem.ts in
 * https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes
 *
 * MIT License
 *
 * Copyright (c) 2019-2026, Marcelo Lv Cabral
 * Copyright (c) 2018-2021, Sean Barag for original BRS parser/interpreter code
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { getWebDesignHeightFromGlobalAa, getWebDesignWidthFromGlobalAa } from '../lib/web-design-resolution';
import { nativeSubtype } from './VirtualNodeUtils';
import { WebSGStandardDialog } from './WebSGStandardDialog';
import { WebSGDialogPart, installDialogFields, type DialogPartKind } from './WebSGDialogPart';
import type { ISGNNode, ISGNTextEditBox } from '../../common/sg-api';

import type { WebSGSceneSurface } from './WebSGSceneSurface';
import { effectColor } from './posterEffectStyles';
import { WebSGDynamicEntry } from './WebSGDynamicEntry';
import { metrics } from './fontMetrics';
import './WebSGStandardModal.css';

const dialogColors = {
  bg: 'Background',
  text: 'Text',
  item: 'Item',
  secondary: 'SecondaryText',
  track: 'SecondaryItem',
  focus: 'Focus',
  active: 'FocusItem',
  footprint: 'Footprint',
  input: 'InputField',
  keys: 'Keyboard',
};
const buttons = { buttons: [], buttonsEx: undefined, message: [] };
const variants = {
  standarddialog: {},
  standardmessagedialog: { ...buttons, bulletText: [], bulletType: 'bullet', bottomMessage: [] },
  standardprogressdialog: { message: '' },
  standardkeyboarddialog: { ...buttons, keyboardDomain: 'generic', text: '', textEditBox: undefined },
  standardpinpaddialog: { ...buttons, pin: '', canToggleFocus: true, textEditBox: undefined, keyGrid: undefined },
};
type Kind = keyof typeof variants;
type Part = WebSGDialogPart;
type Action = { text: string; disabled?: boolean };
type MakePart = (name: DialogPartKind, parent: Part | WebSGStandardModal) => Part;

function parts(parent: WebSGStandardModal | Part) {
  return parent.children.filter((child): child is Part => child instanceof WebSGDialogPart && child.visible);
}

// The stock wrappers and XML extensions share the same areas, measurements
// and key handling. A host only creates script handles for generated parts.
export class WebSGStandardModal extends WebSGStandardDialog {
  readonly dialogFields: string[];
  declare title: string;
  declare optionsDialog: boolean;
  declare backExitsDialog: boolean;
  declare ignoreMaxHeight: boolean;
  declare message: string | string[];
  declare buttons: string[];
  declare buttonsEx?: Action[];
  declare bulletText: string[];
  declare bulletType: string;
  declare bottomMessage: string[];
  declare text: string;
  declare pin: string;
  declare canToggleFocus: boolean;
  private readonly unit = getWebDesignHeightFromGlobalAa() / 720;
  private readonly screenWidth = getWebDesignWidthFromGlobalAa();
  private readonly screenHeight = getWebDesignHeightFromGlobalAa();
  private readonly shade = document.createElement('div');
  readonly background = new WebSGDialogPart('stddlgbackground');
  private box = { width: 0, height: 0 };
  private active = false;
  private arranging = false;
  private closing?: () => void;
  readonly entry?: WebSGDynamicEntry;
  declare textEditBox?: ISGNTextEditBox;
  declare keyGrid?: WebSGDynamicEntry['keyGrid'];
  declare keyboardDomain: string;
  private current?: Part;
  private presentationScene?: WebSGSceneSurface;
  initialFocus?: string;
  private choices: Part[] = [];
  private actions: Part[] = [];
  private generated = new Map<string, Part>();
  private contentDirty = true;
  makePart: MakePart = (kind, parent) => {
    const child = new WebSGDialogPart(kind);
    parent.appendChild(child);
    return child;
  };
  removePart = (part: Part) => {
    part.getParent()?.removeChild(part);
  };
  // The compiled host substitutes its scoped focus transaction. In the
  // JS host expose the same leaf, area and dialog through focusedChild.
  private links: ISGNNode[] = [];
  focusPart = (part?: Part) => {
    const path: ISGNNode[] = [];
    let node: ISGNNode | undefined = part?.entry?.keyGrid ?? part ?? this;
    while (node) {
      path.push(node);
      if (node === this) break;
      node = node.getParent();
    }
    for (const previous of this.links) {
      if (!path.includes(previous)) previous.focusedChild = undefined;
    }
    this.links = path;
    path.forEach((parent, i) => {
      const child = i ? path[i - 1] : parent;
      if (parent.focusedChild !== child) parent.focusedChild = child;
    });
  };

  constructor(readonly kind: Kind = 'standarddialog') {
    super();
    this.focusable = false;
    this.dialogFields = installDialogFields(this, {
      title: '',
      close: false,
      optionsDialog: false,
      backExitsDialog: true,
      homeExitsDialog: true,
      ignoreMaxHeight: false,
      width: kind === 'standardpinpaddialog' ? 504 * this.unit : 0,
      height: 0,
      buttonSelected: 0,
      buttonFocused: 0,
      ...variants[kind],
    });
    if (this.inputKind) {
      const key = this.inputKind === 'pinpad' ? 'pin' : 'text';
      this.entry = WebSGDynamicEntry.forDialog(this.inputKind, value => {
        if (this[key] !== value) this[key] = value;
      });
      this.textEditBox = this.entry.textEditBox;
      if (key === 'pin') this.keyGrid = this.entry.keyGrid;
    }
    this.shade.className = 'hs-std-shade';
    this.appendChild(this.background);
  }

  override get _subType() {
    return nativeSubtype(this.kind);
  }

  get usesHostInput() {
    return false;
  }

  get inputKind() {
    if (this.kind === 'standardkeyboarddialog') return 'keyboard';
    if (this.kind === 'standardpinpaddialog') return 'pinpad';
    return undefined;
  }

  override mount() {
    super.mount();
    this.div!.classList.add('hs-std-dialog');
    this.div!.prepend(this.shade, this.background.div!);
    this.div!.style.display = this.active ? 'block' : 'none';
  }

  // The Ultra samples the Scene's palette at presentation or on a local
  // change. Editing the Scene alone leaves an open dialog unchanged.
  protected override refreshPalette() {
    if (!this.div) return;
    const palette = this.resolvePalette(this.presentationScene);
    for (const [key, field] of Object.entries(dialogColors)) {
      const value = palette?.color('Dialog' + field + 'Color');
      const color = value === undefined ? '' : effectColor(value);
      this.div.style.setProperty('--std-' + key, /^#[0-9a-f]{8}$/i.test(color) ? color : '');
    }
  }

  override localBoundingRect() {
    return { x: 0, y: 0, ...this.box };
  }

  override isInFocusChain() {
    // Dismissal removes the surface, not the detached node's focus links.
    return this.active || this.hasFocus() || !!this.current?.hasFocus();
  }

  watchClose(handler: () => void) {
    this.closing = handler;
    this.observeFieldScoped('close', handler);
  }

  // The compiled channel presents the modal on the Stage, outside the
  // Scene's child list. Bounds must still resolve against that Scene.
  override getParent() {
    return super.getParent() ?? this.presentationScene;
  }

  show(stage?: HTMLElement, scene?: WebSGSceneSurface) {
    this.presentationScene = scene;
    if (!this.div) this.mount();
    this.resetFocus();
    stage?.append(this.div!);
    this.active = true;
    this.refreshPalette();
    // The shared scroller measures its viewport in the first layout.
    this.div!.style.display = 'block';
    this.div!.setAttribute('role', 'dialog');
    this.div!.setAttribute('aria-modal', 'true');
    this.render();
    // Roku publishes the first focused button once on assignment and a
    // second time after the dialog is presented. A selection fires once.
    const first = this.current;
    if (first?.kind === 'stddlgbutton')
      queueMicrotask(() => {
        if (this.active && this.current === first) this.buttonFocused = this.actions.indexOf(first);
      });
  }

  private resetFocus() {
    this.current?.setFocus(false);
    this.current = undefined;
    this.setFocus(false);
  }

  hide(transient = false) {
    if (!this.active) return;
    this.active = false;
    this.presentationScene = undefined;
    if (this.closing) this.nodeFieldObserverManager.unobserveField('close', this.closing);
    this.closing = undefined;
    this.div?.remove();
    if (!transient) this.nodeFieldObserverManager.notifyChange('wasClosed', undefined);
  }

  protected override prepareRenderAfterFieldChange(field?: string) {
    super.prepareRenderAfterFieldChange(field);
    if (
      field === 'title' ||
      field === 'message' ||
      field === 'bulletText' ||
      field === 'bulletType' ||
      field === 'bottomMessage' ||
      field === 'buttons' ||
      field === 'buttonsEx' ||
      field === 'canToggleFocus'
    ) {
      this.contentDirty = true;
    }
  }

  protected override renderAfterFieldChange(field?: string) {
    // Navigation updates only the outgoing/incoming focus ink. Rebuilding
    // the whole dialog here would also reset scrollers and progress motion.
    if (
      !this.usesHostInput &&
      (field === 'buttonFocused' || field === 'buttonSelected' || field === 'close' || field === 'focusedChild')
    )
      return;
    super.renderAfterFieldChange();
  }

  private populate() {
    if (this.kind === 'standarddialog' || !this.contentDirty) return;
    this.contentDirty = false;
    const next = new Map<string, Part>();
    const make = (name: DialogPartKind, parent: Part | WebSGStandardModal, key: string = name) => {
      const child = this.generated.get(key) ?? this.makePart(name, parent);
      next.set(key, child);
      return child;
    };
    const title = make('stddlgtitlearea', this);
    title.primaryTitle = this.title;
    title.visible = !!this.title;
    const body = make('stddlgcontentarea', this);
    const addText = (value: string, key: string, secondary = false) => {
      const item = make('stddlgtextitem', body, key);
      item.text = value;
      item.namedTextStyle = secondary ? 'secondary' : 'normal';
    };
    if (typeof this.message === 'string') make('stddlgprogressitem', body).text = this.message;
    else this.message?.forEach((value, i) => addText(value, 'message' + i, !!this.inputKind));
    if (this.bulletText?.length) {
      const item = make('stddlgbullettextitem', body);
      item.bulletText = this.bulletText;
      item.bulletType = this.bulletType;
    }
    this.bottomMessage?.forEach((value, i) => addText(value, 'bottom' + i));
    if (this.entry) {
      const item = make('stddlgkeyboarditem', body);
      item.attachEntry(this.entry);
      item.keyLayoutType = this.inputKind!;
      if (this.canToggleFocus) addText('(press ✱ to hide/show highlight in keypad)', 'hint', true);
    }
    const actions = this.buttonsEx ?? this.buttons?.map(text => ({ text }));
    if (actions?.length) {
      const area = make('stddlgbuttonarea', this);
      actions.forEach((action, i) => {
        const button = make('stddlgbutton', area, 'button' + i);
        button.text = action.text;
        // The device can initially highlight the first buttonsEx entry
        // even if disabled. XML StdDlgButton navigation skips disabled rows.
        button.disabled = 'disabled' in action && !!action.disabled;
      });
    }
    for (const [key, child] of this.generated) {
      if (!next.has(key)) this.removePart(child);
    }
    // An extra message inserted before existing bullets must keep the
    // generated nodes' identities and their observers.
    let index = 0;
    for (const child of next.values()) {
      if (child.getParent() !== body) continue;
      if (body.children[index] !== child) body.insertChild(child, index);
      index++;
    }
    this.generated = next;
  }

  override render() {
    if (!this.div) this.mount();
    if (!this.active || this.arranging) return;
    this.arranging = true;
    try {
      this.populate();
      const input = this.generated.get('stddlgkeyboarditem');
      if (this.entry && this.keyboardDomain && this.entry.domain !== this.keyboardDomain) {
        this.entry.domain = this.keyboardDomain;
      }
      if (input) {
        const value = this.inputKind === 'pinpad' ? this.pin : this.text;
        if (input.text !== value) input.text = value;
      }
      this.arrange();
    } finally {
      this.arranging = false;
    }
  }

  private arrange() {
    const u = this.unit;
    const px = (size: number) => this.toCssPx(size) + 'px';
    const areas = parts(this);
    const title = areas.find(item => item.kind === 'stddlgtitlearea');
    const side = areas.find(item => item.kind === 'stddlgsidecardarea');
    const area = areas.find(item => item.kind === 'stddlgbuttonarea');
    const groups = areas.filter(item => item.kind === 'stddlgcontentarea');
    const content = groups.flatMap(parts);
    this.actions = area ? parts(area).filter(item => item.kind === 'stddlgbutton') : [];
    const buttons = this.actions.filter(item => !item.disabled);

    const name = title?.primaryTitle || this.title;
    // The Ultra lays out dialog chrome in FHD pixels, even in HD.
    const pixel = u / 1.5;
    const padding = 89 * pixel;
    const gutter = 20 * u;
    const border = 58 * pixel;
    const indent = 23 * pixel;
    const rowHeight = 74 * pixel;
    const card = side?.childExtent();
    const pad = side && !side.extendToDialogEdge ? 40 * u : 0;
    const sideWidth = side && card ? (side.width || card.width) + 2 * pad : 0;
    const keyboard = content.some(item => item.keyLayoutType === 'keyboard');
    const short = this.width || (keyboard ? 912 * u + padding * 2 : this.fitWidth(name));
    const width = Math.min(this.screenWidth, short);
    const inner = Math.max(1, width - padding * 2 - sideWidth);
    const onLeft = side?.horizAlign === 'left';
    const x = padding + (onLeft ? sideWidth : 0);
    let y = border;
    if (title) {
      const height = title.measure(inner, u);
      title.place(x, y, inner, height);
      y += height + gutter;
    }
    const actionHeight = this.actions.length * rowHeight;
    const limit = this.ignoreMaxHeight ? Infinity : 648 * u;
    // A custom keyboard starts immediately below the title, with two
    // gutters before its actions. The built-in wraps a separate prompt.
    const buttonGap =
      area && content.length
        ? (this.kind === 'standarddialog' && content[0].kind === 'stddlgkeyboarditem' ? 2 : 1) * gutter
        : 0;
    const available = Math.max(0, limit - y - buttonGap - actionHeight - border);
    // The Ultra picks the tallest eligible text item when several are
    // scrollable. Short paragraphs retain their measured line boxes.
    const heights = new Map<Part, number>();
    let tallest: Part | undefined;
    let total = 0;
    for (const item of content) {
      const size = item.measure(inner, u);
      heights.set(item, size);
      total += size + (total ? gutter : 0);
      if (item.scrollable && item.kind === 'stddlgtextitem' && (!tallest || size > heights.get(tallest)!))
        tallest = item;
    }
    if (tallest && total > available) {
      const viewport = Math.max(24 * u, heights.get(tallest)! - (total - available));
      heights.set(tallest, viewport);
      tallest.scrollViewport(inner, viewport, u);
    } else tallest = undefined;
    for (const group of groups) {
      let dy = 0;
      for (const item of parts(group)) {
        if (dy) dy += gutter;
        const size = heights.get(item)!;
        const w = item.graphic ? item.graphicWidth || item.graphic.bitmapWidth : (item.entry?.width ?? inner);
        const align = item.graphic ? item.graphicAlign : 'center';
        const left = align === 'center' ? (inner - w) / 2 : align === 'right' ? inner - w : 0;
        item.place(left, dy, w, size);
        dy += size;
      }
      group.place(x, y, inner, dy);
      group.div!.style.maxHeight = Number.isFinite(available) ? px(available) : '';
      group.div!.style.overflow = dy > available ? 'hidden' : '';
      y += dy + (dy ? gutter : 0);
    }
    // As in StandardDialog.getFocusTargets, widgets get the key before
    // focus crosses to the next widget or the enabled button stack.
    const controls = content.flatMap(item =>
      item.kind === 'stddlgitemgroup'
        ? parts(item).filter(card => card.focusable)
        : item.focusable || item === tallest
          ? [item]
          : []
    );
    this.choices = [...controls, ...buttons];
    if (!this.current || !this.choices.includes(this.current)) {
      const preferred =
        this.initialFocus &&
        this.choices.find(item => item.id === this.initialFocus || item.getParent()?.id === this.initialFocus);
      const input = controls.find(item => item.kind === 'stddlgkeyboarditem');
      this.activate(preferred || input || (this.buttonsEx ? this.actions[0] : buttons[0]) || controls[0]);
    }
    if (content.length) y -= gutter;
    // StandardMessageDialog keeps the spacing of an empty bullet area
    // and a bottom button region even when those fields are unset.
    if (this.kind === 'standardmessagedialog') {
      if (!this.bulletText?.length) y += gutter;
      if (!this.actions.length) y += gutter;
    }
    const natural = y + buttonGap + actionHeight + border;
    const cardHeight = card ? card.height + 2 * pad : 0;
    const height = Math.min(limit, Math.max(this.height, natural, cardHeight));
    if (area) {
      const w = Math.max(1, inner - 2 * indent);
      const first = height - border - actionHeight + 12 * u;
      area.place(x + indent, first, w, Math.max(0, actionHeight - rowHeight + 24 * u));
      this.actions.forEach((item, i) => {
        item.measure(w, u);
        item.place(0, i * rowHeight, w, 24 * u);
      });
    }
    if (side) {
      const inset = side.extendToDialogEdge ? 0 : padding - pad;
      const origin = onLeft ? inset : width - inset - sideWidth;
      side.place(origin, 0, sideWidth - pad, height);
      side.div!.style.setProperty('--side-pad', px(pad));
      side.div!.toggleAttribute('data-divider', side.showDivider);
      side.div!.toggleAttribute('data-left', onLeft);
    }
    this.box = { width, height };
    this.background.place(0, 0, width, height);
    const left = (this.screenWidth - width) / 2;
    const top = (this.screenHeight - height) / 2;
    if (this.translation[0] !== left || this.translation[1] !== top) this.translation = [left, top];
    super.render();
    const div = this.div!;
    div.setAttribute('aria-label', name);
    div.style.setProperty('--unit', px(u));
    div.style.width = px(width);
    div.style.height = px(height);
    Object.assign(this.shade.style, {
      left: px(-left),
      top: px(-top),
      width: px(this.screenWidth),
      height: px(this.screenHeight),
    });
  }

  private fitWidth(title: string) {
    const u = this.unit;
    const face = metrics({ size: 22 * u, bold: true });
    let width = Math.max(692 * u, metrics({ size: 30 * u }).width(title) + 120 * u);
    for (const button of this.actions) width = Math.max(width, face.width(button.text) + 150 * u);
    return Math.min(width, 920 * u);
  }

  private activate(next?: Part) {
    if (next && next === this.current) return;
    const group = next?.itemGroup;
    const previous = this.current?.itemGroup;
    this.current?.setFocus(false);
    this.current = next;
    this.setFocus(!next);
    if (group && previous !== group) this.focusPart(group);
    next?.setFocus(true);
    this.focusPart(next);
    if (next?.kind === 'stddlgbutton') this.buttonFocused = this.actions.indexOf(next);
  }

  handleKey(key: string, dismiss: () => void) {
    if (!this.active) return;
    if (key === 'back' && this.backExitsDialog && this.kind !== 'standardprogressdialog') return dismiss();
    if (key === 'options' && this.optionsDialog) return dismiss();
    const item = this.current;
    if (!item) return;
    if (key === 'options' && this.canToggleFocus) return item.entry?.toggleHighlight();
    if (item.handleKey(key)) return;
    if (key === 'OK') {
      if (item.kind === 'stddlgbutton' && !item.disabled) this.buttonSelected = this.actions.indexOf(item);
      if (item.kind === 'stddlgactioncarditem') {
        item.selected = true;
        const group = item.itemGroup;
        if (group) group.selectedIndex = group.children.indexOf(item);
      }
    } else if (key === 'up' || key === 'down') {
      const index = this.choices.indexOf(item);
      let next = this.choices[index + (key === 'down' ? 1 : -1)];
      // The first Up from the button area enters the first content control,
      // even when a later radio card is selected or a checkbox follows it.
      if (item.kind === 'stddlgbutton' && key === 'up' && next?.kind !== 'stddlgbutton' && this.choices[0]?.itemGroup)
        next = this.choices[0];
      if (next) this.activate(next);
    }
  }
}
