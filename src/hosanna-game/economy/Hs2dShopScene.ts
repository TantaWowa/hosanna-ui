/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
/**
 * Reusable upgrade store overlay: one focusable row per upgrade track plus a
 * Close row, sitting over a paused game like the pause menu. Rows read
 * "Cannons  Lv 2/4  450c"; OK on a track buys the next level through the
 * Hs2dProgressStore, refreshes that row and the live balance, and (when the
 * track maxes out) relabels it. Back/Play closes.
 *
 * Genre-agnostic: it knows only the store, an entity id (which ship/hero is
 * being upgraded), and display strings — no game logic.
 */
import type { AudioManager } from '../audio/AudioManager';
import type { GameInput } from '../core/GameInput';
import { createGameFont } from '../core/GameFont';
import type { GameScreen } from '../core/types';
import { Hs2dOverlayScene } from '../hosanna2d/game/Hs2dOverlayScene';
import type { Hs2dGame } from '../hosanna2d/game/Hs2dGame';
import { Hs2dSceneMenu } from '../ui/Hs2dSceneMenu';
import type { Hs2dProgressStore } from './Hs2dProgressStore';

const CLOSE_ITEM_ID = '__shop_close';

export interface Hs2dShopSceneOptions {
  screenWidth: number;
  screenHeight: number;
  title: string;
  store: Hs2dProgressStore;
  /** Which ship/hero is being upgraded. */
  entityId: string;
  /** Suffix appended to currency amounts (e.g. 'c'); default 'c'. */
  currencySuffix?: string;
  /** Backgrounded like the pause overlay while the shop is up. */
  audioManager?: AudioManager;
  purchaseSfxKey?: string;
  denySfxKey?: string;
  onClose?: () => void;
}

const PANEL_WIDTH = 460;
const ROW_WIDTH = 380;
const ROW_HEIGHT = 46;
const ROW_SPACING = 12;

export class Hs2dShopScene extends Hs2dOverlayScene {
  private readonly menu: Hs2dSceneMenu;
  private readonly balanceFont = createGameFont(20, true);
  private readonly descFont = createGameFont(16);
  private readonly panelX: number;
  private readonly panelY: number;
  private readonly panelHeight: number;

  constructor(private readonly options: Hs2dShopSceneOptions) {
    super({ pauseBelow: true });
    const trackDefs = options.store.getCatalogTracks();
    // Panel tall enough for title + a row per track + Close + balance/description bands.
    this.panelHeight = 150 + (trackDefs.length + 1) * (ROW_HEIGHT + ROW_SPACING);
    this.panelX = Math.floor((options.screenWidth - PANEL_WIDTH) / 2);
    this.panelY = Math.floor((options.screenHeight - this.panelHeight) / 2);
    const items = trackDefs.map((track) => ({ id: track.id, text: this.rowText(track.id) }));
    items.push({ id: CLOSE_ITEM_ID, text: 'Close' });
    this.menu = new Hs2dSceneMenu({
      x: this.panelX + 40,
      y: this.panelY + 64,
      title: options.title,
      titleFontSize: 24,
      items,
      itemWidth: ROW_WIDTH,
      itemHeight: ROW_HEIGHT,
      spacing: ROW_SPACING,
      panel: { x: this.panelX, y: this.panelY, width: PANEL_WIDTH, height: this.panelHeight, color: 0x111827ee },
      onSelect: (id) => this.activate(id),
    });
  }

  override onEnter(game: Hs2dGame): void {
    super.onEnter(game);
    this.options.audioManager?.setBackgrounded(true);
  }

  override onExit(_game: Hs2dGame): void {
    this.options.audioManager?.setBackgrounded(false);
  }

  override update(_deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release && !input.axis) {
        continue;
      }
      if (input.isButton('play') || input.isButton('back')) {
        this.close();
        return;
      }
      if (this.menu.handleInput(input)) {
        return;
      }
    }
  }

  override render(screen: GameScreen): void {
    this.menu.draw(screen);
    const suffix = this.options.currencySuffix ?? 'c';
    const balance = 'Coins: ' + this.options.store.getCurrency() + suffix;
    screen.DrawText(balance, this.panelX + 40, this.panelY + this.panelHeight - 68, 0xfde047ff, this.balanceFont);
    const focusedId = this.menu.getFocusedId();
    const description = this.descriptionFor(focusedId);
    if (description.length > 0) {
      screen.DrawText(description, this.panelX + 40, this.panelY + this.panelHeight - 38, 0x94a3b8ff, this.descFont);
    }
  }

  private activate(id: string): void {
    if (id === CLOSE_ITEM_ID) {
      this.close();
      return;
    }
    if (this.options.store.purchaseUpgrade(this.options.entityId, id)) {
      this.menu.setItemText(id, this.rowText(id));
      if (this.options.purchaseSfxKey) {
        this.options.audioManager?.playSfx(this.options.purchaseSfxKey, 0.6, 0);
      }
    } else if (this.options.denySfxKey) {
      this.options.audioManager?.playSfx(this.options.denySfxKey, 0.5, 1);
    }
  }

  private close(): void {
    this.game?.popScene();
    this.options.onClose?.();
  }

  private rowText(trackId: string): string {
    const store = this.options.store;
    const track = store.getCatalogTrack(trackId);
    if (!track) {
      return trackId;
    }
    const level = store.getUpgradeLevel(this.options.entityId, trackId);
    const cost = store.getNextCost(this.options.entityId, trackId);
    const suffix = this.options.currencySuffix ?? 'c';
    const levelText = 'Lv ' + level + '/' + track.maxLevel;
    const costText = cost < 0 ? 'MAX' : cost + suffix;
    return track.name + '   ' + levelText + '   ' + costText;
  }

  private descriptionFor(focusedId: string | undefined): string {
    if (!focusedId || focusedId === CLOSE_ITEM_ID) {
      return 'Back to the hangar';
    }
    const track = this.options.store.getCatalogTrack(focusedId);
    return track ? track.description : '';
  }
}
