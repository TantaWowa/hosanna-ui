import { type FC } from 'react';
import { WebSocketMessageEnum } from '../../types';
import GamePageChrome from './GamePageChrome';
import GameDebugButton from './GameDebugButton';

const GameControlsPage: FC = () => (
  <GamePageChrome title="Game Controls">
    <div className="grid gap-3">
      <section className="rounded-md border border-gray-700 bg-gray-800 p-3">
        <h2 className="mb-3 text-sm font-semibold text-gray-100">Runtime</h2>
        <div className="flex flex-wrap gap-2">
          <GameDebugButton label="Game State" command={WebSocketMessageEnum.GetGameDebugState} />
          <GameDebugButton label="Pairing" command={WebSocketMessageEnum.GetGameControllerPairingState} />
          <GameDebugButton label="Open Controller" command={WebSocketMessageEnum.OpenGameControllerPopup} payload={{ count: 1 }} />
          <GameDebugButton label="Close Controller" command={WebSocketMessageEnum.CloseGameControllerPopup} />
          <GameDebugButton label="Reset Pairings" command={WebSocketMessageEnum.ResetGameControllerPairings} />
        </div>
      </section>

      <section className="rounded-md border border-gray-700 bg-gray-800 p-3">
        <h2 className="mb-3 text-sm font-semibold text-gray-100">Input</h2>
        <div className="flex flex-wrap gap-2">
          <GameDebugButton label="Left" command={WebSocketMessageEnum.SendKeyEvent} payload={{ key: 'Left', pressed: true }} />
          <GameDebugButton label="Right" command={WebSocketMessageEnum.SendKeyEvent} payload={{ key: 'Right', pressed: true }} />
          <GameDebugButton label="Up" command={WebSocketMessageEnum.SendKeyEvent} payload={{ key: 'Up', pressed: true }} />
          <GameDebugButton label="Down" command={WebSocketMessageEnum.SendKeyEvent} payload={{ key: 'Down', pressed: true }} />
          <GameDebugButton label="Select" command={WebSocketMessageEnum.SendKeyEvent} payload={{ key: 'Select', pressed: true }} />
          <GameDebugButton label="P1 A" command={WebSocketMessageEnum.SendGameControllerInput} payload={{ playerIndex: 0, control: 'a', phase: 'press' }} />
          <GameDebugButton label="P1 B" command={WebSocketMessageEnum.SendGameControllerInput} payload={{ playerIndex: 0, control: 'b', phase: 'press' }} />
        </div>
      </section>
    </div>
  </GamePageChrome>
);

export default GameControlsPage;
