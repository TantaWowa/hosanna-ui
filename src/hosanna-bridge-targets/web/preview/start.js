import { GameRuntime } from '@hs-src/hosanna-game/runtime/GameRuntime';
import { GameSceneRenderer, BaseSceneLayer } from '@hs-src/hosanna-game/scene/GameSceneRenderer';
import { GameInputAdapterManager } from '@hs-src/hosanna-game/input/GameInputAdapterManager';
import { platform } from './platform.js';
import { resumeScript, WebRoScreen } from './draw.js';

// Waits yield without presenting. A swap yields the screen that owns this frame.
function gameLoop(screen, program) {
  let result;
  // GameRuntime presents after every tick. A suspended script can be halfway
  // through a back buffer when it waits for input, so only present explicit swaps.
  const target = Object.create(screen);
  target.Present = () => {
    if (result?.value instanceof WebRoScreen) result.value.SwapBuffers();
  };
  const game = new GameRuntime({
    screen: target,
    inputManager: new GameInputAdapterManager(),
    now: () => performance.now(),
  });
  const scene = new GameSceneRenderer({
    x: 0,
    y: 0,
    viewportWidth: screen.GetWidth(),
    viewportHeight: screen.GetHeight(),
    clearScreen: false,
  });
  class ScriptLayer extends BaseSceneLayer {
    compose() {
      result = resumeScript(program);
    }
  }
  scene.addLayer(new ScriptLayer('BrightScript'));
  game.setController({
    update() {},
    render(target) {
      scene.renderFrame(target);
    },
  });
  let last = performance.now();
  return now => {
    game.tick(Math.max(0.001, now - last));
    last = now;
    return result;
  };
}

export async function start(app) {
  const args = Object.fromEntries(new URLSearchParams(location.search));
  const canvas = document.querySelector('canvas');

  // A navigation during native startup must not enter the old channel.
  const launch = app.timing === 'native' ? new AbortController() : undefined;
  const cancel = () => launch.abort();
  if (launch) window.addEventListener('pagehide', cancel);
  let R;
  try {
    R = await platform(canvas, app, launch?.signal);
  } catch (error) {
    if (launch?.signal.aborted) return;
    throw error;
  } finally {
    if (launch) window.removeEventListener('pagehide', cancel);
  }
  if (launch?.signal.aborted) return;
  const { main } = app.bind(R);
  if (!main) throw Error('Missing Main in source scripts');
  const program = main(R.fromData(args));
  let current = resumeScript(program);
  if (current.value instanceof WebRoScreen) current.value.SwapBuffers();
  let tick, screen;
  while (!current.done) {
    const now = await new Promise(requestAnimationFrame);
    if (current.value instanceof WebRoScreen) {
      if (screen !== current.value) {
        screen = current.value;
        tick = gameLoop(screen, program);
      }
      current = tick(now);
    } else {
      current = resumeScript(program);
      if (current.value instanceof WebRoScreen) current.value.SwapBuffers();
    }
  }
}
