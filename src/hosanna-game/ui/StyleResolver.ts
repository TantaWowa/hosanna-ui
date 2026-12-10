export type GameUiStyle = Record<string, unknown>;

export interface GameUiStyleableProps {
  styleKey?: string;
  defaultStyleKey?: string;
  defaultStlyeKey?: string;
}

export interface GameUiAppConfig {
  get<T>(key: string): T | undefined;
}

function isPlainObject(value: unknown): value is GameUiStyle {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function mergeStyles(...styles: Array<unknown>): GameUiStyle {
  const result: GameUiStyle = {};
  for (const style of styles) {
    if (!isPlainObject(style)) {
      continue;
    }
    for (const [key, value] of Object.entries(style)) {
      if (value !== undefined) {
        result[key] = value;
      }
    }
  }
  return result;
}

export class GameUiStyleResolver {
  constructor(private readonly appConfig?: GameUiAppConfig) {
  }

  resolve<T extends GameUiStyleableProps>(props: T): GameUiStyle {
    const defaultStyleKey = props.defaultStyleKey ?? props.defaultStlyeKey;
    return mergeStyles(
      this.getStyle(defaultStyleKey),
      this.getStyle(props.styleKey),
      props
    );
  }

  private getStyle(key?: string, seenStyles: Record<string, boolean> = {}): GameUiStyle | undefined {
    if (!key) {
      return undefined;
    }
    try {
      const style = this.appConfig?.get<GameUiStyle>(key);
      if (!isPlainObject(style)) {
        return undefined;
      }
      const extendsKey = typeof style.$extends === 'string' ? style.$extends : '';
      if (extendsKey.length === 0) {
        return style;
      }
      if (seenStyles[extendsKey]) {
        console.warn(`[GameUiStyleResolver] Circular style extension "${extendsKey}"`);
        return style;
      }
      seenStyles[extendsKey] = true;
      const merged = mergeStyles(this.getStyle(extendsKey, seenStyles), style);
      delete merged.$extends;
      return merged;
    } catch (error) {
      console.warn(`[GameUiStyleResolver] Could not resolve style "${key}"`, error);
      return undefined;
    }
  }
}
