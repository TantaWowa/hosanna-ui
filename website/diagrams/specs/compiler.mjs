import {diagram} from './helpers.mjs';

const revision = 'c2e9a347a821333c8a324449c4179829bb378dd8';
const starter = '../hosanna-ui/templates/app/platforms/hsconfig-roku.json';
const previousGuide = '../hosanna-ui/website/docs/tools-compiler-internals.md';
const results = '../hosanna-ui/website/docs/tools-compiler-testing.md';

function compiler(page, sources, spec) {
  const doc = `docs/tools-compiler-${page}.md`;
  return diagram({
    category: 'Hosanna Compiler',
    output: spec.id,
    reviewedBy: 'Compiler source, generated output and test record review',
    lastVerified: '2026-12-26',
    sourceVersion: `hosanna-ui@${revision}`,
    docs: [doc],
    sources: [doc, ...sources],
    ...spec,
  });
}

export const compilerDiagrams = [
  compiler('internals', [starter, previousGuide], {
    id: 'compiler-ownership',
    title: 'Which code runs where?',
    description: 'Hosanna Tools prepares a Roku build and runs hsc. The compiler reads TypeScript and emits package inputs. Roku runs the resulting scripts and helpers.',
    renderer: 'lanes',
    lanes: [
      {id: 'build', title: 'Development', lines: ['Build machine'], role: 'info', steps: [
        {title: 'Hosanna Tools', lines: ['Generate app files', 'Select the Roku project']},
        {title: 'Compiler', lines: ['Check the project', 'Translate TypeScript'], role: 'primary'},
        {title: 'Package step', lines: ['Combine scripts, XML,', 'manifest and assets']},
      ]},
      {id: 'device', title: 'Roku', lines: ['Installed channel'], role: 'success', steps: [
        {title: 'SceneGraph', lines: ['Load a component', 'Resolve script imports']},
        {title: 'BrightScript', lines: ['Run module functions', 'Call runtime helpers']},
        {title: 'Device services', lines: ['Render the scene', 'Play media and read input']},
      ]},
      {id: 'debug', title: 'Debugging', lines: ['Development tools'], role: 'secondary', steps: [
        {title: 'Stack frame', lines: ['Bundle name', 'Generated line']},
        {title: 'Matching map', lines: ['Look up the original', 'source position']},
        {title: 'TypeScript', lines: ['Open the input file', 'Edit and rebuild']},
      ]},
    ],
  }),
  compiler('internals', [previousGuide], {
    id: 'compiler-typed-tree',
    title: 'One expression keeps its connection to the source',
    description: 'A return statement contains the unsigned shift. The left operand binds to the parameter n. Both the helper call and the diagnostic refer back to the original expression.',
    renderer: 'hierarchy', cardWidth: 320,
    levels: [
      {items: [{id: 'return', title: 'Return statement', lines: ['return n >>> 1'], role: 'info'}]},
      {items: [{id: 'op', parent: 'return', title: 'Binary expression', lines: ['Operator >>>', 'Source span in math.ts'], role: 'primary'}]},
      {items: [
        {id: 'left', parent: 'op', title: 'Left operand', lines: ['Identifier n', 'Bound to the parameter'], role: 'secondary'},
        {id: 'right', parent: 'op', title: 'Right operand', lines: ['Numeric literal 1', 'Shift by one bit'], role: 'info'},
      ]},
    ],
    notes: ['The emitter selects a helper for >>>. The warning and the map both point to the expression in math.ts.'],
  }),
  compiler('internals', [starter], {
    id: 'compiler-artifacts',
    title: 'What a component loads from the package',
    description: 'For this bundled project the component references the generated bundle plus core, reflection and data scripts. The matching map serves debugging tools.',
    renderer: 'hierarchy', cardWidth: 330,
    levels: [
      {items: [{id: 'xml', title: 'SceneGraph XML', lines: ['Component script imports'], role: 'primary'}]},
      {items: [
        {id: 'app', parent: 'xml', title: 'Application bundle', lines: ['Module getters', 'Translated functions'], role: 'success'},
        {id: 'core', parent: 'xml', title: 'Core runtime', lines: ['hs_bridge_core.brs', 'Shared operations'], role: 'info'},
        {id: 'data', parent: 'xml', title: 'Generated support', lines: ['Reflection and data scripts', 'for this project'], role: 'secondary'},
      ]},
    ],
    notes: ['SceneGraph loads the scripts. Debugging tools read the .brs.map beside the matching .brs.'],
  }),
  compiler('output', [previousGuide], {
    id: 'compiler-module-call',
    title: 'Following probe(7) across two modules',
    description: 'The main module resolves its imported half function through the math module getter, then calls it with seven. The runtime shifts seven right by one to produce three. The caller adds one.',
    renderer: 'sequence',
    participants: [
      {id: 'test', title: 'Caller', subtitle: 'Test entry point', role: 'info'},
      {id: 'main', title: 'main.ts', subtitle: 'probe', role: 'primary'},
      {id: 'math', title: 'math.ts', subtitle: 'half', role: 'secondary'},
      {id: 'core', title: 'Runtime', subtitle: 'BrightScript', role: 'success'},
    ],
    messages: [
      {from: 'test', to: 'main', label: 'probe(7)'},
      {from: 'main', to: 'math', label: 'Get the math module'},
      {from: 'math', to: 'main', label: 'Initialized exports', kind: 'return'},
      {from: 'main', to: 'math', label: 'half(7)'},
      {from: 'math', to: 'core', label: 'hs_unsigned_right_shift(7, 1)'},
      {from: 'core', to: 'math', label: '3', kind: 'return'},
      {from: 'math', to: 'main', label: '3', kind: 'return'},
      {from: 'main', to: 'test', label: '3 + 1 = 4', kind: 'return'},
    ],
  }),
  compiler('output', [previousGuide], {
    id: 'compiler-map-trace',
    title: 'Two locations in the same generated bundle',
    description: 'The module getter at line 9 column 20 maps to main.ts line 4 column 15. The runtime helper at line 45 column 11 maps to math.ts line 2 column 9.',
    renderer: 'lanes',
    lanes: [
      {id: 'call', title: 'Call site', lines: ['source-0.brs'], role: 'info', steps: [
        {title: 'Line 9, column 20', lines: ['Module getter and call']},
        {title: 'source-0.brs.map', lines: ['Look up this segment'], role: 'primary'},
        {title: 'main.ts', lines: ['Line 4, column 15', 'half(n)'], role: 'success'},
      ]},
      {id: 'helper', title: 'Helper call', lines: ['source-0.brs'], role: 'secondary', steps: [
        {title: 'Line 45, column 11', lines: ['Unsigned shift helper']},
        {title: 'source-0.brs.map', lines: ['Look up this segment'], role: 'primary'},
        {title: 'math.ts', lines: ['Line 2, column 9', 'n >>> 1'], role: 'success'},
      ]},
    ],
    notes: ['These are decoded positions from the example build. Lines start at 1 and columns start at 0.'],
  }),
  compiler('output', [results], {
    id: 'compiler-live-capture',
    title: 'A closure and its caller share one mutable value',
    description: 'The outer function stores total in a cell. Each call to add updates the same cell, so both the closure and the outer function see the final ten.',
    renderer: 'flow', columns: 4,
    stages: [
      {title: 'Create', lines: ['total starts at 7', 'Capture its cell'], role: 'info'},
      {title: 'add(1)', lines: ['Read 7', 'Write and return 8'], role: 'primary'},
      {title: 'add(2)', lines: ['Read 8', 'Write and return 10'], role: 'secondary'},
      {title: 'Read total', lines: ['The caller sees 10', 'Result [8, 10, 10]'], role: 'success'},
    ],
  }),
  compiler('language', ['docs/javascript-runtime-limitations.md'], {
    id: 'compiler-value-states',
    title: 'Preserving the difference between missing and cleared',
    description: 'An explicit tag distinguishes a missing update, a request to clear the title and a supplied title. The receiver branches on the tag even when the payload is absent.',
    renderer: 'lanes',
    lanes: [
      {id: 'missing', title: 'No update', lines: ['Field omitted'], role: 'info', steps: [
        {title: 'Producer', lines: ['No title in this patch']},
        {title: 'Tag', lines: ['kind = "keep"']},
        {title: 'Receiver', lines: ['Keep the current title']},
      ]},
      {id: 'clear', title: 'Clear', lines: ['Explicit removal'], role: 'warning', steps: [
        {title: 'Producer', lines: ['Remove the title']},
        {title: 'Tag', lines: ['kind = "clear"']},
        {title: 'Receiver', lines: ['Remove the old title']},
      ]},
      {id: 'set', title: 'Replace', lines: ['Value supplied'], role: 'success', steps: [
        {title: 'Producer', lines: ['Supply a title']},
        {title: 'Tag and value', lines: ['kind = "set"', 'value = "Pilot"']},
        {title: 'Receiver', lines: ['Show Pilot']},
      ]},
    ],
  }),
  compiler('language', ['docs/javascript-runtime-async-await.md'], {
    id: 'compiler-task-boundary',
    title: 'An await yields locally. A Task moves the work.',
    description: 'An await schedules the continuation in the same interpreter. A Task receives a request, does work in another interpreter, and returns data to the scene.',
    renderer: 'lanes',
    lanes: [
      {id: 'await', title: 'Local await', lines: ['One interpreter'], role: 'primary', steps: [
        {title: 'Start on the scene', lines: ['Run until await']},
        {title: 'Yield', lines: ['Schedule a continuation', 'after settlement']},
        {title: 'Resume on scene', lines: ['Synchronous work here', 'can still block rendering']},
      ]},
      {id: 'task', title: 'Task request', lines: ['Two interpreters'], role: 'success', steps: [
        {title: 'Scene', lines: ['Send request data']},
        {title: 'Task', lines: ['Do the expensive work', 'Return result data']},
        {title: 'Scene', lines: ['Check the request ID', 'Apply current results']},
      ]},
    ],
  }),
  compiler('incremental', [results, starter], {
    id: 'compiler-cache-paths',
    title: 'How much work survives an edit?',
    description: 'An unchanged project can skip a build. A local body edit can reuse unaffected modules. A changed dependency can require a full pass.',
    renderer: 'lanes',
    lanes: [
      {id: 'same', title: 'No change', lines: ['Same project'], role: 'success', steps: [
        {title: 'Check inputs', lines: ['Compare the build hash']},
        {title: 'Match', lines: ['Skip compilation']},
        {title: 'Use prior output', lines: ['Existing package files'], role: 'success'},
      ]},
      {id: 'body', title: 'Body edit', lines: ['Stable signature'], role: 'primary', steps: [
        {title: 'Check declarations', lines: ['Validate dependencies']},
        {title: 'Reuse safe modules', lines: ['Emit changed bodies', 'and affected callers']},
        {title: 'Assemble output', lines: ['Refresh changed maps', 'and component imports'], role: 'success'},
      ]},
      {id: 'full', title: 'Wider change', lines: ['New shared input'], role: 'warning', steps: [
        {title: 'Invalidate reuse', lines: ['A prior assumption fails']},
        {title: 'Rebuild', lines: ['Analyze and emit again']},
        {title: 'Record success', lines: ['Save new output paths', 'and cache metadata'], role: 'success'},
      ]},
    ],
  }),
  compiler('testing', [results], {
    id: 'compiler-checks',
    title: 'How can a successful build still fail a test?',
    description: 'Different assertions check the compiler process and diagnostics, generated files and maps, and the actual return value of the generated BrightScript.',
    renderer: 'lanes',
    lanes: [
      {id: 'process', title: 'Process', lines: ['Compiler CLI'], role: 'info', steps: [
        {title: 'Compile the input', lines: ['n >>> 1']},
        {title: 'Inspect diagnostics', lines: ['HS-1119 at the shift', 'Successful exit']},
        {title: 'Catch a regression', lines: ['Warns at the wrong span'], role: 'danger'},
      ]},
      {id: 'artifacts', title: 'Files', lines: ['Package tree'], role: 'primary', steps: [
        {title: 'Read the XML', lines: ['Find the bundle URI']},
        {title: 'Inspect script and map', lines: ['Find the helper call', 'Resolve the source']},
        {title: 'Catch a regression', lines: ['Map points to the caller'], role: 'danger'},
      ]},
      {id: 'runtime', title: 'Execution', lines: ['BrightScript'], role: 'secondary', steps: [
        {title: 'Load the scripts', lines: ['Start the engine']},
        {title: 'Call probe(7)', lines: ['Expect 3', 'Check normal termination']},
        {title: 'Catch a regression', lines: ['Returns the wrong value'], role: 'danger'},
      ]},
    ],
  }),
  compiler('testing', [results], {
    id: 'compiler-repair',
    title: 'One project, seven compiler invocations',
    description: 'The initial build returns nine. The runner compares an incremental edit, a failure and a repair against three separate builds with empty caches.',
    renderer: 'lanes',
    lanes: [
      {id: 'warm', title: 'After edits', lines: ['Start from 9'], role: 'primary', steps: [
        {title: 'Edit', lines: ['Reuse two modules', 'Return 11'], role: 'success'},
        {title: 'Break', lines: ['Report TS2322', 'No generated files'], role: 'danger'},
        {title: 'Repair', lines: ['Return 7'], role: 'success'},
      ]},
      {id: 'control', title: 'Clean builds', lines: ['Fresh each time'], role: 'info', steps: [
        {title: 'Edited source', lines: ['Empty cache', 'Return 11']},
        {title: 'Broken source', lines: ['Empty cache', 'Same error and no files']},
        {title: 'Repaired source', lines: ['Empty cache', 'Return 7']},
      ]},
    ],
    notes: ['Compare each column separately. The initial build plus three pairs gives seven invocations.'],
  }),
  compiler('test-speed', [results], {
    id: 'compiler-virtual-test',
    title: 'Inside a BrightScript execution test',
    description: 'A Vitest worker supplies virtual input files to the compiler, stages the generated scripts, runs the engine locally and checks the result and exit reason.',
    renderer: 'sequence',
    participants: [
      {id: 'case', title: 'Vitest', subtitle: 'One scenario', role: 'primary'},
      {id: 'compiler', title: 'Compiler', subtitle: 'Virtual project', role: 'secondary'},
      {id: 'runner', title: 'Test runner', subtitle: 'Payload', role: 'info'},
      {id: 'engine', title: 'brs-engine', subtitle: 'Same process', role: 'success'},
    ],
    messages: [
      {from: 'case', to: 'compiler', label: 'TypeScript and test files'},
      {from: 'compiler', to: 'case', label: 'Diagnostics and output', kind: 'return'},
      {from: 'case', to: 'runner', label: 'Generated scripts and runtime'},
      {from: 'runner', to: 'engine', label: 'Execute the payload'},
      {from: 'engine', to: 'runner', label: 'Messages and exit', kind: 'return'},
      {from: 'runner', to: 'case', label: 'Check the result and report any failure', kind: 'return'},
    ],
  }),
  compiler('test-speed', [results], {
    id: 'compiler-test-reuse',
    title: 'What can the next test reuse?',
    description: 'Compatible virtual builds can reuse parsed standard libraries. They must parse fixture code again, resolve its imports and check the new result.',
    renderer: 'lanes',
    lanes: [
      {id: 'stable', title: 'Shared input', lines: ['Same settings'], role: 'success', steps: [
        {title: 'First test', lines: ['Parse standard libraries']},
        {title: 'Check the key', lines: ['Same root and options', 'Reuse allowed']},
        {title: 'Second test', lines: ['Reuse library trees', 'where permitted']},
      ]},
      {id: 'changed', title: 'Fixture', lines: ['Same file name'], role: 'warning', steps: [
        {title: 'First test', lines: ['Import resolves']},
        {title: 'Change the project', lines: ['Remove a dependency', 'Keep the import']},
        {title: 'Second test', lines: ['Parse the fixture again', 'Report the missing file']},
      ]},
    ],
  }),
];
