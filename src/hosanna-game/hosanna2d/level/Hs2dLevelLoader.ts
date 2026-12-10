import { Hs2dLevel } from './Hs2dLevel';
import { parseTiledJsonLevel } from './Hs2dTiledLevel';

export type Hs2dLevelLoadOptions = Record<string, never>;

export class Hs2dLevelLoader {
  loadFromUri(uri: string, _options: Hs2dLevelLoadOptions = {}): Hs2dLevel {
    const json = ReadAsciiFile(uri);
    if (!json || json.length === 0) {
      throw new Error('Hs2d level file is missing or empty: ' + uri);
    }
    return new Hs2dLevel(parseTiledJsonLevel(json));
  }
}
