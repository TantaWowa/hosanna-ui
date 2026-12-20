import {diagram} from './helpers.mjs';

const revision = '04b0c0e4157a1d25a23460bbab907538e618e3dd';
const roku = '../hosanna-ui/src/hosanna-bridge-targets/roku';
const solid = '../hosanna-ui/src/hosanna-solid';
const tools = '../hosanna-ui/packages/tools/src';
const clocks = [
  `${roku}/RokuMainLoopRunner.ts`,
  `${roku}/RokuInputClock.ts`,
  '../hosanna-ui/src/hosanna-bridge-core/TimerService.ts',
];

function reviewed(spec) {
  return diagram({
    output: spec.id,
    reviewedBy: 'Codex documentation review against Hosanna UI and Tools',
    lastVerified: '2026-12-19',
    sourceVersion: `hosanna-ui@${revision}; hosanna-ui/packages/tools@${revision}`,
    ...spec,
  });
}

const extensionRevision = 'f964d6d8c8af0dff52a283c65fce4846f965eede';

function hosted(spec) {
  return reviewed({
    category: 'Hosanna SolidJS',
    lastVerified: '2026-12-20',
    sourceVersion: `hosanna-ui@${extensionRevision}; hosanna-ui/packages/tools@${extensionRevision}`,
    ...spec,
  });
}

export const solidAndClockDiagrams = [
  hosted({
    id: 'solid-hosted-builds',
    title: 'One hosted screen, two Roku builds',
    description: 'The same generated TSX and extension bindings feed a regular BrightScript app and a separate Hermes developer build. Both use the same native Task.',
    renderer: 'lanes',
    docs: ['docs/solid-install.md'],
    sources: [
      `${tools}/generation/solid/extensions.ts`, `${tools}/generation/solid/screen.ts`,
      `${tools}/run/hermes/stage.ts`, `${solid}/SolidScreen.ts`, `${roku}/hermes/Task.mts`,
    ],
    lanes: [
      {
        id: 'regular', title: 'BrightScript', lines: ['Regular build', 'SceneGraph 1.3'], role: 'primary',
        steps: [
          {title: 'Generate', lines: ['Check TSX imports and', 'link enabled packages.']},
          {title: 'Build', lines: ['HSC compiles the app', 'and its native Task.']},
          {title: 'Run', lines: ['BrightScript drives', 'the UI and the Task.']},
        ],
      },
      {
        id: 'stage', title: 'Hermes', lines: ['Developer build', 'SceneGraph 2.0'], role: 'secondary',
        steps: [
          {title: 'Reuse the build', lines: ['Start from the regular', 'app and its Task.']},
          {title: 'Stage a copy', lines: ['Bundle the UI and', 'replace the Scene.']},
          {title: 'Run', lines: ['Hermes drives the UI.', 'The Task stays native.']},
        ],
      },
    ],
    notes: ['Install and register extensions once. Choose the package to sideload when you test on Roku.'],
  }),
  hosted({
    id: 'solid-tab-history',
    title: 'The active tab owns the Back press',
    description: 'Coast retains Details while City opens. Switching back reveals Details. Back then pops just that page and restores the Coast poster.',
    renderer: 'sequence',
    docs: ['docs/solid-navigation.md'],
    sources: [`${solid}/controllers.ts`, `${solid}/SolidTabs.ts`, `${solid}/navigation.ts`, `${solid}/host.ts`],
    participants: [
      {id: 'coast', title: 'Coast', subtitle: 'First history', role: 'info'},
      {id: 'tabs', title: 'TabController', subtitle: 'Selected tab', role: 'primary'},
      {id: 'city', title: 'City', subtitle: 'Second history', role: 'success'},
    ],
    messages: [
      {from: 'tabs', to: 'coast', label: 'Open Coast on Low tide'},
      {from: 'coast', to: 'coast', label: 'OK pushes Details'},
      {from: 'tabs', to: 'city', label: 'Open City on Night train'},
      {from: 'tabs', to: 'coast', label: 'Reveal Details'},
      {from: 'coast', to: 'coast', label: 'Back pops Details'},
      {from: 'coast', to: 'tabs', label: 'Back at the root bubbles out', kind: 'return'},
    ],
    notes: ['Moving focus to the tab bar keeps the page visible. Selecting another tab hides it and keeps its history.'],
  }),
  hosted({
    id: 'solid-task-replacement',
    title: 'A new category replaces the pending request',
    description: 'Changing the source detaches the old listener, cancels the old request and dispatches the new one. Only the current request can update Movies.',
    renderer: 'sequence',
    docs: ['docs/solid-tasks.md'],
    sources: [
      `${solid}/tasks.ts`, `${solid}/resources.ts`,
      '../hosanna-ui/src/hosanna-ui/async/AsyncCommandHandler.ts', '../hosanna-ui/src/hosanna-ui/async/AsyncApi.ts',
    ],
    participants: [
      {id: 'screen', title: 'Movies', subtitle: 'TSX screen', role: 'primary'},
      {id: 'resource', title: 'Resource', subtitle: 'Current request', role: 'info'},
      {id: 'worker', title: 'cinema', subtitle: 'Task pool', role: 'success'},
    ],
    messages: [
      {from: 'screen', to: 'resource', label: 'Choose Storm'},
      {from: 'resource', to: 'worker', label: 'Load Storm', kind: 'async'},
      {from: 'screen', to: 'resource', label: 'Choose Premieres'},
      {from: 'resource', to: 'resource', label: 'Detach listener'},
      {from: 'resource', to: 'worker', label: 'Cancel Storm', kind: 'async'},
      {from: 'resource', to: 'worker', label: 'Load Premieres', kind: 'async'},
      {from: 'worker', to: 'resource', label: 'Premieres fails', kind: 'return'},
      {from: 'resource', to: 'screen', label: 'Offer retry', kind: 'return'},
    ],
    notes: ['A running Task may finish after cancellation. Its late result cannot replace the current category.'],
  }),
  reviewed({
    id: 'solid-integration-paths',
    category: 'SolidJS',
    title: 'Where does your Solid component mount?',
    description: 'Standalone generation connects an anchor to an XML Scene. Hosted generation connects a typed component to a SolidScreen inside BaseApp.',
    renderer: 'lanes',
    docs: ['docs/solid.md'],
    sources: [
      `${tools}/generation/solid/project.ts`, `${tools}/generation/solid/screen.ts`,
      `${solid}/SolidScreen.ts`, `${solid}/bindings.ts`, '../hosanna-ui/test/solid-catalog/build.mjs',
    ],
    lanes: [
      {
        id: 'standalone', title: 'Standalone', lines: ['Your app owns', 'the Scene.'], role: 'info',
        steps: [
          {title: 'SDK project', lines: ['Register an anchor', 'in src/index.ts or .tsx.']},
          {title: 'Project generator', lines: ['Emit TypeScript and', 'anchor XML.']},
          {title: 'Your Scene', lines: ['Mount the anchor and', 'bind its fields.']},
        ],
      },
      {
        id: 'hosted', title: 'Hosted', lines: ['BaseApp owns', 'the Scene.'], role: 'primary',
        steps: [
          {title: 'TSX component', lines: ['Point solid-entry at', 'the named export’s file.']},
          {title: 'App generator', lines: ['Emit a typed module', 'for the host to import.']},
          {title: 'SolidScreen', lines: ['Present the component', 'inside a Hosanna view.']},
        ],
      },
    ],
    notes: ['Both paths use HSC to compile the generated TypeScript to BrightScript for SceneGraph 1.3.'],
  }),
  reviewed({
    id: 'solid-standalone-package',
    category: 'SolidJS',
    title: 'From a Roku SDK project to a channel ZIP',
    description: 'The catalog build script combines generated modules, the native Scene, required adapters, a launcher and assets in a sideloadable package.',
    renderer: 'flow',
    docs: ['docs/solid-standalone.md'],
    sources: ['../hosanna-ui/test/solid-catalog/build.mjs', `${tools}/generation/solid/project.ts`],
    stages: [
      {title: 'Read the entry', lines: ['Follow local imports', 'to anchors, descriptors', 'and TSX components.'], role: 'info'},
      {title: 'Generate', lines: ['Write TypeScript,', 'anchor XML and the', 'adapter report.'], role: 'primary'},
      {title: 'Compile', lines: ['HSC compiles the app', 'and adapters into', 'BrightScript.'], role: 'secondary'},
      {title: 'Package', lines: ['Include the Scene,', 'launcher, manifest', 'and assets in the ZIP.'], role: 'success'},
    ],
    notes: [{role: 'warning', text: 'hst generate:solid --project stops after generation. Check the report for unsupported imports before sideloading.'}],
  }),
  reviewed({
    id: 'solid-key-routing',
    category: 'SolidJS',
    title: 'Where an unhandled key goes next',
    description: 'An event travels outward from the focused control through its boundaries and the screen fallback to the surrounding Hosanna view. Handling it stops the flow.',
    renderer: 'flow',
    docs: ['docs/solid-api.md'],
    sources: [`${solid}/navigation.ts`, `${solid}/host.ts`, `${solid}/SolidScreen.ts`],
    stages: [
      {title: 'Focused control', lines: ['Try the key map.', 'Return bubble to', 'let the event pass.'], role: 'primary'},
      {title: 'Focus boundaries', lines: ['Try movement and', 'onUnhandledKey,', 'working outwards.'], role: 'info'},
      {title: 'SolidScreen', lines: ['Call the fallback', 'onKey handler.', 'Pass with false.'], role: 'secondary'},
      {title: 'Hosanna view', lines: ['The surrounding', 'focus chain can', 'handle the event.'], role: 'success'},
    ],
    notes: ['Stop at the first handler that consumes the event. The OK key is named OK in a navigation map and ok in the screen callback.'],
  }),
  reviewed({
    id: 'roku-frame-scheduling',
    category: 'Roku runtimes',
    title: 'What schedules the next frame?',
    description: 'The default timer keeps ticking. The input-driven clock hands work between Main and the Scene. Hermes uses a JavaScript clock for its UI.',
    renderer: 'lanes',
    docs: ['docs/roku-runtimes.md'],
    sources: [...clocks, `${roku}/hermes/FrameClock.mts`, `${roku}/hermes/HosannaHermes.brs.template`],
    lanes: [
      {
        id: 'regular', title: 'Regular', lines: ['BrightScript', 'Default'], role: 'info',
        steps: [
          {title: 'At rest', lines: ['Main keeps a 16 ms', 'timer running.']},
          {title: 'During input', lines: ['Each tick calls the', 'Scene to update the UI.']},
          {title: 'After release', lines: ['Main continues ticking', 'at the same interval.']},
        ],
      },
      {
        id: 'input', title: 'Input-driven', lines: ['BrightScript', 'Opt-in'], role: 'primary',
        steps: [
          {title: 'At rest', lines: ['The Scene can sleep', 'until a deadline.']},
          {title: 'During input', lines: ['The Scene stops its timer.', 'Main drives the burst.']},
          {title: 'After release', lines: ['Main finishes pending', 'frames, then hands back.']},
        ],
      },
      {
        id: 'hermes', title: 'Hermes', lines: ['JavaScript UI', 'Experimental'], role: 'secondary',
        steps: [
          {title: 'At rest', lines: ['The JS clock waits for', 'a deadline or input.']},
          {title: 'During input', lines: ['A key can bring the', 'next update forward.']},
          {title: 'After release', lines: ['Schedule pending work', 'or leave the clock idle.']},
        ],
      },
    ],
  }),
  reviewed({
    id: 'roku-input-clock-handoff',
    category: 'Roku runtimes',
    title: 'One input burst on the input-driven clock',
    description: 'The Scene stops its timer before requesting Main ticks. After the last requested frame the Scene waits for Main to confirm that its timer has stopped, then checks for new work.',
    renderer: 'sequence',
    docs: ['docs/roku-runtimes.md'],
    sources: clocks,
    participants: [
      {id: 'timer', title: 'Scene timer', subtitle: 'Other work', role: 'info'},
      {id: 'clock', title: 'RokuInputClock', subtitle: 'Scene', role: 'primary'},
      {id: 'main', title: 'Main timer', subtitle: 'Input burst', role: 'secondary'},
    ],
    messages: [
      {from: 'clock', to: 'timer', label: 'A key arrives. Stop any active timer.'},
      {from: 'clock', to: 'main', label: 'SetSceneClockActive(true)', kind: 'async'},
      {from: 'main', to: 'clock', label: 'hsMainClock = true on each tick', kind: 'async'},
      {from: 'clock', to: 'clock', label: 'Run hs_app_tick()'},
      {from: 'clock', to: 'main', label: 'No more requested frames. Ask Main to stop.', kind: 'async'},
      {from: 'main', to: 'clock', label: 'Stop confirmed by hsMainClock = false', kind: 'async'},
      {from: 'clock', to: 'timer', label: 'Arm only if work remains.'},
    ],
    notes: ['If a new key arrives while Main is stopping, request Main ticks again after confirmation. With no work left, both timers sleep.'],
  }),
  reviewed({
    id: 'roku-hermes-task',
    category: 'Roku runtimes',
    title: 'How the JavaScript UI gets a Task result',
    description: 'The staged Scene forwards remote events to Hermes. A background request passes through the Scene to the original BrightScript Task. Its result returns to the UI for a SceneGraph update.',
    renderer: 'sequence',
    docs: ['docs/roku-hermes.md'],
    sources: [
      `${tools}/run/hermes/stage.ts`, `${roku}/hermes/HosannaHermes.brs.template`,
      `${roku}/hermes/Task.mts`, `${roku}/hermes/Runtime.mts`, `${roku}/hermes/DirectTree.mts`,
    ],
    participants: [
      {id: 'ui', title: 'Hermes UI', subtitle: 'JavaScript', role: 'primary'},
      {id: 'scene', title: 'Staged Scene', subtitle: 'BrightScript', role: 'info'},
      {id: 'task', title: 'AsyncManagerTask', subtitle: 'Original HSC build', role: 'success'},
    ],
    messages: [
      {from: 'scene', to: 'ui', label: 'Forward key and press state', kind: 'async'},
      {from: 'ui', to: 'scene', label: 'Send a background command', kind: 'async'},
      {from: 'scene', to: 'task', label: 'Route the request to the Task', kind: 'async'},
      {from: 'task', to: 'scene', label: 'Report the result through a field', kind: 'async'},
      {from: 'scene', to: 'ui', label: 'Forward the result to its callback', kind: 'async'},
      {from: 'ui', to: 'ui', label: 'Update the view tree'},
    ],
    notes: ['Only the staged copy uses the JavaScript UI. The Task and its callback names come from the same BrightScript build.'],
  }),
];
