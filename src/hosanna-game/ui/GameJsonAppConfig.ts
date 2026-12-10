import type { GameUiStyle } from './StyleResolver';

type JsonObject = Record<string, unknown>;

export class GameJsonAppConfig {
  constructor(private readonly config: JsonObject) {}

  get<T = GameUiStyle>(key: string): T | undefined {
    return getPath(this.config, key) as T | undefined;
  }

  /** Merge a game bundle's app.config.json over the packaged base config. */
  merge(config: JsonObject): void {
    const keys = Object.keys(config);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const incoming = config[key];
      const existing = this.config[key];
      if (isObject(existing) && isObject(incoming)) {
        this.config[key] = { ...existing, ...incoming };
      } else {
        this.config[key] = incoming;
      }
    }
  }
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getPath(config: JsonObject, key: string): unknown {
  const parts = key.split('.');
  let current: unknown = config;
  for (let i = 0; i < parts.length; i++) {
    if (!current || typeof current !== 'object' || Array.isArray(current)) {
      return undefined;
    }
    current = (current as JsonObject)[parts[i]];
  }
  return current;
}
