import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import { WebSGGroup } from './WebSGGroup';
import { keyboardUris, keyLayout, neighbor, readKeyDefinition, type KeyCell } from './dynamicKeyLayout';
import './WebSGEntry.css';

const labels: Record<string, string> = { abc123: 'ABC123', symbols: '!?#$%&', accents: 'åéåøØ¡' };
const glyphs: Record<string, string> = {
  space: 'space',
  clear: 'clear',
  backspace: 'backspace',
  shift: 'shift',
  capslock: 'caps',
  left: 'cursor-left',
  right: 'cursor-right',
};

export class WebSGDynamicKeyGrid extends WebSGGroup {
  @sgField mode = '';
  @sgField horizWrap = false;
  @sgField vertWrap = false;
  @sgField focusVisible = true;
  @sgField keyDefinitionUri = '';
  @sgField keyFocused = '';
  @sgField keySelected = '';
  @sgField jumpToKey: number[] = [];
  @sgField disableKey = '';
  @sgField enableKey = '';

  readDefinition = (uri: string): string | undefined => ReadAsciiFile(uri);
  selected?: (value: string) => void;
  resized?: () => void;
  focused?: (on: boolean) => void;
  private definition?: ReturnType<typeof readKeyDefinition>;
  private readonly disabled = new Set<string>();
  private readonly surface = document.createElement('div');
  private readonly tile = document.createElement('div');
  private readonly buttons = new Map<KeyCell, HTMLButtonElement>();
  private current?: KeyCell;
  private ready = false;
  private displayedMode?: string;
  private readonly fhd = getWebDesignHeightFromGlobalAa() === 1080;

  constructor() {
    super();
    this.surface.className = 'hs-entry-keys hs-dynamic-grid';
    this.surface.style.transform = 'scale(' + this.getDpiScale() + ')';
    this.surface.style.setProperty('--unit', this.fhd ? '1.5px' : '1px');
    if (this.fhd) this.surface.style.setProperty('--symbol-scale', '1.5');
    this.tile.className = 'hs-entry-focus';
    this.tile.hidden = true;
    this.ready = true;
  }

  override get _subType() {
    return 'DynamicKeyGrid';
  }

  override mount() {
    super.mount();
    this.div!.append(this.surface);
  }

  override localBoundingRect() {
    if (!this.width && !this.height) return { x: 2147483647, y: 2147483647, width: 0, height: 0 };
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  protected override prepareRenderAfterFieldChange(key: string) {
    super.prepareRenderAfterFieldChange(key);
    if (!this.ready) return;
    if (key === 'keyDefinitionUri') {
      this.definition = undefined;
      this.disabled.clear();
      const uri = this.keyDefinitionUri;
      if (/^pkg:\/[^/]/i.test(uri) && !/(?:^|\/)\.\.(?:\/|$)|[\\%]/.test(uri)) {
        try {
          const source = this.readDefinition(uri);
          if (source) this.definition = readKeyDefinition(source);
        } catch {
          // Missing package files leave an empty grid.
        }
        if (!this.definition) console.warn('DynamicKeyGrid could not load the packaged key definition');
      }
      this.layout(false);
    } else if (key === 'mode') {
      // Rewriting an uppercase mode notifies observers but needs no new buttons.
      if (this.mode !== this.displayedMode) this.layout(true);
    } else if (key === 'focusVisible') this.paintFocus();
    else if (key === 'disableKey' || key === 'enableKey') {
      const out = this[key];
      if (key === 'disableKey') this.disabled.add(out);
      else this.disabled.delete(out);
      for (const [cell, button] of this.buttons) {
        if (cell.out === out) button.disabled = !this.available(cell);
      }
      if (!this.current || !this.available(this.current)) {
        this.move(this.next('up') ?? this.next('down') ?? this.next('right') ?? this.next('left') ?? this.first());
      } else if (this.hasFocus()) {
        this.keyFocused = this.current.out;
      }
    } else if (key === 'jumpToKey') {
      if (!Array.isArray(this.jumpToKey)) return;
      const [s, r, k] = this.jumpToKey;
      const cell = this.at(s, r, k);
      if (cell) this.move(cell);
    }
  }

  override setFocus(on: boolean) {
    const gained = on && !this.hasFocus();
    super.setFocus(on);
    this.focused?.(on);
    if (gained && this.current) this.keyFocused = this.current.out;
    this.paintFocus();
    return true;
  }

  handleKey(key: string) {
    const cell = this.current;
    if (!cell) return false;
    if (key === 'OK') {
      this.choose(cell);
      return true;
    }
    const horizontal = key === 'left' || key === 'right';
    if (!horizontal && key !== 'down' && key !== 'up') return false;
    const wrap = horizontal ? this.horizWrap : this.vertWrap;
    const target = this.next(key) ?? (wrap && this.next(key, true));
    if (!target) return false;
    this.move(target);
    return true;
  }

  private next(key: string, wrap = false) {
    return this.current && neighbor(this.buttons.keys(), this.disabled, this.current, key, wrap);
  }

  private available(cell: KeyCell) {
    return !cell.disabled && !this.disabled.has(cell.out);
  }

  private first() {
    for (const cell of this.buttons.keys()) if (this.available(cell)) return cell;
    return undefined;
  }

  private at(section: number, row: number, column: number) {
    for (const cell of this.buttons.keys()) {
      if (cell.section === section && cell.row === row && cell.column === column && this.available(cell)) return cell;
    }
    return undefined;
  }

  private choose(cell: KeyCell) {
    if (!this.available(cell)) return;
    this.move(cell);
    this.selected?.(cell.out);
    this.keySelected = cell.out;
  }

  private move(cell?: KeyCell) {
    if (this.current === cell) return;
    if (this.current) this.buttons.get(this.current)?.removeAttribute('data-focused');
    this.current = cell;
    this.keyFocused = cell?.out ?? '';
    this.paintFocus();
  }

  private paintFocus() {
    const cell = this.current;
    this.tile.hidden = !this.hasFocus() || !this.focusVisible || !cell;
    if (!cell) return;
    this.buttons.get(cell)?.toggleAttribute('data-focused', !this.tile.hidden);
    this.tile.style.transform = 'translate(' + cell.x + 'px,' + cell.y + 'px)';
    this.tile.style.width = cell.width + 'px';
    this.tile.style.height = cell.height + 'px';
  }

  private layout(keepPosition: boolean) {
    this.displayedMode = this.mode;
    const previous = this.current;
    const { width, height, cells } = keyLayout(this.keyDefinitionUri, this.mode, this.fhd, this.definition);
    const resized = this.width !== width || this.height !== height;
    if (resized) {
      this.width = width;
      this.height = height;
    }
    this.buttons.clear();
    this.surface.replaceChildren(this.tile);
    for (const cell of cells) {
      const { out, label, x, y } = cell;
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.disabled = !this.available(cell);
      button.setAttribute('aria-label', out);
      button.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + cell.width + 'px;height:' + cell.height + 'px';
      const span = document.createElement('span');
      if (label) span.textContent = label;
      else if (Object.prototype.hasOwnProperty.call(glyphs, out)) span.className = 'hs-key-' + glyphs[out];
      else span.textContent = Object.prototype.hasOwnProperty.call(labels, out) ? labels[out] : out;
      if (this.keyDefinitionUri === keyboardUris.dynamickeyboard && cell.section === 3) {
        const active = out === 'capslock' ? this.mode.endsWith('Upper') : this.mode.toLowerCase().startsWith(out);
        button.setAttribute('aria-pressed', String(active));
      }
      button.append(span);
      button.onclick = () => this.choose(cell);
      this.surface.append(button);
      this.buttons.set(cell, button);
    }
    const selected = previous && keepPosition && this.at(previous.section, previous.row, previous.column);
    this.current = selected || this.first();
    if (this.hasFocus() && this.keyFocused !== (this.current?.out ?? '')) this.keyFocused = this.current?.out ?? '';
    this.paintFocus();
    if (resized) this.resized?.();
  }
}
