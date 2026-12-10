/**
 * Default Hs2dProgressPersistence adapter over the registry-backed settings
 * store — the same mechanism the settings screen uses. Standalone hosts get
 * working persistence out of the box; hosts with their own settings plumbing
 * (e.g. the game-samples context) can supply a different adapter instead.
 *
 * Each game's progress lives under its own key, `progress.<gameId>`, so games
 * never share a wallet.
 */
import { Hs2dSettingsStore } from '../settings/Hs2dSettingsStore';
import type { Hs2dProgressPersistence } from './Hs2dProgressStore';

function progressKey(gameId: string): string {
  // No dots: a dotted settings key is interpreted as a nested path by the
  // registry-backed settings store, collapsing to a bare 'progress' key.
  return 'progress_' + gameId;
}

export class Hs2dSettingsProgressPersistence implements Hs2dProgressPersistence {
  constructor(private readonly store: Hs2dSettingsStore = new Hs2dSettingsStore()) {}

  readProgress(gameId: string): unknown {
    return this.store.load()[progressKey(gameId)];
  }

  writeProgress(gameId: string, data: unknown): void {
    this.store.saveKey(progressKey(gameId), data);
  }
}
