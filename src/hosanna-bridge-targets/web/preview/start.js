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

export async function start(app, mountSimulator) {
  const args = Object.fromEntries(new URLSearchParams(location.search));
  // Vite uses these two host settings to request a build configuration.
  // HST has already resolved and packaged it for the generated channel.
  if (mountSimulator) {
    delete args.env;
    delete args.profile;
  }
  const canvas = document.querySelector('canvas');

  // The channel owns local device subscriptions, including scripts without
  // a SceneGraph screen. Release them on completion, errors and navigation.
  const launch = new AbortController();
  const cancel = () => launch.abort();
  window.addEventListener('pagehide', cancel);
  try {
    const R = await platform(canvas, app, launch.signal, mountSimulator);
    if (!launch.signal.aborted) await run(app, R, args, launch.signal);
  } catch (error) {
    if (!launch.signal.aborted) throw error;
  } finally {
    window.removeEventListener('pagehide', cancel);
    cancel();
  }
}

async function run(app, R, args, signal) {
  const { main } = app.bind(R);
  if (!main) throw Error('Missing Main in source scripts');
  const program = main(R.fromData(args));
  let current = resumeScript(program);
  if (current.value instanceof WebRoScreen) current.value.SwapBuffers();
  let tick, screen;
  while (!current.done) {
    const now = await new Promise(requestAnimationFrame);
    if (signal.aborted) return;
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
