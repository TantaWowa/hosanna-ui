import { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import { Button } from './Button';
import { GameUiFocusManager } from './FocusManager';
import type { GameUiNode } from './GameUiNode';
import { VGroup } from './Group';
import { Hs2dMenuLayer } from './Hs2dMenuLayer';
import { Label } from './Label';
import { GameUiStyleResolver } from './StyleResolver';

export interface Hs2dSceneMenuItem {
  id: string;
  text: string;
  /** Disabled items render dimmed and are skipped by focus (e.g. locked levels). */
  disabled?: boolean;
}

export interface Hs2dSceneMenuPanel {
  x: number;
  y: number;
  width: number;
  height: number;
  color: number;
}

export interface Hs2dSceneMenuOptions {
  x: number;
  y: number;
  items: Hs2dSceneMenuItem[];
  /** Build-time wiring; fires with the focused item id on OK. */
  onSelect: (id: string) => void;
  title?: string;
  titleFontSize?: number;
  footer?: string;
  footerFontSize?: number;
  itemWidth?: number;
  itemHeight?: number;
  spacing?: number;
  /** Optional backdrop rect drawn behind the menu. */
  panel?: Hs2dSceneMenuPanel;
  styles?: GameUiStyleResolver;
}

/**
 * A scene-facing menu: declare items and an onSelect, get focus handling and
 * cached rendering. Composes the existing UI stack — GameUiNode widgets,
 * GameUiFocusManager for up/down/OK, and Hs2dMenuLayer, which pre-rasterizes
 * idle/focused button surfaces at build time so a frame costs one static blit
 * plus the focused button (C7). Used by pause overlays and title scenes.
 */
export class Hs2dSceneMenu {
  private readonly focus = new GameUiFocusManager();
  private readonly menuLayer: Hs2dMenuLayer;
  private readonly panel: Hs2dSceneMenuPanel | undefined;
  private readonly onSelect: (id: string) => void;
  private readonly root: VGroup;
  private readonly buttonsById: Record<string, Button> = {};
  private readonly axisDeviceIds: string[] = [];
  private readonly axisDirections: number[] = [];

  constructor(options: Hs2dSceneMenuOptions) {
    this.panel = options.panel;
    this.onSelect = options.onSelect;
    const styles = options.styles ?? new GameUiStyleResolver();
    const uiContext = { styles };
    const children: GameUiNode[] = [];
    if (options.title !== undefined) {
      children.push(new Label({
        text: options.title,
        fontSize: options.titleFontSize ?? 24,
        bold: true,
      }, uiContext));
    }
    for (let i = 0; i < options.items.length; i++) {
      const button = new Button({
        id: options.items[i].id,
        text: options.items[i].text,
        width: options.itemWidth ?? 280,
        height: options.itemHeight ?? 48,
        disabled: options.items[i].disabled === true,
      }, uiContext);
      this.buttonsById[options.items[i].id] = button;
      children.push(button);
    }
    if (options.footer !== undefined) {
      children.push(new Label({
        text: options.footer,
        fontSize: options.footerFontSize ?? 16,
      }, uiContext));
    }
    const root = new VGroup({
      x: options.x,
      y: options.y,
      spacing: options.spacing ?? 12,
      children,
    }, uiContext);
    root.measure();
    // Explicit args: BrightScript cannot evaluate this-referencing parameter defaults.
    root.layout(options.x, options.y);
    this.root = root;
    this.menuLayer = new Hs2dMenuLayer({ root });
    this.focus.setRoot(root);
  }

  getFocusedId(): string | undefined {
    return this.focus.getFocusedNode()?.id;
  }

  /** Update a row's label in place (e.g. a shop row after a purchase). The
   * cached button box keeps its width, so pass text that fits. */
  setItemText(id: string, text: string): boolean {
    return this.menuLayer.setItemText(id, text);
  }

  /** Enable/disable a row and re-rasterize it; refreshes focus so a disabled
   * row is skipped by up/down navigation. */
  setItemDisabled(id: string, disabled: boolean): boolean {
    const button = this.buttonsById[id];
    if (!button) {
      return false;
    }
    button.disabled = disabled;
    (button.props as { disabled?: boolean }).disabled = disabled;
    const refreshed = this.menuLayer.refreshItem(id);
    this.focus.setRoot(this.root);
    return refreshed;
  }

  /** Move focus to a row by id. Returns false for an unknown/absent id. */
  focusItem(id: string): boolean {
    return this.focus.focusById(id);
  }

  /** Routes up/down/OK; fires onSelect for OK on the focused item. Returns handled. */
  handleInput(input: GameInput): boolean {
    if (input.axis?.name === 'leftStick') {
      return this.handleAxisInput(input);
    }
    const handled = this.focus.handleInput(input);
    if (handled && input.isButton('ok')) {
      const focusedId = this.focus.getFocusedNode()?.id;
      if (focusedId !== undefined) {
        this.onSelect(focusedId);
      }
    }
    return handled;
  }

  private handleAxisInput(input: GameInput): boolean {
    const deviceId = input.deviceId ?? input.sourceAdapter + ':' + String(input.playerIndex ?? 0);
    let deviceIndex = this.axisDeviceIds.indexOf(deviceId);
    if (deviceIndex < 0) {
      deviceIndex = this.axisDeviceIds.length;
      this.axisDeviceIds.push(deviceId);
      this.axisDirections.push(0);
    }
    const x = input.axis?.x ?? input.x;
    const y = input.axis?.y ?? input.y;
    let direction = 0;
    if (!input.release && Math.abs(y) >= 0.45 && Math.abs(y) >= Math.abs(x)) {
      direction = y < 0 ? -1 : 1;
    }
    if (direction === 0) {
      this.axisDirections[deviceIndex] = 0;
      return false;
    }
    if (this.axisDirections[deviceIndex] === direction) return true;
    this.axisDirections[deviceIndex] = direction;
    return this.focus.handleInput(new GameInput({
      buttonCode: direction < 0 ? 2 : 3,
      button: direction < 0 ? 'up' : 'down',
      press: true,
      sourceAdapter: input.sourceAdapter,
      deviceType: input.deviceType,
      deviceId: input.deviceId,
      playerIndex: input.playerIndex,
      timestamp: input.timestamp,
    }));
  }

  draw(screen: GameScreen): void {
    const panel = this.panel;
    if (panel) {
      screen.DrawRect(panel.x, panel.y, panel.width, panel.height, panel.color);
    }
    this.menuLayer.draw(screen, this.focus.getFocusedNode());
  }
}
