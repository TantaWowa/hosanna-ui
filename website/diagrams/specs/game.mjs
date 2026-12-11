import {diagram, publicFrameworkRevision} from './helpers.mjs';

const gameSource = '../games/hosanna-ui/src/hosanna-game';
const sampleSource = '../hosanna-ui-game-samples/src/hosanna-game-examples';
const gameSourceVersion =
  `games/hosanna-ui@fc15750e54; hosanna-ui-game-samples@7399225fe1; hosanna-ui/packages/tools@${publicFrameworkRevision}`;

const runtimeDocs = [
  'docs/hosanna-game/runtime-frame-loop.md',
  'docs/hosanna-game/level-scene-frame-hooks.md',
  'docs/hosanna-game/architecture-scenes-and-frame-loop.md',
  'docs/hosanna-game/layers-overview.md',
  'docs/hosanna-game/performance-covenant.md',
];

const sceneStackDocs = [
  'docs/hosanna-game/game-and-scene-stack.md',
  'docs/hosanna-game/architecture-scenes-and-frame-loop.md',
];

const levelLifecycleDocs = [
  'docs/hosanna-game/level-scene-lifecycle.md',
  'docs/hosanna-game/architecture-scenes-and-frame-loop.md',
];

const rendererDocs = [
  'docs/hosanna-game/layers-overview.md',
  'docs/hosanna-game/worlds-layers-and-camera.md',
];

const tileSelectionDocs = [
  'docs/hosanna-game/layers-overview.md',
  'docs/hosanna-game/layers-dynamic-tile.md',
  'docs/hosanna-game/world-builder-and-level-loading.md',
];

const tiledPipelineDocs = [
  'docs/hosanna-game/tiled-map-requirements.md',
  'docs/hosanna-game/tiled-levels-and-world-builder.md',
  'docs/hosanna-game/world-builder-and-level-loading.md',
];

const controllerDocs = [
  'docs/hosanna-game/input-and-controller-pairing.md',
  'docs/hosanna-game/controller-pairing.md',
  'docs/hosanna-game/controller-pairing-scenes-and-presentation.md',
];

export const gameDiagrams = [
  diagram({
    id: 'game-runtime-frame-loop',
    output: 'game-runtime-frame-loop',
    title: 'Host tick to presented frame',
    description:
      'Services receive every raw host delta; only an accepted gameplay frame drains input, updates the active Hs2d scenes, renders, presents, and samples gated telemetry.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'flow',
    docs: runtimeDocs,
    sources: [
      ...runtimeDocs,
      `${gameSource}/runtime/GameRuntime.ts`,
      `${gameSource}/hosanna2d/game/Hs2dGame.ts`,
      `${gameSource}/hosanna2d/game/Hs2dLevelScene.ts`,
    ],
    stages: [
      {
        title: 'Host tick',
        lines: ['tick(raw delta)', 'one platform callback'],
        role: 'info',
      },
      {
        title: 'Engine services',
        lines: ['system service', 'timer service', 'audio manager'],
        role: 'secondary',
      },
      {
        title: 'Frame throttle',
        lines: ['60 FPS: accept delta', '30 FPS: accumulate', 'not ready: return false'],
        role: 'warning',
      },
      {
        title: 'Input boundary',
        lines: ['adapter tick + drain', 'runtime debug input', 'optional host handler'],
        role: 'primary',
      },
      {
        title: 'Controller update',
        lines: ['handled: skip update', 'otherwise update stack', 'render still follows'],
        role: 'primary',
      },
      {
        title: 'Ready level hooks',
        lines: ['input → game rules', 'sprite sync → particles', 'stats are telemetry-only'],
        role: 'success',
      },
      {
        title: 'Render',
        lines: ['re-read controller', 'scenes bottom → top', 'world renders layers'],
        role: 'neutral',
      },
      {
        title: 'Present',
        lines: ['dev collider overlay', 'Present or SwapBuffers', 'telemetry stats if enabled'],
        role: 'success',
      },
    ],
    notes: [
      {
        role: 'warning',
        text: [
          'A throttled tick still advances system, timer, and audio services.',
          'It does not drain input, update, render, present, or sample gameplay telemetry.',
        ],
      },
      {
        role: 'info',
        text: [
          'Runtime or host input may skip controller update, but rendering still runs.',
          'A controller installed during update can render in the same accepted frame.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-scene-stack',
    output: 'game-scene-stack',
    title: 'Scene stack update and render boundaries',
    description:
      'Hs2dGame updates from the highest pausing boundary to the top of the stack, while rendering every retained scene from bottom to top.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'matrix',
    docs: sceneStackDocs,
    sources: [
      ...sceneStackDocs,
      `${gameSource}/hosanna2d/game/Hs2dGame.ts`,
      `${gameSource}/hosanna2d/game/Hs2dScene.ts`,
      `${gameSource}/hosanna2d/game/Hs2dOverlayScene.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterPauseScene.ts`,
    ],
    columns: [
      {title: 'Update boundary'},
      {title: 'Render order'},
      {title: 'Lifetime'},
    ],
    labelWidth: 238,
    rowHeight: 94,
    rows: [
      {
        title: 'Level only',
        lines: ['[level]'],
        cells: [
          {lines: ['level'], role: 'primary'},
          {lines: ['level'], role: 'success'},
          {lines: ['root scene'], role: 'neutral'},
        ],
      },
      {
        title: 'Pausing overlay',
        lines: ['[level, pause]'],
        cells: [
          {lines: ['pause only'], role: 'warning'},
          {lines: ['level → pause'], role: 'success'},
          {lines: ['level retained'], role: 'info'},
        ],
      },
      {
        title: 'Live overlay',
        lines: ['[level, scoreboard]'],
        cells: [
          {lines: ['level → overlay'], role: 'primary'},
          {lines: ['level → overlay'], role: 'success'},
          {lines: ['pauseBelow: false'], role: 'info'},
        ],
      },
      {
        title: 'Mutation in update',
        lines: ['push or pop'],
        cells: [
          {lines: ['captured count', 'new push waits'], role: 'warning'},
          {lines: ['current stack', 'bottom → top'], role: 'success'},
          {lines: ['removed scene', 'exits + disposes'], role: 'danger'},
        ],
      },
    ],
    notes: [
      {
        role: 'info',
        text: [
          'replaceScene exits and disposes the whole stack before entering a new root.',
          'pushScene enters a new top; popScene exits and disposes only the current top.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-level-scene-lifecycle',
    output: 'game-level-scene-lifecycle',
    title: 'Level scene loading, restart, and exit',
    description:
      'Hs2dLevelScene stays in loading until its assets and world are ready, then reuses that retained world across ready frames and state-only restarts.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'lanes',
    docs: levelLifecycleDocs,
    sources: [
      ...levelLifecycleDocs,
      `${gameSource}/hosanna2d/game/Hs2dLevelScene.ts`,
      `${gameSource}/hosanna2d/game/Hs2dGame.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterLevelScene.ts`,
      `${sampleSource}/hosanario/HosanarioLevelScene.ts`,
    ],
    laneHeight: 142,
    lanes: [
      {
        id: 'loading',
        title: 'Loading',
        role: 'warning',
        steps: [
          {title: 'Loading input', lines: ['onLoadingUpdate']},
          {title: 'Asset gate', lines: ['poll or stay loading']},
          {title: 'Build world', lines: ['undefined: retry']},
          {title: 'Become ready', lines: ['assign world + HUD', 'onWorldReady'], role: 'success'},
        ],
      },
      {
        id: 'ready',
        title: 'Ready frame',
        role: 'success',
        steps: [
          {title: 'Input + rules', lines: ['handleInputs', 'onUpdate']},
          {title: 'Synchronize', lines: ['sprites + particles']},
          {title: 'Render', lines: ['onRender', 'world.render']},
          {title: 'Retain', lines: ['world + pools', 'next frame']},
        ],
      },
      {
        id: 'restart',
        title: 'Restart',
        role: 'info',
        steps: [
          {title: 'Pause action', lines: ['pop overlay']},
          {title: 'Reset state', lines: ['logic + camera', 'pools + counters']},
          {title: 'Resynchronize', lines: ['reuse render slots']},
          {title: 'Ready again', lines: ['no rebuild by default'], role: 'success'},
        ],
      },
      {
        id: 'exit',
        title: 'Exit',
        role: 'danger',
        steps: [
          {title: 'Stack change', lines: ['pop or replace']},
          {title: 'Scene exit', lines: ['onExit']},
          {title: 'Dispose', lines: ['world + cache', 'owned resources']},
          {title: 'Gone', lines: ['new root or host']},
        ],
      },
    ],
    bridges: [
      {
        fromLane: 'loading',
        toLane: 'ready',
        afterStep: 3,
        label: 'same accepted frame',
        role: 'success',
      },
    ],
    notes: [
      {
        role: 'warning',
        text: [
          'A pause overlay freezes updates below it; it does not replace or rebuild the level.',
          'restartLevel and disposal are override responsibilities, not automatic universal rebuild steps.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-render-frame-pipeline',
    output: 'game-render-frame-pipeline',
    title: 'Prepare, render, clear, compose',
    description:
      'GameSceneRenderer prepares retained layers for the current camera, renders their backing resources, conditionally clears the target, and composes in insertion order.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'flow',
    docs: rendererDocs,
    sources: [
      ...rendererDocs,
      `${gameSource}/scene/GameSceneRenderer.ts`,
      `${gameSource}/hosanna2d/Hs2dWorld.ts`,
      `${gameSource}/hosanna2d/game/Hs2dLevelScene.ts`,
    ],
    columns: 4,
    stages: [
      {
        title: 'Prepare if needed',
        lines: ['not prepared, or', 'camera values changed'],
        role: 'info',
      },
      {
        title: 'Update layers',
        lines: ['layer.update(camera)', 'once in insertion order'],
        role: 'primary',
      },
      {
        title: 'Render layers',
        lines: ['layer.render()', 'refresh retained targets'],
        role: 'secondary',
      },
      {
        title: 'Clear target',
        lines: ['only when enabled', 'and first layer', 'does not own clear'],
        role: 'warning',
      },
      {
        title: 'Compose layers',
        lines: ['layer.compose(screen)', 'in insertion order'],
        role: 'success',
      },
      {
        title: 'End frame',
        lines: ['mark unprepared', 'next camera may differ'],
        role: 'neutral',
      },
    ],
    notes: [
      {
        role: 'info',
        text: [
          'Hs2dWorld normally prepares layers during update.',
          'Hs2dLevelScene may defer sprite-layer preparation until render so logical sprite sync happens first.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-tile-renderer-selection',
    output: 'game-tile-renderer-selection',
    title: 'Choose a tile renderer',
    description:
      'Builder modes select dynamic sprite pools, static surfaces, or cached chunks; a dynamic ring surface is a separate manual-world choice.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'matrix',
    docs: tileSelectionDocs,
    sources: [
      ...tileSelectionDocs,
      `${gameSource}/hosanna2d/Hs2dWorldBuilder.ts`,
      `${gameSource}/hosanna2d/Hs2dWorld.ts`,
      `${gameSource}/hosanna2d/Hs2dTileLayer.ts`,
      `${gameSource}/hosanna2d/Hs2dRingTileLayer.ts`,
      `${gameSource}/hosanna2d/Hs2dStaticTileLayer.ts`,
      `${gameSource}/hosanna2d/Hs2dChunkedTileLayer.ts`,
      `${sampleSource}/diagnostics/H2dTilemapModeDemoController.ts`,
    ],
    columns: [
      {title: 'World builder'},
      {title: 'Manual world'},
      {title: 'Best fit'},
    ],
    labelWidth: 224,
    rowHeight: 96,
    rows: [
      {
        title: 'auto',
        lines: ['Tiled default'],
        cells: [
          {lines: ['pool > 4096:', 'cached chunks', 'else sprite pool'], role: 'primary'},
          {lines: ['not a manual', 'selection mode'], role: 'neutral'},
          {lines: ['portable default', 'across zoom'], role: 'success'},
        ],
      },
      {
        title: 'dynamic',
        lines: ['visible window'],
        cells: [
          {lines: ['Hs2dTileLayer', 'sprite pool'], role: 'primary'},
          {lines: ['sprite pool', 'by default'], role: 'primary'},
          {lines: ['bounded visible', 'tile count'], role: 'success'},
        ],
      },
      {
        title: 'ring surface',
        lines: ['dynamic variant'],
        cells: [
          {lines: ['never selected', 'by builder'], role: 'warning'},
          {lines: ['renderMode:', 'ring-surface'], role: 'secondary'},
          {lines: ['scrolling field', 'row/column repaint'], role: 'success'},
        ],
      },
      {
        title: 'static',
        lines: ['whole map'],
        cells: [
          {lines: ['one world', 'surface'], role: 'info'},
          {lines: ['one world', 'surface'], role: 'info'},
          {lines: ['small map', 'within guard'], role: 'success'},
        ],
      },
      {
        title: 'cached',
        lines: ['chunk surfaces'],
        cells: [
          {lines: ['explicit or', 'auto fallback'], role: 'secondary'},
          {lines: ['explicit chunks'], role: 'secondary'},
          {lines: ['large static', 'or sparse map'], role: 'success'},
        ],
      },
    ],
    notes: [
      {
        role: 'info',
        text: [
          'Builder precedence: code tileLayerModes override, then Tiled hs2d:mode, then auto.',
          'Auto estimates the minimum-scale visible pool plus padding; it never chooses a ring surface.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-tiled-world-pipeline',
    output: 'game-tiled-world-pipeline',
    title: 'Tiled map to retained Hs2d world',
    description:
      'A prepared Tiled map is loaded once, paired with ready bitmap assets, and converted in file order into retained layers, entity groups, decor, and data-only zones.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'flow',
    docs: tiledPipelineDocs,
    sources: [
      ...tiledPipelineDocs,
      '../hosanna-ui/packages/tools/src/support-tools/tiled-prep.ts',
      `${gameSource}/hosanna2d/level/Hs2dTiledLevel.ts`,
      `${gameSource}/hosanna2d/level/Hs2dLevelLoader.ts`,
      `${gameSource}/hosanna2d/level/Hs2dLevelManager.ts`,
      `${gameSource}/hosanna2d/game/Hs2dAssetGate.ts`,
      `${gameSource}/hosanna2d/Hs2dWorldBuilder.ts`,
    ],
    stages: [
      {
        title: 'Author in Tiled',
        lines: ['finite orthogonal map', 'stable layer names'],
        role: 'info',
      },
      {
        title: 'Prepare',
        lines: ['hst game:prep-level', 'normalize or reject'],
        role: 'primary',
      },
      {
        title: 'Resolve bundle',
        lines: ['wait / fail / ready', 'manifest path or fallback'],
        role: 'secondary',
      },
      {
        title: 'Load level',
        lines: ['prepared JSON', 'manager + loader cache'],
        role: 'neutral',
      },
      {
        title: 'Gate bitmaps',
        lines: ['register short names', 'poll until ready'],
        role: 'warning',
      },
      {
        title: 'Build in file order',
        lines: ['image + tile layers', 'object groups'],
        role: 'primary',
      },
      {
        title: 'Retain outputs',
        lines: ['world + layer refs', 'groups + sprites', 'unbound diagnostics'],
        role: 'success',
      },
      {
        title: 'Run frames',
        lines: ['update scene-owned model', 'sync retained objects'],
        role: 'success',
      },
    ],
    notes: [
      {
        role: 'info',
        text: [
          'Image layers become sky or parallax; tile layers use the renderer-selection policy.',
          'Decor and bound entities become retained groups; zones and unknown roles remain data-only.',
        ],
      },
      {
        role: 'warning',
        text: 'Copy authored object data during setup. Do not rescan raw Tiled arrays in the frame loop.',
      },
    ],
  }),
  diagram({
    id: 'game-collision-frame',
    output: 'game-collision-frame',
    title: 'Collision work belongs in update',
    description:
      'Gameplay updates logical state, synchronizes native collider positions before checks, resolves bounded hits, then synchronizes retained render state without mutating rules during render.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'lanes',
    docs: ['docs/hosanna-game/collisions.md'],
    sources: [
      'docs/hosanna-game/collisions.md',
      `${gameSource}/collision/GameCollisionSystem.ts`,
      `${gameSource}/collision/GameCollisionManager.ts`,
      `${gameSource}/hosanna2d/Hs2dCollisionBridge.ts`,
      `${gameSource}/hosanna2d/Hs2dSprite.ts`,
      `${gameSource}/hosanna2d/Hs2dSpritePool.ts`,
      `${gameSource}/runtime/GameRuntime.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterLevelScene.ts`,
    ],
    laneHeight: 138,
    lanes: [
      {
        id: 'logic',
        title: 'Logical state',
        role: 'primary',
        steps: [
          {title: 'Input', lines: ['movement + actions']},
          {title: 'Game rules', lines: ['advance entities']},
          {title: 'Map probes', lines: ['tiles + broad phase']},
          {title: 'Resolve', lines: ['damage + events'], role: 'success'},
        ],
      },
      {
        id: 'native',
        title: 'Native collision',
        role: 'warning',
        steps: [
          {title: 'Sync colliders', lines: ['position + flags', 'typed data']},
          {title: 'Check', lines: ['checkFirst normally', 'check for all hits']},
          {title: 'Hit?', lines: ['apply or continue']},
          {title: 'Disable inactive', lines: ['hide + park'], role: 'success'},
        ],
      },
      {
        id: 'render',
        title: 'Render state',
        role: 'success',
        steps: [
          {title: 'Final sync', lines: ['frame + visibility']},
          {title: 'Effects', lines: ['particles + text']},
          {title: 'World render', lines: ['compose retained state']},
          {title: 'Present', lines: ['no game rules']},
        ],
      },
      {
        id: 'debug',
        title: 'Dev observation',
        role: 'info',
        steps: [
          {title: 'Toggle', lines: ['runtime input']},
          {title: 'Post-render', lines: ['collider overlay']},
          {title: 'Inspect', lines: ['shape alignment']},
          {title: 'Observe only', lines: ['never resolve hits']},
        ],
      },
    ],
    bridges: [
      {
        fromLane: 'logic',
        toLane: 'native',
        afterStep: 1,
        label: 'before checks',
        role: 'warning',
      },
      {
        fromLane: 'native',
        toLane: 'render',
        afterStep: 2,
        label: 'resolved state',
        role: 'success',
      },
    ],
    notes: [
      {
        role: 'warning',
        text: [
          'Use direct map or math probes when registering every tile as a sprite would be wasteful.',
          'Ordinary Hs2d sprite registrations may not supply geometry to the global debug overlay.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-asset-readiness-lifecycle',
    output: 'game-asset-readiness-lifecycle',
    title: 'Bundle manifest to ready bitmap world',
    description:
      'The bundle manager resolves stable manifest keys, the asset gate tracks short engine names, and the bitmap cache retries missing URIs before the world is built.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'flow',
    docs: [
      'docs/hosanna-game/assets-and-asset-bundles.md',
      'docs/hosanna-game/asset-gates-and-bitmap-cache.md',
    ],
    sources: [
      'docs/hosanna-game/assets-and-asset-bundles.md',
      'docs/hosanna-game/asset-gates-and-bitmap-cache.md',
      `${gameSource}/assets/GameAssetBundleManager.ts`,
      `${gameSource}/assets/GameAssetBundleTypes.ts`,
      `${gameSource}/assets/GameBitmapCache.ts`,
      `${gameSource}/hosanna2d/game/Hs2dAssetGate.ts`,
      `${gameSource}/hosanna2d/game/Hs2dLevelScene.ts`,
      `${sampleSource}/assetBundles.ts`,
    ],
    stages: [
      {
        title: 'Bundle descriptor',
        lines: ['stable bundle ID', 'namespaced keys'],
        role: 'info',
      },
      {
        title: 'Ensure bundle',
        lines: ['cached descriptor', 'fetch + ensure assets'],
        role: 'primary',
      },
      {
        title: 'Bundle state',
        lines: ['loading: wait', 'failed: report', 'ready: continue'],
        role: 'warning',
      },
      {
        title: 'Resolve URI',
        lines: ['ready manifest path', 'or package fallback'],
        role: 'secondary',
      },
      {
        title: 'Register gate',
        lines: ['short asset name', 'name → resolved URI'],
        role: 'primary',
      },
      {
        title: 'Poll cache',
        lines: ['retry missing names', 'dedupe by URI'],
        role: 'warning',
      },
      {
        title: 'Build retained world',
        lines: ['require ready bitmaps', 'layers + sprite pools'],
        role: 'success',
      },
      {
        title: 'Reuse or dispose',
        lines: ['restart: retain cache', 'exit: release safely'],
        role: 'neutral',
      },
    ],
    notes: [
      {
        role: 'info',
        text: [
          'Manifest key, fallback URI, and asset-gate name are different identifiers.',
          'Dispose the cache only after no live world, surface, layer, or pool needs its bitmaps.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-fixed-pool-lifecycle',
    output: 'game-fixed-pool-lifecycle',
    title: 'Fixed logical slots, reused render slots',
    description:
      'Hs2dEntityPool activates and deactivates preallocated logical slots while matching Hs2dSpritePool entries are synchronized, hidden, and reused without frame-time allocation.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'flow',
    docs: [
      'docs/hosanna-game/sprites-and-sprite-pools.md',
      'docs/hosanna-game/performance-covenant.md',
    ],
    sources: [
      'docs/hosanna-game/sprites-and-sprite-pools.md',
      'docs/hosanna-game/performance-covenant.md',
      `${gameSource}/core/Hs2dEntityPool.ts`,
      `${gameSource}/hosanna2d/Hs2dSpritePool.ts`,
      `${gameSource}/hosanna2d/Hs2dSpriteLayer.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterGameLogic.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterLevelScene.ts`,
    ],
    stages: [
      {
        title: 'Allocate once',
        lines: ['create capacity slots', 'active = false', 'sprites hidden'],
        role: 'info',
      },
      {
        title: 'Activate',
        lines: ['scan inactive slot', 'initialize in place'],
        role: 'primary',
      },
      {
        title: 'Pool full?',
        lines: ['drop or defer', 'or reuse oldest', 'by explicit policy'],
        role: 'warning',
      },
      {
        title: 'Update active slots',
        lines: ['flat retained loop', 'skip inactive entries'],
        role: 'primary',
      },
      {
        title: 'Synchronize sprite',
        lines: ['same stable index', 'position + frame + data'],
        role: 'success',
      },
      {
        title: 'Deactivate',
        lines: ['active = false', 'park sprite', 'disable collision'],
        role: 'danger',
      },
      {
        title: 'Reuse',
        lines: ['next activation', 'same logical + render slot'],
        role: 'success',
      },
    ],
    notes: [
      {
        role: 'warning',
        text: [
          'Transient release belongs to Hs2dEntityPool.activate/deactivate.',
          'Hs2dSpritePool.acquire(id) keeps its ID mapping and has no matching release API.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-controller-pairing-flow',
    output: 'game-controller-pairing-flow',
    title: 'Pair, assign, remap, play, present',
    description:
      'A controller transport claims a connection slot, the player picker commits game-player assignments, the runtime adapter remaps normalized input, and presentation state returns to the client.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'sequence',
    docs: controllerDocs,
    sources: [
      ...controllerDocs,
      `${gameSource}/control/Hs2dControlProtocol.ts`,
      `${gameSource}/control/Hs2dControlInputManager.ts`,
      `${gameSource}/control/PairedControlsInputAdapter.ts`,
      `${gameSource}/control/Hs2dControlPlayerPickerScene.ts`,
      `${gameSource}/control/Hs2dControllerPresentation.ts`,
      `${gameSource}/control/Hs2dControllerPresentationHelpers.ts`,
      `${gameSource}/input/GameInputAdapterManager.ts`,
    ],
    participants: [
      {id: 'client', title: 'Client', subtitle: 'phone / web', role: 'info'},
      {id: 'server', title: 'Server', subtitle: 'HTTP + WebSocket', role: 'neutral'},
      {id: 'manager', title: 'Input manager', subtitle: 'slots + queue', role: 'primary'},
      {id: 'routing', title: 'Routing', subtitle: 'pick + remap', role: 'warning'},
      {id: 'game', title: 'Game', subtitle: 'player input', role: 'success'},
      {id: 'presentation', title: 'Presentation', subtitle: 'layout + state', role: 'secondary'},
    ],
    messages: [
      {from: 'client', to: 'server', label: 'hello(device, requested slot)'},
      {from: 'server', to: 'manager', label: 'drain connection event'},
      {from: 'manager', to: 'manager', label: 'reconnect, open slot, or full?'},
      {from: 'manager', to: 'server', label: 'paired(slot) or rejected', kind: 'return'},
      {from: 'server', to: 'client', label: 'pairing response', kind: 'return'},
      {from: 'client', to: 'server', label: 'input(control, phase)', kind: 'async'},
      {from: 'server', to: 'manager', label: 'drain input event'},
      {from: 'manager', to: 'routing', label: 'normalized input + raw slot'},
      {from: 'routing', to: 'manager', label: 'commit player assignments'},
      {from: 'routing', to: 'game', label: 'remapped playerIndex or drop'},
      {from: 'game', to: 'presentation', label: 'live game state'},
      {from: 'presentation', to: 'manager', label: 'publish presentation', kind: 'async'},
      {from: 'manager', to: 'server', label: 'presentation payload', kind: 'async'},
      {from: 'server', to: 'client', label: 'controller UI + values', kind: 'async'},
    ],
    notes: [
      {
        role: 'info',
        text: [
          'During selection, paired input keeps its raw controller slot.',
          'After assignments exist, unclaimed slots are dropped and claimed slots map to game-player indices.',
        ],
      },
      {
        role: 'warning',
        text: 'Disconnect preserves a slot for reconnection; leave removes it, and resetPairings rotates the session.',
      },
    ],
  }),
  diagram({
    id: 'game-store-fulfillment',
    output: 'game-store-fulfillment',
    title: 'Store fulfillment and persistence order',
    description:
      'Store transactions are matched to packages, deduplicated by a persistent ledger, applied through validated grants, and marked processed only after grant persistence completes.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'flow',
    docs: [
      'docs/hosanna-game/settings-and-store-fulfillment.md',
      'docs/hosanna-game/items-inventory-and-persistence.md',
    ],
    sources: [
      'docs/hosanna-game/settings-and-store-fulfillment.md',
      'docs/hosanna-game/items-inventory-and-persistence.md',
      `${gameSource}/store/Hs2dStoreService.ts`,
      `${gameSource}/store/Hs2dStoreFulfillment.ts`,
      `${gameSource}/store/Hs2dStoreTypes.ts`,
      `${gameSource}/store/Hs2dGameInventoryGrantHandler.ts`,
      `${gameSource}/items/GameInventory.ts`,
      `${sampleSource}/GameInventoryPersistence.ts`,
    ],
    stages: [
      {
        title: 'Purchase or restore',
        lines: ['provider returns', 'transaction list'],
        role: 'info',
      },
      {
        title: 'Match package',
        lines: ['product ID → config', 'unknown: skip'],
        role: 'primary',
      },
      {
        title: 'Deduplicate',
        lines: ['processed ID: skip', 'restored consumable: skip'],
        role: 'warning',
      },
      {
        title: 'Scale grants',
        lines: ['quantity ≥ 1', 'entitlement vs external'],
        role: 'secondary',
      },
      {
        title: 'Validate handler',
        lines: ['known currency + item', 'missing handler: reject'],
        role: 'warning',
      },
      {
        title: 'Apply grants',
        lines: ['inventory / currency', 'custom callback'],
        role: 'primary',
      },
      {
        title: 'Persist grant state',
        lines: ['onChanged completes', 'failure stops commit'],
        role: 'success',
      },
      {
        title: 'Commit store ledger',
        lines: ['entitlements', 'processed transaction', 'save ledger'],
        role: 'success',
      },
    ],
    notes: [
      {
        role: 'info',
        text: [
          'Restore first reconciles subscription entitlements against currently active transactions.',
          'Ledger changes persist only after grants and their persistence callback succeed.',
        ],
      },
      {
        role: 'warning',
        text: [
          'This is ledger-backed idempotence and ordered persistence.',
          'Inventory persistence and the store ledger are not one cross-store atomic transaction.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-particle-pool-lifecycle',
    output: 'game-particle-pool-lifecycle',
    title: 'Particle request, reuse, and expiry',
    description:
      'The particle system preallocates compositor sprites, activates an inactive slot for bounded emissions, drops overflow, projects active particles, and parks expired slots for reuse.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'flow',
    docs: ['docs/hosanna-game/particles-and-effects.md'],
    sources: [
      'docs/hosanna-game/particles-and-effects.md',
      `${gameSource}/particles/CompositorParticleSystem.ts`,
      `${gameSource}/hosanna2d/Hs2dParticleLayer.ts`,
      `${gameSource}/hosanna2d/Hs2dWorld.ts`,
      `${gameSource}/hosanna2d/game/Hs2dLevelScene.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterLevelScene.ts`,
    ],
    stages: [
      {
        title: 'Allocate once',
        lines: ['poolSize sprites', 'hidden + offscreen'],
        role: 'info',
      },
      {
        title: 'Request emission',
        lines: ['persistent emitter', 'or bounded burst'],
        role: 'primary',
      },
      {
        title: 'Find inactive slot',
        lines: ['available: initialize', 'full: drop request'],
        role: 'warning',
      },
      {
        title: 'Activate',
        lines: ['position + velocity', 'age + lifetime + frame'],
        role: 'success',
      },
      {
        title: 'Update',
        lines: ['integrate active slots', 'project through camera'],
        role: 'primary',
      },
      {
        title: 'Expire',
        lines: ['hide + park', 'decrement active count'],
        role: 'danger',
      },
      {
        title: 'Reuse slot',
        lines: ['future emission', 'no new sprite'],
        role: 'success',
      },
    ],
    notes: [
      {
        role: 'info',
        text: [
          'The sprite layer performs normal retained render and composition.',
          'Telemetry may sample active, emitted, and moved counters; gameplay must not depend on that gate.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-reference-vertical-shooter',
    output: 'game-reference-vertical-shooter',
    title: 'Vertical Shooter ownership and flow',
    description:
      'The reference shooter combines explicit scene navigation, staged bundle and world readiness, a retained headless model, fixed render pools, and lifecycle-bound persistence.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'lanes',
    docs: [
      'docs/hosanna-game/example-vertical-shooter.md',
      'docs/hosanna-game/vertical-shooter-reference.md',
    ],
    sources: [
      'docs/hosanna-game/example-vertical-shooter.md',
      'docs/hosanna-game/vertical-shooter-reference.md',
      `${sampleSource}/native-shoot-em-up/VerticalShooterGame.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterMenuScene.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterLevelScene.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterPauseScene.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterGameLogic.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterWaveDirector.ts`,
      `${sampleSource}/native-shoot-em-up/VerticalShooterEconomy.ts`,
    ],
    laneHeight: 146,
    lanes: [
      {
        id: 'navigation',
        title: 'Navigation',
        role: 'info',
        steps: [
          {title: 'Game', lines: ['replace title menu']},
          {title: 'Menu routes', lines: ['store + controls', 'settings + start']},
          {title: 'Level', lines: ['replace full screen']},
          {title: 'Pause stack', lines: ['continue / restart', 'controls / quit']},
        ],
      },
      {
        id: 'loading',
        title: 'Load + build',
        role: 'warning',
        steps: [
          {title: 'Bundle state', lines: ['wait / fail / ready']},
          {title: 'Level + gate', lines: ['prepared map', 'ready bitmaps']},
          {title: 'World builder', lines: ['auto terrain', 'map entity groups']},
          {title: 'Runtime pools', lines: ['ship + projectiles', 'waves + drops']},
        ],
      },
      {
        id: 'frame',
        title: 'Accepted frame',
        role: 'primary',
        steps: [
          {title: 'Level input', lines: ['movement + actions']},
          {title: 'Game logic', lines: ['retained snapshot', 'capped events']},
          {title: 'Scene projection', lines: ['collision + camera', 'effects + pool sync']},
          {title: 'World output', lines: ['render + HUD', 'text + minimap']},
        ],
      },
      {
        id: 'state',
        title: 'Persistent + debug',
        role: 'success',
        steps: [
          {title: 'Upgrade store', lines: ['flat pre-run loadout']},
          {title: 'Run currency', lines: ['bank at boundaries']},
          {title: 'Debug snapshot', lines: ['cold observation']},
          {title: 'Telemetry', lines: ['optional phase data']},
        ],
      },
    ],
    notes: [
      {
        role: 'warning',
        text: [
          'Terrain uses the builder auto policy; do not label it as a ring surface.',
          'Native batch compaction is opt-in and is not used where collision depends on stable projectile slots.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-reference-hosanario',
    output: 'game-reference-hosanario',
    title: 'Hosanario: authored level to headless platformer',
    description:
      'Hosanario selects one of three prepared levels, converts authored objects into a retained headless model once, and lets its level scene project snapshots into Hs2d rendering.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'lanes',
    docs: ['docs/hosanna-game/example-hosanario.md'],
    sources: [
      'docs/hosanna-game/example-hosanario.md',
      `${sampleSource}/hosanario/HosanarioBrosGame.ts`,
      `${sampleSource}/hosanario/HosanarioScenes.ts`,
      `${sampleSource}/hosanario/HosanarioLevelScene.ts`,
      `${sampleSource}/hosanario/HosanarioLevel.ts`,
      `${sampleSource}/hosanario/HosanarioGame.ts`,
      `${sampleSource}/hosanario/HosanarioCameraTarget.ts`,
      `${sampleSource}/hosanario/HosanarioDust.ts`,
      `${sampleSource}/hosanario/HosanarioAssets.ts`,
    ],
    laneHeight: 146,
    lanes: [
      {
        id: 'navigation',
        title: 'Navigation',
        role: 'info',
        steps: [
          {title: 'Title scene', lines: ['paged level chooser']},
          {title: 'Optional overlays', lines: ['pair + pick players']},
          {title: 'Selected level', lines: ['replace title']},
          {title: 'Pause actions', lines: ['continue / restart', 'choose / quit']},
        ],
      },
      {
        id: 'setup',
        title: 'One-time setup',
        role: 'warning',
        steps: [
          {title: 'Prepared level', lines: ['one of three maps']},
          {title: 'Model definition', lines: ['objects + zones', 'copied once']},
          {title: 'Gate + builder', lines: ['auto terrain', 'retained groups']},
          {title: 'Scene systems', lines: ['player pool', 'particles + text']},
        ],
      },
      {
        id: 'frame',
        title: 'Ready frame',
        role: 'primary',
        steps: [
          {title: 'Input state', lines: ['retained controls']},
          {title: 'Headless tick', lines: ['same snapshot', 'counted events']},
          {title: 'Scene projection', lines: ['follow or snap', 'sync groups']},
          {title: 'World render', lines: ['effects + audio', 'HUD + telemetry']},
        ],
      },
    ],
    notes: [
      {
        role: 'warning',
        text: [
          'Debug zoom can make auto mode choose cached chunks.',
          'Hosanario does not boot directly into level one and does not force a ring-surface renderer.',
        ],
      },
    ],
  }),
  diagram({
    id: 'game-diagnostic-tile-renderer-comparison',
    output: 'game-diagnostic-tile-renderer-comparison',
    title: 'Same tile workload, two retained renderers',
    description:
      'The tilemap diagnostic compares cached chunks with an explicit dynamic ring surface using the same 80 by 45 map, camera path, zoom, controls, and telemetry window.',
    category: 'hosanna game',
    sourceVersion: gameSourceVersion,
    renderer: 'matrix',
    docs: ['docs/hosanna-game/example-diagnostics-and-pairing.md'],
    sources: [
      'docs/hosanna-game/example-diagnostics-and-pairing.md',
      `${sampleSource}/registry.ts`,
      `${sampleSource}/diagnostics/H2dTilemapModeDemoController.ts`,
      `${gameSource}/hosanna2d/Hs2dChunkedTileLayer.ts`,
      `${gameSource}/hosanna2d/Hs2dRingTileLayer.ts`,
    ],
    columns: [
      {title: 'Cached-chunk entry'},
      {title: 'Ring-surface entry'},
      {title: 'Shared contract'},
    ],
    labelWidth: 220,
    rowHeight: 102,
    rows: [
      {
        title: 'Configuration',
        lines: ['registered IDs'],
        cells: [
          {lines: ['h2d-tilemap-static', 'mode: cached'], role: 'secondary'},
          {lines: ['h2d-tilemap-dynamic', 'dynamic + ring'], role: 'primary'},
          {lines: ['80 × 45 × 48 px', '3840 × 2160'], role: 'info'},
        ],
      },
      {
        title: 'Build',
        lines: ['retained storage'],
        cells: [
          {lines: ['960 × 720 chunks', '12 surfaces'], role: 'secondary'},
          {lines: ['bounded torus', 'poolPadding: 0'], role: 'primary'},
          {lines: ['same atlas', 'same tile kinds'], role: 'info'},
        ],
      },
      {
        title: 'Frame work',
        lines: ['camera moves'],
        cells: [
          {lines: ['scan chunks', 'compose visible'], role: 'success'},
          {lines: ['repaint entering', 'rows / columns'], role: 'success'},
          {lines: ['same camera', 'zoom + controls'], role: 'info'},
        ],
      },
      {
        title: 'Evidence',
        lines: ['bounded cadence'],
        cells: [
          {lines: ['resident chunks', 'paints + redraws'], role: 'warning'},
          {lines: ['ring slots', 'paints + blits'], role: 'warning'},
          {lines: ['retained HUD', 'cold snapshot'], role: 'info'},
        ],
      },
    ],
    notes: [
      {
        role: 'warning',
        text: [
          'The static ID uses cached chunks, not Hs2dStaticTileLayer.',
          'The dynamic ID opts into a manual ring surface, not the builder dynamic sprite pool.',
        ],
      },
    ],
  }),
];
