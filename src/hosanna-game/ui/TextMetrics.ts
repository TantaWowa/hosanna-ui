import { createGameFont, type GameFont } from '../core/GameFont';

export interface GameFontSpec {
  family?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
}

export function createGameUiFont(spec: GameFontSpec = {}): GameFont {
  return createGameFont(
    spec.size ?? 28,
    spec.bold ?? false,
    spec.italic ?? false,
    spec.family ?? 'Arial'
  );
}

export function measureText(text: string, font: GameFont): { width: number; height: number } {
  return {
    width: font.GetOneLineWidth(text, 1000000),
    height: font.GetOneLineHeight(),
  };
}

export function centerTextTopY(containerY: number, containerHeight: number, font: GameFont): number {
  return containerY + Math.max(0, (containerHeight - font.GetOneLineHeight()) / 2);
}
