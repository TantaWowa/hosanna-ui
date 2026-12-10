// hs:no-module

import { RokuMainLoopRunner } from './RokuMainLoopRunner';

function hs_runMainLoop(launchArgs: object): void {
  hs_native_roku(`
  if m.__hs_main_loop_runner_initialized <> true
      hs_core_init()
      m.__hs_main_loop_runner_initialized = true
  end if
  `);

  const runner = new RokuMainLoopRunner(launchArgs);
  runner.start();
}
