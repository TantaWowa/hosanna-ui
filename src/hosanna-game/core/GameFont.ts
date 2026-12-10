import type { ISGROFont, ISGROFontRegistry } from '@hs-src/hosanna-bridge-core/brs-api';

export type GameFont = ISGROFont;

export interface GameFontSpec {
  size: number;
  bold?: boolean;
  italic?: boolean;
  family?: string;
}

class FallbackGameFont {
  constructor(
    private readonly family: string,
    private readonly size: number,
    private readonly bold: boolean,
    private readonly italic: boolean,
  ) {
  }

  GetAscent(): number {
    return this.size * 0.75;
  }

  GetDescent(): number {
    return this.size * 0.25;
  }

  GetMaxAdvance(): number {
    return this.size;
  }

  GetOneLineHeight(): number {
    return this.size;
  }

  GetOneLineWidth(text: string, maxWidth: number): number {
    return Math.min(maxWidth, text.length * this.size * 0.58);
  }

  toFontString(): string {
    const weight = this.bold ? 'bold' : '';
    const style = this.italic ? 'italic' : '';
    return `${style} ${weight} ${this.size}px '${this.family}'`;
  }
}

export class GameFontManager {
  private registry: ISGROFontRegistry | undefined;
  private registered: Record<string, boolean> = {};

  register(uri: string): boolean {
    const registry = this.getRegistry();
    if (!registry || uri.length === 0) {
      return false;
    }
    if (this.registered[uri]) {
      return true;
    }
    try {
      const didRegister = registry.Register(uri);
      this.registered[uri] = didRegister;
      return didRegister;
    } catch {
      return false;
    }
  }

  getDefault(size: number, bold = false, italic = false, fallbackFamily = 'Arial'): GameFont {
    const registry = this.getRegistry();
    if (registry) {
      try {
        const font = registry.GetDefaultFont(size, bold, italic);
        if (font) {
          return font;
        }
      } catch {
        // Fall through to the web/test fallback.
      }
    }
    return new FallbackGameFont(fallbackFamily, size, bold, italic);
  }

  get(spec: GameFontSpec): GameFont {
    const size = spec.size;
    const bold = spec.bold === true;
    const italic = spec.italic === true;
    const family = spec.family ?? 'Arial';
    const registry = this.getRegistry();
    if (registry && spec.family) {
      try {
        const font = registry.GetFont(family, size, bold, italic);
        if (font) {
          return font;
        }
      } catch {
        // Fall through to the default font/fallback path.
      }
    }
    return this.getDefault(size, bold, italic, family);
  }

  private getRegistry(): ISGROFontRegistry | undefined {
    if (this.registry) {
      return this.registry;
    }
    try {
      this.registry = CreateObject<ISGROFontRegistry>('roFontRegistry');
      return this.registry;
    } catch {
      return undefined;
    }
  }
}

export const sharedGameFontManager = new GameFontManager();

export function createGameFont(size: number, bold = false, italic = false, family = 'Arial'): GameFont {
  return sharedGameFontManager.get({
    size,
    bold,
    italic,
    family,
  });
}

export function registerGameFont(uri: string): boolean {
  return sharedGameFontManager.register(uri);
}
