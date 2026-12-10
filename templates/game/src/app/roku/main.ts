/* eslint-disable @typescript-eslint/no-unused-vars */
// hs:no-module
import type { ISGROMessagePort, ISGROScreen, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { GameInputAdapterManager } from '@hs-src/hosanna-game/input/GameInputAdapterManager';
import { RokuGameInputAdapter } from '@hs-src/hosanna-game/input/RokuGameInputAdapter';
import { createRuntime } from '@hs-src/app/createRuntime';

function hs_game_main(): void {
  // @ts-expect-error Roku roScreen accepts a fullscreen boolean before its dimensions.
  const screen = CreateObject<ISGROScreen>('roScreen', true, 1920, 1080);
  screen.SetAlphaEnable(true);
  const port = CreateObject<ISGROMessagePort>('roMessagePort');
  const timer = CreateObject<ISGROTimespan>('roTimespan');
  screen.SetMessagePort(port);
  const inputs = new GameInputAdapterManager();
  const remote = new RokuGameInputAdapter();
  inputs.registerAdapter(remote);
  const runtime = createRuntime(screen, inputs);
  timer.Mark();

  while (true) {
    let message = port.GetMessage();
    while (message) {
      if (Type(message) === 'roScreenEvent') {
        if ((message as { isScreenClosed(): boolean }).isScreenClosed()) return;
      }
      if (Type(message) === 'roUniversalControlEvent') {
        if ((message as { GetInt(): number }).GetInt() === 0) return;
        remote.processMessage(message);
      }
      message = port.GetMessage();
    }
    const deltaMs = timer.TotalMilliseconds();
    timer.Mark();
    runtime.tick(Math.max(1, deltaMs));
  }
}
