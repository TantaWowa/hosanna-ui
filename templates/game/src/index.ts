// hs:exclude-from-platform roku
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { GameInputAdapterManager } from '@hs-src/hosanna-game/input/GameInputAdapterManager';
import { RokuGameInputAdapter } from '@hs-src/hosanna-game/input/RokuGameInputAdapter';
import { createRuntime } from '@hs-src/app/createRuntime';

addWebGlobals();
const root = document.getElementById('game-root');
if (!root) throw new Error('Missing game-root element');
type BrowserScreen = GameScreen & { SetMessagePort(port: ISGROMessagePort): void; SwapBuffers(): void };
// @ts-expect-error The browser roScreen factory accepts dimensions and a host element.
const screen = CreateObject<BrowserScreen>('roScreen', 1920, 1080, root);
const port = CreateObject<ISGROMessagePort>('roMessagePort');
screen.SetMessagePort(port);
const inputs = new GameInputAdapterManager({ messagePort: port });
inputs.registerAdapter(new RokuGameInputAdapter());
const runtime = createRuntime(screen, inputs);
let previousTime = performance.now();

function frame(time: number): void {
  runtime.tick(Math.max(1, Math.min(100, time - previousTime)));
  previousTime = time;
  requestAnimationFrame(frame);
}

document.getElementById('boot-status')?.setAttribute('hidden', '');
requestAnimationFrame(frame);
