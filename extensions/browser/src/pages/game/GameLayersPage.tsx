import { type FC, useEffect } from 'react';
import { WebSocketMessageEnum } from '../../types';
import { requestDiagnosticCommand } from '../../store/diagnostics-store';
import GamePageChrome from './GamePageChrome';
import GameDebugButton from './GameDebugButton';
import { formatDimension, formatScalar, useLatestGameDebugState } from './gameDebugData';

const GameLayersPage: FC = () => {
  const state = useLatestGameDebugState();
  const layers = state?.hosanna2d?.layers ?? [];

  useEffect(() => {
    requestDiagnosticCommand(WebSocketMessageEnum.GetGameDebugState);
  }, []);

  return (
    <GamePageChrome
      title="Game Layers"
      actions={<GameDebugButton label="Refresh" command={WebSocketMessageEnum.GetGameDebugState} />}
    >
      {layers.length === 0 ? (
        <div className="rounded-md border border-gray-700 bg-gray-800 p-4 text-sm text-gray-400">
          No layer snapshot exposed by the connected runtime yet.
        </div>
      ) : (
        <div className="overflow-auto rounded-md border border-gray-700 bg-gray-800">
          <table className="min-w-full border-collapse text-sm">
            <thead className="bg-gray-900 text-xs uppercase text-gray-400">
              <tr>
                <th className="px-3 py-2 text-left">ID</th>
                <th className="px-3 py-2 text-left">Type</th>
                <th className="px-3 py-2 text-right">Order</th>
                <th className="px-3 py-2 text-left">Size</th>
                <th className="px-3 py-2 text-left">Visible</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {layers.map((layer, index) => (
                <tr key={`${layer.id ?? 'layer'}-${index}`}>
                  <td className="px-3 py-2 text-gray-100">{formatScalar(layer.id)}</td>
                  <td className="px-3 py-2 text-gray-300">{formatScalar(layer.type)}</td>
                  <td className="px-3 py-2 text-right text-gray-300">{formatScalar(layer.order)}</td>
                  <td className="px-3 py-2 text-gray-300">{formatDimension(layer.width, layer.height)}</td>
                  <td className="px-3 py-2 text-gray-300">{formatScalar(layer.visible)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </GamePageChrome>
  );
};

export default GameLayersPage;
