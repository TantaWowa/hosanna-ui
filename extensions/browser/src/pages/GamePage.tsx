import { type FC, useEffect } from 'react';
import { fetchGameDebugState, useGameDebugStore } from '../store/game-debug-store';

function formatTime(value: number | null): string {
  return value ? new Date(value).toLocaleTimeString() : 'Never';
}

const GamePage: FC = () => {
  const state = useGameDebugStore((s) => s.state);
  const isLoading = useGameDebugStore((s) => s.isLoading);
  const error = useGameDebugStore((s) => s.error);
  const lastUpdatedAt = useGameDebugStore((s) => s.lastUpdatedAt);

  useEffect(() => {
    if (!state) fetchGameDebugState();
  }, [state]);

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden bg-gray-700 text-gray-100">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6 md:py-4 border-b border-gray-700 shadow-md bg-gray-700 shrink-0">
        <button
          type="button"
          onClick={() => fetchGameDebugState()}
          className="px-3 py-1.5 bg-gray-800 text-gray-200 rounded-md hover:bg-gray-600 transition-colors text-sm font-medium border border-gray-600"
        >
          {isLoading ? 'Refreshing...' : 'Refresh'}
        </button>
        <div className="text-sm text-gray-300">
          <span className="font-semibold text-gray-100">Game runtime</span>
          <span className="ml-3 text-gray-400">Updated {formatTime(lastUpdatedAt)}</span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4 md:px-6 md:py-4">
        {error ? (
          <div className="mb-4 rounded-md border border-red-500/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        {!state ? (
          <div className="text-sm text-gray-400">{isLoading ? 'Loading game runtime...' : 'No game runtime snapshot loaded.'}</div>
        ) : (
          <div className="grid gap-3">
            <section className="border border-gray-700 bg-gray-800 rounded-md overflow-hidden">
              <div className="px-3 py-2 border-b border-gray-700 text-sm font-semibold text-gray-200">Runtime</div>
              <div className="grid grid-cols-[12rem_minmax(0,1fr)] gap-3 px-3 py-2 text-sm">
                <div className="text-gray-400">route</div>
                <div>{state.route}</div>
                <div className="text-gray-400">current game</div>
                <div>{state.currentGameLabel ?? state.currentGameId ?? 'Menu'}</div>
                <div className="text-gray-400">screen</div>
                <div>{state.screen.width} x {state.screen.height}</div>
                <div className="text-gray-400">app config</div>
                <div className="break-all">{state.appConfig?.gamePath ?? state.appConfig?.path ?? 'default'}</div>
              </div>
            </section>

            <section className="border border-gray-700 bg-gray-800 rounded-md overflow-hidden">
              <div className="px-3 py-2 border-b border-gray-700 text-sm font-semibold text-gray-200">Games</div>
              <div className="divide-y divide-gray-700/80">
                {state.availableGames.map((game) => (
                  <div key={game.id} className="px-3 py-2 text-sm">
                    <div className="font-medium text-gray-100">{game.label}</div>
                    <div className="text-gray-400">{game.id} · {game.assetBundleId ?? 'no bundle'}</div>
                  </div>
                ))}
              </div>
            </section>

            <section className="border border-gray-700 bg-gray-800 rounded-md overflow-hidden">
              <div className="px-3 py-2 border-b border-gray-700 text-sm font-semibold text-gray-200">Asset Bundles</div>
              <pre className="p-3 text-xs leading-5 whitespace-pre-wrap break-words text-gray-100">
                {JSON.stringify(state.assetBundles ?? [], null, 2)}
              </pre>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};

export default GamePage;
