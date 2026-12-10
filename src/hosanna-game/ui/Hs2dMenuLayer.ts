import { createGameFont } from '../core/GameFont';
import type { GameBitmapSource, GameScreen } from '../core/types';
import { colorToRgba } from './color';
import { centerTextTopY } from './TextMetrics';
import type { GameUiNode } from './GameUiNode';

type FastMenuSurface = GameBitmapSource & {
  Clear(color?: number): void;
  DrawObject(x: number, y: number, source: unknown): boolean;
  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

interface CachedNodeSurface {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  idle?: FastMenuSurface;
  focused?: FastMenuSurface;
  isFocusable: boolean;
  /** Source node, retained so a dynamic text/disabled change can re-rasterize
   * this one item exactly as collect() first built it. */
  node?: GameUiNode;
}

export interface Hs2dMenuLayerOptions {
  root: GameUiNode;
  labelColor?: string | number;
  buttonBackgroundColor?: string | number;
  buttonBorderColor?: string | number;
  buttonColor?: string | number;
  focusedButtonBackgroundColor?: string | number;
  focusedButtonBorderColor?: string | number;
  focusedButtonColor?: string | number;
}

export class Hs2dMenuLayer {
  private readonly cached: CachedNodeSurface[] = [];
  private readonly byId: Record<string, CachedNodeSurface> = {};
  private staticSurface?: FastMenuSurface;
  private staticSurfaceX = 0;
  private staticSurfaceY = 0;
  private isBuilt = false;
  private readonly root: GameUiNode;
  private readonly labelColor: number;
  private readonly buttonBackgroundColor: number;
  private readonly buttonBorderColor: number;
  private readonly buttonColor: number;
  private readonly focusedButtonBackgroundColor: number;
  private readonly focusedButtonBorderColor: number;
  private readonly focusedButtonColor: number;

  constructor(options: Hs2dMenuLayerOptions) {
    this.root = options.root;
    this.labelColor = colorToRgba(options.labelColor ?? '#cbd5e1');
    this.buttonBackgroundColor = colorToRgba(options.buttonBackgroundColor ?? '#1f2937');
    this.buttonBorderColor = colorToRgba(options.buttonBorderColor ?? '#475569');
    this.buttonColor = colorToRgba(options.buttonColor ?? '#f8fafc');
    this.focusedButtonBackgroundColor = colorToRgba(options.focusedButtonBackgroundColor ?? '#f8fafc');
    this.focusedButtonBorderColor = colorToRgba(options.focusedButtonBorderColor ?? '#facc15');
    this.focusedButtonColor = colorToRgba(options.focusedButtonColor ?? '#0f172a');
  }

  draw(screen: GameScreen, focused?: GameUiNode): void {
    this.ensureBuilt();
    const staticSurface = this.getStaticSurface();
    if (staticSurface) {
      screen.DrawObject(this.staticSurfaceX, this.staticSurfaceY, staticSurface);
    }
    const focusedId = focused && focused.id ? focused.id : '';
    const focusedItem = this.byId[focusedId];
    if (focusedItem && focusedItem.focused) {
      screen.DrawObject(focusedItem.x, focusedItem.y, focusedItem.focused);
    }
  }

  getCachedNodeCount(): number {
    this.ensureBuilt();
    return this.cached.length;
  }

  /** Re-rasterize one item's label after a dynamic text change (e.g. a shop
   * row updating after a purchase). The item keeps its cached box size, so
   * button widths do not reflow — pass text that fits. Returns false for an
   * unknown id. */
  setItemText(id: string, text: string): boolean {
    this.ensureBuilt();
    const item = this.byId[id];
    if (!item || !item.node) {
      return false;
    }
    (item.node.props as { text?: string }).text = text;
    item.node.applyResolvedProps();
    item.text = text;
    this.rebuildItemSurfaces(item);
    return true;
  }

  /** Re-rasterize one item after its node's disabled flag changed. */
  refreshItem(id: string): boolean {
    this.ensureBuilt();
    const item = this.byId[id];
    if (!item || !item.node) {
      return false;
    }
    item.text = this.getNodeText(item.node);
    this.rebuildItemSurfaces(item);
    return true;
  }

  private rebuildItemSurfaces(item: CachedNodeSurface): void {
    const node = item.node;
    if (!node) {
      return;
    }
    item.isFocusable = node.canFocus && !node.disabled;
    if (node.canFocus && node.disabled) {
      item.idle = this.createButtonSurface(item, false, true);
      item.focused = undefined;
    } else if (item.isFocusable) {
      item.idle = this.createButtonSurface(item, false);
      item.focused = this.createButtonSurface(item, true);
    } else {
      item.idle = this.createLabelSurface(item, node);
      item.focused = undefined;
    }
    // The composited idle layer includes this surface; force a re-composite.
    this.staticSurface = undefined;
  }

  private ensureBuilt(): void {
    if (this.isBuilt) {
      return;
    }
    this.collect(this.root);
    this.isBuilt = true;
  }

  private getStaticSurface(): FastMenuSurface | undefined {
    if (this.staticSurface) {
      return this.staticSurface;
    }
    if (this.cached.length <= 0) {
      return undefined;
    }
    let left = 999999;
    let top = 999999;
    let right = 0;
    let bottom = 0;
    for (let i = 0; i < this.cached.length; i++) {
      const item = this.cached[i];
      if (item.x < left) left = item.x;
      if (item.y < top) top = item.y;
      if (item.x + item.width > right) right = item.x + item.width;
      if (item.y + item.height > bottom) bottom = item.y + item.height;
    }
    const width = Math.max(1, right - left);
    const height = Math.max(1, bottom - top);
    const surface = this.createSurface(width, height, true);
    if (!surface) {
      return undefined;
    }
    surface.Clear(0x00000000);
    for (let i = 0; i < this.cached.length; i++) {
      const item = this.cached[i];
      if (item.idle) {
        surface.DrawObject(item.x - left, item.y - top, item.idle);
      }
    }
    this.staticSurfaceX = left;
    this.staticSurfaceY = top;
    this.staticSurface = surface;
    return surface;
  }

  private collect(node: GameUiNode): void {
    const children = node.getChildren();
    if (children.length > 0) {
      for (let i = 0; i < children.length; i++) {
        this.collect(children[i]);
      }
      return;
    }
    if (!node.visible) {
      return;
    }
    const text = this.getNodeText(node);
    if (text.length <= 0) {
      return;
    }
    const id = node.id ?? `label:${this.cached.length}`;
    const item: CachedNodeSurface = {
      id,
      text,
      x: Math.round(node.x),
      y: Math.round(node.y),
      width: Math.max(1, Math.round(node.width)),
      height: Math.max(1, Math.round(node.height)),
      isFocusable: node.canFocus && !node.disabled,
      node,
    };
    if (node.canFocus && node.disabled) {
      item.idle = this.createButtonSurface(item, false, true);
    } else {
      item.idle = item.isFocusable ? this.createButtonSurface(item, false) : this.createLabelSurface(item, node);
    }
    if (item.isFocusable) {
      item.focused = this.createButtonSurface(item, true);
    }
    this.cached.push(item);
    if (node.id) {
      this.byId[node.id] = item;
    }
  }

  private createLabelSurface(item: CachedNodeSurface, node: GameUiNode): FastMenuSurface | undefined {
    const font = createGameFont(this.getNodeFontSize(node, 23), this.getNodeBold(node, false));
    const fontLike = font as {
      GetOneLineWidth(text: string, maxWidth: number): number;
      GetOneLineHeight(): number;
      GetAscent(): number;
    };
    const width = Math.max(1, Math.ceil(fontLike.GetOneLineWidth(item.text, 10000)) + 8);
    const height = Math.max(1, Math.ceil(fontLike.GetOneLineHeight()) + 8);
    const surface = this.createSurface(width, height, true);
    if (!surface) {
      return undefined;
    }
    surface.Clear(0x00000000);
    surface.DrawText(item.text, 4, 4, this.labelColor, font);
    item.width = width;
    item.height = height;
    return surface;
  }

  private createButtonSurface(item: CachedNodeSurface, isFocused: boolean, isDisabled = false): FastMenuSurface | undefined {
    const surface = this.createSurface(item.width, item.height, true);
    if (!surface) {
      return undefined;
    }
    let background = isFocused ? this.focusedButtonBackgroundColor : this.buttonBackgroundColor;
    let border = isFocused ? this.focusedButtonBorderColor : this.buttonBorderColor;
    let textColor = isFocused ? this.focusedButtonColor : this.buttonColor;
    if (isDisabled) {
      background = 0x111827b0;
      border = 0x1f2937ff;
      textColor = 0x475569ff;
    }
    const borderSize = isFocused ? 4 : 2;
    const font = createGameFont(item.height <= 44 ? 17 : 18, true);
    const fontLike = font as {
      GetOneLineWidth(text: string, maxWidth: number): number;
      GetOneLineHeight(): number;
      GetAscent(): number;
    };
    const textWidth = fontLike.GetOneLineWidth(item.text, 10000);
    surface.Clear(0x00000000);
    surface.DrawRect(0, 0, item.width, item.height, background);
    surface.DrawRect(0, 0, item.width, borderSize, border);
    surface.DrawRect(0, item.height - borderSize, item.width, borderSize, border);
    surface.DrawRect(0, 0, borderSize, item.height, border);
    surface.DrawRect(item.width - borderSize, 0, borderSize, item.height, border);
    surface.DrawText(
      item.text,
      Math.max(0, (item.width - textWidth) / 2),
      centerTextTopY(0, item.height, font),
      textColor,
      font
    );
    return surface;
  }

  private createSurface(width: number, height: number, alphaEnable: boolean): FastMenuSurface | undefined {
    if (width <= 0 || height <= 0) {
      return undefined;
    }
    return CreateObject<FastMenuSurface>('roBitmap', { width, height, AlphaEnable: alphaEnable } as unknown as string);
  }

  private getNodeText(node: GameUiNode): string {
    const props = node.props as { text?: string };
    return props.text ?? '';
  }

  private getNodeFontSize(node: GameUiNode, fallback: number): number {
    const props = node.props as { fontSize?: number };
    const size = props.fontSize ?? fallback;
    return Number.isFinite(size) ? size : fallback;
  }

  private getNodeBold(node: GameUiNode, fallback: boolean): boolean {
    const props = node.props as { bold?: boolean };
    return props.bold ?? fallback;
  }
}
