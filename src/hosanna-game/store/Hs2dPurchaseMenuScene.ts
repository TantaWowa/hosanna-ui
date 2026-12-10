/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameInput } from '../core/GameInput';
import { createGameFont, type GameFont } from '../core/GameFont';
import type { GameBitmapSource, GameScreen } from '../core/types';
import { GameBitmapCache } from '../assets/GameBitmapCache';
import { Hs2dOverlayScene } from '../hosanna2d/game/Hs2dOverlayScene';
import type { Hs2dStoreImage, Hs2dStorePackageView } from './Hs2dStoreTypes';
import type { Hs2dStoreService } from './Hs2dStoreService';

export interface Hs2dPurchaseMenuSceneOptions {
  screenWidth: number;
  screenHeight: number;
  store: Hs2dStoreService;
  resolveImageUri?: (image: Hs2dStoreImage) => string | undefined;
  bitmapCache?: GameBitmapCache;
  clearColor?: number;
  onClose?: () => void;
}

export class Hs2dPurchaseMenuScene extends Hs2dOverlayScene {
  private readonly bitmapCache: GameBitmapCache;
  private readonly ownsBitmapCache: boolean;
  private readonly titleFont = createGameFont(32, true);
  private readonly cardTitleFont = createGameFont(22, true);
  private readonly bodyFont = createGameFont(16);
  private readonly priceFont = createGameFont(20, true);
  private readonly helperFont = createGameFont(15);
  private packages: Hs2dStorePackageView[] = [];
  private selectedIndex = 0;
  private restoreFocused = false;
  private status = 'Loading products…';

  constructor(private readonly options: Hs2dPurchaseMenuSceneOptions) {
    super({ pauseBelow: true });
    this.bitmapCache = options.bitmapCache ?? new GameBitmapCache();
    this.ownsBitmapCache = options.bitmapCache === undefined;
  }

  override onEnter(game: Parameters<Hs2dOverlayScene['onEnter']>[0]): void {
    super.onEnter(game);
    this.packages = this.options.store.getPackages();
    this.preloadImages();
    this.options.store.loadCatalog().then((packages) => {
      this.packages = packages;
      this.status = packages.length === 0 ? 'No products are configured.' : '← → Choose   OK Purchase   ↓ Restore';
    }).catch((error) => {
      this.status = this.errorText(error);
    });
  }

  override update(_deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release && !input.axis) continue;
      if (input.isButton('back') || input.isButton('play')) {
        this.close();
        return;
      }
      if (this.options.store.isBusy) continue;
      if (input.isButton('down')) {
        this.restoreFocused = true;
        return;
      }
      if (input.isButton('up')) {
        this.restoreFocused = false;
        return;
      }
      if (!this.restoreFocused && input.isButton('left') && this.selectedIndex > 0) {
        this.selectedIndex--;
        return;
      }
      if (!this.restoreFocused && input.isButton('right') && this.selectedIndex < this.packages.length - 1) {
        this.selectedIndex++;
        return;
      }
      if (input.isButton('ok')) {
        if (this.restoreFocused) this.restore();
        else this.purchaseSelected();
        return;
      }
    }
  }

  override render(screen: GameScreen): void {
    const width = this.options.screenWidth;
    const height = this.options.screenHeight;
    screen.DrawRect(0, 0, width, height, this.options.clearColor ?? 0x07111fff);
    this.drawCentered(screen, this.options.store.config.title, 42, 0xffffffff, this.titleFont);
    this.drawCards(screen);
    this.drawRestore(screen);
    this.drawCentered(screen, this.options.store.isBusy ? 'Working…' : this.status, height - 38, 0x94a3b8ff, this.helperFont);
  }

  override dispose(): void {
    if (this.ownsBitmapCache) this.bitmapCache.dispose();
  }

  private drawCards(screen: GameScreen): void {
    const cardWidth = Math.min(300, Math.floor(this.options.screenWidth * 0.25));
    const cardHeight = Math.min(390, this.options.screenHeight - 240);
    const gap = 28;
    const centerX = Math.floor(this.options.screenWidth / 2);
    const y = 105;
    for (let i = 0; i < this.packages.length; i++) {
      const x = centerX - Math.floor(cardWidth / 2) + (i - this.selectedIndex) * (cardWidth + gap);
      if (x + cardWidth < 0 || x > this.options.screenWidth) continue;
      this.drawCard(screen, this.packages[i], x, y, cardWidth, cardHeight, i === this.selectedIndex && !this.restoreFocused);
    }
  }

  private drawCard(screen: GameScreen, item: Hs2dStorePackageView, x: number, y: number, width: number, height: number, focused: boolean): void {
    const border = focused ? 5 : 2;
    screen.DrawRect(x - border, y - border, width + border * 2, height + border * 2, focused ? 0x38bdf8ff : 0x334155ff);
    screen.DrawRect(x, y, width, height, focused ? 0x17243aff : 0x111827ff);
    const imageUri = this.resolveImage(item.config.image);
    const image = imageUri ? this.bitmapCache.getOrCreate(imageUri) : undefined;
    if (image) {
      this.drawFittedImage(screen, image, x + 12, y + 12, width - 24, Math.floor(height * 0.48));
    } else {
      screen.DrawRect(x + 12, y + 12, width - 24, Math.floor(height * 0.48), 0x1e293bff);
    }
    if (item.config.badge) {
      screen.DrawRect(x + 12, y + 12, Math.min(width - 24, 120), 28, 0xf59e0bff);
      screen.DrawText(item.config.badge, x + 20, y + 17, 0x111827ff, this.helperFont);
    }
    const textY = y + Math.floor(height * 0.52);
    this.drawTextWithin(screen, item.config.title, x + 16, textY, width - 32, 0xffffffff, this.cardTitleFont);
    this.drawWrapped(screen, item.config.description, x + 16, textY + 38, width - 32, 2, 0xcbd5e1ff, this.bodyFont);
    const price = item.owned ? 'Owned' : (item.price || 'Unavailable');
    this.drawTextWithin(screen, price, x + 16, y + height - 42, width - 32, item.owned ? 0x4ade80ff : 0xfde047ff, this.priceFont);
  }

  private drawRestore(screen: GameScreen): void {
    const width = 260;
    const height = 42;
    const x = Math.floor((this.options.screenWidth - width) / 2);
    const y = this.options.screenHeight - 100;
    screen.DrawRect(x - 3, y - 3, width + 6, height + 6, this.restoreFocused ? 0x38bdf8ff : 0x334155ff);
    screen.DrawRect(x, y, width, height, 0x17243aff);
    this.drawCentered(screen, this.options.store.config.restoreLabel, y + 10, 0xffffffff, this.bodyFont);
  }

  private purchaseSelected(): void {
    const item = this.packages[this.selectedIndex];
    if (!item) return;
    if (item.owned) {
      this.status = 'Already owned.';
      return;
    }
    this.status = 'Opening purchase confirmation…';
    this.options.store.purchase(item.config.id).then((summary) => {
      this.packages = this.options.store.getPackages();
      this.status = summary.cancelled ? 'Purchase cancelled.' : (summary.appliedCount > 0 ? 'Purchase complete.' : 'Purchase already applied.');
    }).catch((error) => {
      this.status = this.errorText(error);
    });
  }

  private restore(): void {
    this.status = 'Restoring purchases…';
    this.options.store.restorePurchases().then((summary) => {
      this.packages = this.options.store.getPackages();
      this.status = summary.appliedCount > 0 ? 'Purchases restored.' : 'No new purchases to restore.';
    }).catch((error) => {
      this.status = this.errorText(error);
    });
  }

  private preloadImages(): void {
    for (let i = 0; i < this.packages.length; i++) {
      const uri = this.resolveImage(this.packages[i].config.image);
      if (uri) this.bitmapCache.preload(uri).then<void>(() => undefined, () => undefined);
    }
  }

  private resolveImage(image: Hs2dStoreImage): string | undefined {
    if (this.options.resolveImageUri) return this.options.resolveImageUri(image);
    return typeof image === 'string' ? image : image.fallback;
  }

  private drawFittedImage(screen: GameScreen, image: GameBitmapSource, x: number, y: number, width: number, height: number): void {
    const sourceWidth = Math.max(1, image.GetWidth());
    const sourceHeight = Math.max(1, image.GetHeight());
    const scale = Math.min(width / sourceWidth, height / sourceHeight);
    const drawWidth = sourceWidth * scale;
    const drawHeight = sourceHeight * scale;
    screen.DrawScaledObject(x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, scale, scale, image);
  }

  private drawCentered(screen: GameScreen, text: string, y: number, color: number, font: GameFont): void {
    const textWidth = font.GetOneLineWidth(text, this.options.screenWidth);
    screen.DrawText(text, Math.floor((this.options.screenWidth - textWidth) / 2), y, color, font);
  }

  private drawTextWithin(screen: GameScreen, text: string, x: number, y: number, width: number, color: number, font: GameFont): void {
    let value = text;
    while (value.length > 1 && font.GetOneLineWidth(value, width + 1) > width) value = value.slice(0, -1);
    if (value !== text && value.length > 2) value = value.slice(0, -1) + '…';
    screen.DrawText(value, x, y, color, font);
  }

  private drawWrapped(screen: GameScreen, text: string, x: number, y: number, width: number, maxLines: number, color: number, font: GameFont): void {
    const words = text.split(' ');
    let line = '';
    let lineIndex = 0;
    for (let i = 0; i < words.length && lineIndex < maxLines; i++) {
      const candidate = line.length > 0 ? line + ' ' + words[i] : words[i];
      if (line.length > 0 && font.GetOneLineWidth(candidate, width + 1) > width) {
        screen.DrawText(line, x, y + lineIndex * 22, color, font);
        lineIndex++;
        line = words[i];
      } else {
        line = candidate;
      }
    }
    if (lineIndex < maxLines && line.length > 0) screen.DrawText(line, x, y + lineIndex * 22, color, font);
  }

  private errorText(error: unknown): string {
    return error instanceof Error ? error.message : 'Store operation failed.';
  }

  private close(): void {
    this.game?.popScene();
    this.options.onClose?.();
  }
}
