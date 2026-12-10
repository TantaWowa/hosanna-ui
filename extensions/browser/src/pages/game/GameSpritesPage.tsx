import { type FC, useEffect } from 'react';
import { WebSocketMessageEnum } from '../../types';
import { requestDiagnosticCommand } from '../../store/diagnostics-store';
import GamePageChrome from './GamePageChrome';
import GameDebugButton from './GameDebugButton';
import { formatScalar, useLatestGameDebugState } from './gameDebugData';

const GameSpritesPage: FC = () => {
  const state = useLatestGameDebugState();
  const sprites = state?.hosanna2d?.sprites ?? [];

  useEffect(() => {
    requestDiagnosticCommand(WebSocketMessageEnum.GetGameDebugState);
  }, []);

  return (
    <GamePageChrome
      title="Game Sprites"
      actions={<GameDebugButton label="Refresh" command={WebSocketMessageEnum.GetGameDebugState} />}
    >
      {sprites.length === 0 ? (
        <div className="rounded-md border border-gray-700 bg-gray-800 p-4 text-sm text-gray-400">
          No sprite snapshot exposed by the connected runtime yet.
        </div>
      ) : (
        <div className="overflow-auto rounded-md border border-gray-700 bg-gray-800">
          <table className="min-w-full border-collapse text-sm">
            <thead className="bg-gray-900 text-xs uppercase text-gray-400">
              <tr>
                <th className="px-3 py-2 text-left">ID</th>
                <th className="px-3 py-2 text-left">Layer</th>
                <th className="px-3 py-2 text-left">Type</th>
                <th className="px-3 py-2 text-right">Active</th>
                <th className="px-3 py-2 text-right">Pool</th>
                <th className="px-3 py-2 text-right">Visible</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {sprites.map((sprite, index) => (
                <tr key={`${sprite.id ?? 'sprite'}-${index}`}>
                  <td className="px-3 py-2 text-gray-100">{formatScalar(sprite.id)}</td>
                  <td className="px-3 py-2 text-gray-300">{formatScalar(sprite.layerId)}</td>
                  <td className="px-3 py-2 text-gray-300">{formatScalar(sprite.type)}</td>
                  <td className="px-3 py-2 text-right text-gray-300">{formatScalar(sprite.activeSprites)}</td>
                  <td className="px-3 py-2 text-right text-gray-300">{formatScalar(sprite.poolSize)}</td>
                  <td className="px-3 py-2 text-right text-gray-300">{formatScalar(sprite.visibleSprites)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </GamePageChrome>
  );
};

export default GameSpritesPage;
