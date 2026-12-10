import { Hs2dLevel } from './Hs2dLevel';
import { Hs2dLevelLoader } from './Hs2dLevelLoader';

export interface Hs2dLevelDefinition {
  uri?: string;
  assetKey?: string;
  fallbackUri?: string;
}

export interface Hs2dLevelManagerOptions {
  bundleId: string;
  levels: Record<number, Hs2dLevelDefinition>;
  resolveAssetUri?: (bundleId: string, assetKey: string, fallbackUri: string) => string;
  loader?: Hs2dLevelLoader;
}

export class Hs2dLevelManager {
  private readonly bundleId: string;
  private readonly levels: Record<number, Hs2dLevelDefinition>;
  private readonly resolveAssetUri?: (bundleId: string, assetKey: string, fallbackUri: string) => string;
  private readonly loader: Hs2dLevelLoader;
  private readonly cache: Record<number, Hs2dLevel> = {};

  constructor(options: Hs2dLevelManagerOptions) {
    this.bundleId = options.bundleId;
    this.levels = options.levels;
    this.resolveAssetUri = options.resolveAssetUri;
    this.loader = options.loader ?? new Hs2dLevelLoader();
  }

  loadLevel(levelNumber: number): Hs2dLevel {
    const cached = this.cache[levelNumber];
    if (cached) return cached;
    const definition = this.levels[levelNumber];
    if (!definition) {
      throw new Error('Hs2d level ' + levelNumber + ' is not configured for bundle ' + this.bundleId);
    }
    const uri = this.resolveLevelUri(definition);
    const level = this.loader.loadFromUri(uri);
    this.cache[levelNumber] = level;
    return level;
  }

  private resolveLevelUri(definition: Hs2dLevelDefinition): string {
    if (definition.assetKey) {
      if (!definition.fallbackUri) {
        throw new Error('Hs2d level asset ' + definition.assetKey + ' requires a fallbackUri');
      }
      if (this.resolveAssetUri) {
        return this.resolveAssetUri(this.bundleId, definition.assetKey, definition.fallbackUri);
      }
      return definition.fallbackUri;
    }
    if (definition.uri) return definition.uri;
    throw new Error('Hs2d level definition requires uri or assetKey');
  }
}
