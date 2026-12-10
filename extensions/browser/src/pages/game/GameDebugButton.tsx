import { type FC } from 'react';
import { WebSocketMessageEnum } from '../../types';
import { requestDiagnosticCommand, useDiagnosticsStore } from '../../store/diagnostics-store';
import type { WebSocketPayloadMap } from '../../types/websocketPayloads';

type GameDebugButtonProps<T extends WebSocketMessageEnum> = {
  label: string;
  command: T;
  payload?: WebSocketPayloadMap[T];
};

const GameDebugButton = <T extends WebSocketMessageEnum>({
  label,
  command,
  payload,
}: GameDebugButtonProps<T>) => {
  const loading = useDiagnosticsStore((state) => Boolean(state.loadingByCommand[command]));
  return (
    <button
      type="button"
      onClick={() => requestDiagnosticCommand(command, payload)}
      className="h-8 rounded-md border border-gray-600 bg-gray-800 px-3 text-sm text-gray-100 hover:bg-gray-700 disabled:opacity-60"
      disabled={loading}
    >
      {loading ? `${label}...` : label}
    </button>
  );
};

export default GameDebugButton as FC<GameDebugButtonProps<WebSocketMessageEnum>>;
