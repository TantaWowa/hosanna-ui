import { type FC, useEffect } from 'react';
import { WebSocketMessageEnum } from '../../types';
import { requestDiagnosticCommand } from '../../store/diagnostics-store';
import GamePageChrome from './GamePageChrome';
import GameDebugButton from './GameDebugButton';
import { formatDimension, formatScalar, useLatestGameDebugState } from './gameDebugData';

const Stat: FC<{ label: string; value: unknown }> = ({ label, value }) => (
  <div className="rounded-md border border-gray-700 bg-gray-800 p-3">
    <div className="text-xs font-medium uppercase text-gray-400">{label}</div>
    <div className="mt-1 break-words text-sm text-gray-100">{formatScalar(value)}</div>
  </div>
);

const GameOverviewPage: FC = () => {
  const state = useLatestGameDebugState();

  useEffect(() => {
    requestDiagnosticCommand(WebSocketMessageEnum.GetGameDebugState);
  }, []);

  return (
    <GamePageChrome
      title="Game Overview"
      actions={
        <>
          <GameDebugButton label="Refresh" command={WebSocketMessageEnum.GetGameDebugState} />
          <GameDebugButton label="Screenshot" command={WebSocketMessageEnum.CaptureScreenshot} />
          <GameDebugButton label="Reload" command={WebSocketMessageEnum.ReloadPage} />
        </>
      }
    >
      {!state ? (
        <div className="rounded-md border border-gray-700 bg-gray-800 p-4 text-sm text-gray-400">
          No game debug state loaded.
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Runtime" value={state.runtime} />
            <Stat label="Route" value={state.route} />
            <Stat label="Current Game" value={state.currentGameLabel ?? state.currentGameId} />
            <Stat label="Screen" value={formatDimension(state.screen?.width, state.screen?.height)} />
            <Stat label="Asset Bundles" value={state.assetBundles?.length ?? 0} />
            <Stat label="Available Games" value={state.availableGames?.length ?? 0} />
            <Stat label="Focused Node" value={state.focusedNode?.id ?? state.focusedNode} />
            <Stat label="Captured" value={state.capturedAt} />
          </div>

          <section className="rounded-md border border-gray-700 bg-gray-800">
            <div className="border-b border-gray-700 px-3 py-2 text-sm font-semibold text-gray-100">
              Performance
            </div>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs leading-5 text-gray-200">
              {formatScalar(state.performance)}
            </pre>
          </section>
        </div>
      )}
    </GamePageChrome>
  );
};

export default GameOverviewPage;
