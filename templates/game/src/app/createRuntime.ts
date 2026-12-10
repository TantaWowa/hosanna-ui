import { RokuSystemService } from '@hs-src/hosanna-bridge-targets/common/lib/RokuSystemService';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { GameInputAdapterManager } from '@hs-src/hosanna-game/input/GameInputAdapterManager';
import { BaseGameApp } from '@hs-src/hosanna-game/runtime/BaseGameApp';
import { GameRuntime } from '@hs-src/hosanna-game/runtime/GameRuntime';
import { StarterGame } from '@hs-src/app/StarterGame';

export function createRuntime(screen: GameScreen & { SwapBuffers(): void }, inputManager: GameInputAdapterManager): GameRuntime {
  const app = new BaseGameApp({
    assetBaseUrl: '',
    createSystemService: () => new RokuSystemService(),
  });
  const runtime = new GameRuntime({
    screen,
    inputManager,
    systemService: app.systemService,
    timerService: app.timerService,
  });
  runtime.setController(new StarterGame());
  return runtime;
}
