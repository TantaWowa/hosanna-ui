import {diagram} from './helpers.mjs';

const viewSources = [
  '../hosanna-ui/src/hosanna-ui/views/lib/BaseView.ts',
  '../hosanna-ui/src/hosanna-ui/views/lib/view-api.ts',
  '../hosanna-ui/src/hosanna-bridge-targets/web/sg/WebFactoryFunctions.ts',
  '../hosanna-ui/src/hosanna-bridge-targets/web/sg/WebSGNode.ts',
  '../hosanna-ui/src/hosanna-bridge-targets/common-native/sg/VirtualSGNode.ts',
];

const fragmentSources = [
  '../hosanna-ui/src/hosanna-list/DynamicCell.ts',
  '../hosanna-ui/src/hosanna-list/BaseCollectionViewLayout.ts',
  '../hosanna-ui/src/hosanna-ui/views/controls/FragmentView.ts',
  '../hosanna-ui/src/hosanna-ui/views/lib/ViewFragmentProvider.ts',
];

export const runtimeDiagrams = [
  diagram({
    id: 'view-reconciliation-lifecycle',
    output: 'view-reconciliation-lifecycle',
    title: 'View state and reconciliation lifecycle',
    description:
      'A dirty view resolves pending state and style, returns generated structs, reconciles them by stable ID and type, updates renderers, and invalidates layout when geometry changes.',
    category: 'views',
    renderer: 'sequence',
    docs: ['docs/the-basics-views-subviews-and-children.md'],
    sources: ['docs/the-basics-views-subviews-and-children.md', ...viewSources],
    participants: [
      {id: 'author', title: 'View state', subtitle: 'setter / decorator', role: 'info'},
      {id: 'manager', title: 'ViewManager', subtitle: 'dirty update', role: 'primary'},
      {id: 'view', title: 'BaseView', subtitle: 'state + structure', role: 'secondary'},
      {id: 'factory', title: 'ViewStruct', subtitle: 'factory + ID', role: 'warning'},
      {id: 'renderer', title: 'Renderer', subtitle: 'target output', role: 'success'},
      {id: 'layout', title: 'Layout pass', subtitle: 'next pass', role: 'info'},
    ],
    messages: [
      {from: 'author', to: 'view', label: 'pendingState + makeDirty'},
      {from: 'view', to: 'manager', label: 'schedule dirty view', kind: 'async'},
      {from: 'manager', to: 'view', label: 'applyStateChanges'},
      {from: 'view', to: 'view', label: 'status/style sparse overlay'},
      {from: 'view', to: 'view', label: 'measure + getViews()'},
      {from: 'view', to: 'factory', label: 'generated ViewStructs'},
      {from: 'factory', to: 'factory', label: 'apply stable / auto IDs'},
      {from: 'factory', to: 'view', label: 'initial: build and mount'},
      {from: 'factory', to: 'view', label: 'mounted: reconcile ID + type'},
      {from: 'view', to: 'renderer', label: 'add, update, replace, remove'},
      {from: 'renderer', to: 'view', label: 'measured size changed', kind: 'return'},
      {from: 'view', to: 'layout', label: 'invalidate measure / layout'},
    ],
    notes: [
      {
        text: 'Initial structs create and mount views recursively. Mounted structs reuse only the same ID and view type; missing or type-changed entries are removed or replaced.',
      },
    ],
  }),
  diagram({
    id: 'view-ownership-and-renderer-trees',
    output: 'view-ownership-and-renderer-trees',
    title: 'View ownership and renderer trees',
    description:
      'Declared subview ownership, the mounted child hierarchy, and the platform renderer tree are related structures with different responsibilities.',
    category: 'views',
    renderer: 'hierarchy',
    docs: ['docs/the-basics-views-subviews-and-children.md'],
    sources: ['docs/the-basics-views-subviews-and-children.md', ...viewSources],
    levels: [
      {
        items: [
          {
            id: 'owner',
            title: 'Authored owner BaseView',
            lines: ['viewOwner', 'subViews + ID map'],
            role: 'primary',
          },
        ],
      },
      {
        items: [
          {
            id: 'mounted',
            parent: 'owner',
            title: 'Mounted view tree',
            lines: ['parent / children', 'layout + focus + lifecycle'],
            role: 'info',
            edgeLabel: 'declares and mounts',
          },
        ],
      },
      {
        items: [
          {
            id: 'renderer',
            parent: 'mounted',
            title: 'Renderer tree',
            lines: ['view.renderer', 'renderer parent / children'],
            role: 'secondary',
            edgeLabel: 'backed by',
            edgeStyle: 'dashed',
          },
        ],
      },
      {
        items: [
          {
            id: 'roku',
            parent: 'renderer',
            title: 'Roku',
            lines: ['SceneGraph nodes', 'generated factories'],
            role: 'warning',
          },
          {
            id: 'web',
            parent: 'renderer',
            title: 'Web',
            lines: ['virtual SG nodes', 'DOM-backed renderers'],
            role: 'success',
          },
        ],
      },
    ],
    notes: [
      {
        role: 'warning',
        text: 'Subview ownership, mounted children, and renderer parentage often align, but they are not interchangeable lookup or mutation APIs.',
      },
    ],
  }),
  diagram({
    id: 'fragment-host-lifecycle',
    output: 'fragment-host-lifecycle',
    title: 'Fragment resolution and host lifecycles',
    description:
      'All fragment hosts share AppConfig resolution and provider plans, but DynamicCell, FragmentView, and header hosts apply bindings, status, constraints, callbacks, and pooling in different orders.',
    category: 'AppConfig fragments',
    renderer: 'lanes',
    docs: [
      'docs/appconfig-and-styles/fragments.md',
      'docs/appconfig-and-styles/fragment-callbacks-lifecycle.md',
    ],
    sources: [
      'docs/appconfig-and-styles/fragments.md',
      'docs/appconfig-and-styles/fragment-callbacks-lifecycle.md',
      ...fragmentSources,
    ],
    laneHeight: 170,
    lanes: [
      {
        id: 'shared',
        title: 'Shared resolution',
        lines: ['all hosts'],
        role: 'primary',
        steps: [
          {title: 'Style key', lines: ['AppConfig fragment']},
          {title: 'Provider', lines: ['acquire, create, or reuse']},
          {title: 'Compile plans', lines: ['bindings + computed', 'constraints + callbacks']},
        ],
      },
      {
        id: 'cell',
        title: 'DynamicCell',
        lines: ['pooled collection host'],
        role: 'success',
        steps: [
          {title: 'Replace', lines: ['old onUnmount + release', 'acquire + onMount']},
          {title: 'Bind', lines: ['data + function maps', 'compute target status']},
          {title: 'Present', lines: ['status overlay', 'constraints + onApply']},
          {title: 'Notify', lines: ['onDataChange']},
        ],
      },
      {
        id: 'fragment',
        title: 'FragmentView',
        lines: ['screen / control host'],
        role: 'info',
        steps: [
          {title: 'Mount', lines: ['attach + onMount']},
          {title: 'Update data', lines: ['bindings + computed', 'constraints']},
          {title: 'Notify', lines: ['onDataChange']},
          {title: 'Status / recycle', lines: ['overlay + onApply', 'onUnmount + pool']},
        ],
      },
      {
        id: 'header',
        title: 'Header fragment',
        lines: ['layout-owned host'],
        role: 'warning',
        steps: [
          {title: 'Resolve', lines: ['provider fragment']},
          {title: 'Bind', lines: ['data + computed']},
          {title: 'Layout', lines: ['constraints']},
          {title: 'No host hooks', lines: ['no status overlay', 'no lifecycle callbacks']},
        ],
      },
    ],
  }),
  diagram({
    id: 'fragment-host-capability-matrix',
    output: 'fragment-host-capability-matrix',
    title: 'Fragment host capability matrix',
    description:
      'The fragment hosts differ in pooling, callback, status, computed-value, and constraint behavior even though they share provider resolution.',
    category: 'AppConfig fragments',
    renderer: 'matrix',
    docs: ['docs/appconfig-and-styles/fragment-callbacks-lifecycle.md'],
    sources: ['docs/appconfig-and-styles/fragment-callbacks-lifecycle.md', ...fragmentSources],
    columns: [{title: 'DynamicCell'}, {title: 'FragmentView'}, {title: 'Header'}],
    labelWidth: 260,
    rowHeight: 74,
    rows: [
      {
        title: 'Pool / reuse',
        cells: [
          {lines: ['Yes'], role: 'success'},
          {lines: ['Yes'], role: 'success'},
          {lines: ['Yes'], role: 'success'},
        ],
      },
      {
        title: 'Mount / unmount',
        cells: [
          {lines: ['onMount', 'onUnmount'], role: 'success'},
          {lines: ['onMount', 'onUnmount'], role: 'success'},
          {lines: ['Not applied'], role: 'warning'},
        ],
      },
      {
        title: 'Data callback',
        cells: [
          {lines: ['onDataChange'], role: 'success'},
          {lines: ['onDataChange'], role: 'success'},
          {lines: ['Not applied'], role: 'warning'},
        ],
      },
      {
        title: 'Status / onApply',
        cells: [
          {lines: ['Collection status', 'onApplyViewStatus'], role: 'success'},
          {lines: ['Explicit / focus', 'onApplyViewStatus'], role: 'success'},
          {lines: ['Not applied'], role: 'warning'},
        ],
      },
      {
        title: 'Computed / constraints',
        cells: [
          {lines: ['Host-triggered', 'both supported'], role: 'info'},
          {lines: ['Host-triggered', 'both supported'], role: 'info'},
          {lines: ['Host-triggered', 'both supported'], role: 'info'},
        ],
      },
    ],
  }),
  diagram({
    id: 'fragment-computed-flow',
    output: 'fragment-computed-flow',
    title: 'Fragment computed value flow',
    description:
      'A fragment host samples data, geometry, focus, and safe-area inputs, evaluates declarations in order, and applies results only to exact fields or numeric constraint arguments.',
    category: 'AppConfig fragments',
    renderer: 'hierarchy',
    docs: ['docs/appconfig-and-styles/fragment-computed-values.md'],
    sources: [
      'docs/appconfig-and-styles/fragment-computed-values.md',
      '../hosanna-ui/src/hosanna-ui/lib/FragmentComputed.ts',
      ...fragmentSources,
    ],
    levels: [
      {
        items: [
          {
            id: 'host-inputs',
            title: 'Host-triggered inputs',
            lines: ['data.* + cell width/height', 'focus + screen dimensions'],
            role: 'info',
          },
          {
            id: 'environment',
            title: 'Environment sample',
            lines: ['safeArea.insets.*', 'safeArea.interactionInsets.*'],
            role: 'warning',
          },
        ],
      },
      {
        items: [
          {
            id: 'evaluator',
            parent: ['host-inputs', 'environment'],
            title: 'Ordered evaluator',
            lines: ['declaration order', 'prior computed values only'],
            role: 'primary',
          },
        ],
      },
      {
        items: [
          {
            id: 'stored',
            parent: 'evaluator',
            title: 'Stored computedValues',
            lines: ['named primitive values'],
            role: 'secondary',
          },
        ],
      },
      {
        items: [
          {
            id: 'field',
            parent: 'stored',
            title: 'Exact field target',
            lines: ['computed.name replaces', 'one view-map value'],
            role: 'success',
          },
          {
            id: 'constraint',
            parent: 'stored',
            title: 'Constraint argument',
            lines: ['numeric values only'],
            role: 'success',
          },
        ],
      },
    ],
    notes: [
      {
        role: 'warning',
        text: 'Forward references are invalid. Device metrics are sampled on the next host-triggered pass; the computed declaration is not an independent subscription.',
      },
    ],
  }),
  diagram({
    id: 'fragment-constraint-runtime-pipeline',
    output: 'fragment-constraint-runtime-pipeline',
    title: 'Fragment constraint runtime pipeline',
    description:
      'Authored constraints are normalized and compiled into stable plans, split by dependency, cached against host inputs, and evaluated in deterministic priority order.',
    category: 'fragment constraints',
    renderer: 'flow',
    docs: ['docs/appconfig-and-styles/fragment-constraints.md'],
    sources: [
      'docs/appconfig-and-styles/fragment-constraints.md',
      '../hosanna-ui/src/hosanna-ui/views/lib/AppConfig.ts',
      '../hosanna-ui/src/hosanna-ui/lib/FragmentConstraintRuleSplit.ts',
      '../hosanna-ui/src/hosanna-ui/lib/FragmentConstraintPlan.ts',
      '../hosanna-ui/src/hosanna-ui/lib/FragmentConstraints.ts',
      '../hosanna-ui/src/hosanna-ui/lib/FragmentConstraintLayoutCache.ts',
      '../hosanna-ui/src/hosanna-ui/lib/FragmentConstraintSession.ts',
      ...fragmentSources,
    ],
    columns: 4,
    stages: [
      {
        title: 'Author',
        lines: ['inline constraints', '_dataMap.constraints'],
        role: 'info',
      },
      {
        title: 'Normalize',
        lines: ['validate signatures', 'explicit + logical edges'],
        role: 'primary',
      },
      {
        title: 'Order and split',
        lines: ['priority then authored order', 'static vs computed rules'],
        role: 'secondary',
      },
      {
        title: 'Compile provider plan',
        lines: ['compact / fused fill', 'stable plan metadata'],
        role: 'success',
      },
      {
        title: 'Host pass',
        lines: ['computed values first', 'geometry + signature'],
        role: 'info',
      },
      {
        title: 'Layout cache',
        lines: ['static geometry key', 'dynamic computed signature'],
        role: 'warning',
      },
      {
        title: 'Ordered evaluator',
        lines: ['read cell + child bounds', 'clamp min/max'],
        role: 'primary',
      },
      {
        title: 'Write result',
        lines: ['translation', 'width + height'],
        role: 'success',
      },
    ],
    notes: [
      {
        text: 'When contentHeightAnchor is present, the host probes with height 10,000,000, rounds the anchor bottom up, and performs a final layout pass.',
      },
    ],
  }),
  diagram({
    id: 'appconfig-style-resolution',
    output: 'appconfig-style-resolution',
    title: 'AppConfig file, style, and runtime resolution',
    description:
      'AppConfig first selects and merges a file, then resolves style inheritance and references, and finally applies one sparse runtime status overlay.',
    category: 'AppConfig',
    renderer: 'lanes',
    docs: ['docs/appconfig-and-styles/syntax.md'],
    sources: [
      'docs/appconfig-and-styles/syntax.md',
      '../hosanna-ui/src/hosanna-ui/lib/ConfigurationLoader.ts',
      '../hosanna-ui/src/hosanna-ui/views/lib/AppConfig.ts',
      '../hosanna-ui/src/hosanna-ui/views/lib/BaseView.ts',
    ],
    lanes: [
      {
        id: 'file',
        title: '1 · File selection',
        role: 'info',
        steps: [
          {title: 'Candidates', lines: ['explicit → expression', 'platform → base']},
          {title: '$extendFile', lines: ['recursive parent load']},
          {title: 'Deep merge', lines: ['parent, then child'], role: 'success'},
        ],
      },
      {
        id: 'style',
        title: '2 · Style resolution',
        role: 'primary',
        steps: [
          {title: 'AppConfig.get', lines: ['$extends deep merge']},
          {title: 'References', lines: ['~ + locale + $RES$']},
          {title: 'Resolved cache', lines: ['generated data maps'], role: 'success'},
        ],
      },
      {
        id: 'runtime',
        title: '3 · Runtime status',
        role: 'secondary',
        steps: [
          {title: 'Exact bucket', lines: ['Normal / Focused / Selected', 'Footprint / FocusSelected', 'Disabled / Error']},
          {title: 'Sparse overlay', lines: ['absent fields persist']},
          {title: 'Pending state', lines: ['explicit value wins'], role: 'success'},
        ],
      },
    ],
    bridges: [
      {fromLane: 'file', toLane: 'style', afterStep: 2, label: 'merged config'},
      {fromLane: 'style', toLane: 'runtime', afterStep: 2, label: 'resolved style'},
    ],
  }),
  diagram({
    id: 'shape-compilation-platform-flow',
    output: 'shape-compilation-platform-flow',
    title: 'Shape compilation for Roku and the web simulator',
    description:
      'Shape declarations resolve inheritance once, compile through a target-specific path, enter the compiled-shape cache, and hydrate fragment renderers.',
    category: 'AppConfig',
    renderer: 'lanes',
    docs: ['docs/appconfig-and-styles/shapes.md'],
    sources: [
      'docs/appconfig-and-styles/shapes.md',
      '../hosanna-ui/src/hosanna-ui/lib/shapes/ShapeLoader.ts',
      '../hosanna-ui/src/hosanna-ui/lib/shapes/ShapePatchResolver.ts',
      '../hosanna-ui/src/hosanna-ui/lib/shapes/ShapeMaskResolver.ts',
      '../hosanna-ui/src/hosanna-ui/lib/shapes/ShapeTypes.ts',
      '../hosanna-ui/src/hosanna-ui/views/lib/ViewFragmentProvider.ts',
    ],
    lanes: [
      {
        id: 'shared',
        title: 'Shared declaration',
        role: 'primary',
        steps: [
          {title: 'theme.shapes', lines: ['shapeStyleKey']},
          {title: 'Resolve', lines: ['inheritance + override']},
          {title: 'BaseApp.loadShapes', lines: ['normalized shape']},
        ],
      },
      {
        id: 'direct',
        title: 'Web simulator',
        role: 'info',
        steps: [
          {title: 'Resolve fields', lines: ['patch or mask']},
          {title: 'Platform renderer', lines: ['shape / clipping host']},
          {title: 'Compiled form', lines: ['target fields'], role: 'success'},
        ],
      },
      {
        id: 'roku',
        title: 'Roku',
        role: 'warning',
        steps: [
          {title: 'Image generator', lines: ['render patch / mask']},
          {title: 'cachefs', lines: ['hosanna-shapes']},
          {title: 'Poster / MaskGroup', lines: ['compiled fields'], role: 'success'},
        ],
      },
      {
        id: 'consumer',
        title: 'Cache + fragments',
        role: 'success',
        steps: [
          {title: 'theme.compiledShapes', lines: ['cache compiled result']},
          {title: 'Hydrate fragment', lines: ['provider applies form']},
          {title: 'Reload / stale pool', lines: ['clear and rebuild']},
        ],
      },
    ],
    notes: [
      {
        text: 'BaseApp output branches into both target lanes; both compiled forms enter theme.compiledShapes before fragment hydration.',
      },
    ],
  }),
  diagram({
    id: 'dependency-injection-resolution',
    output: 'dependency-injection-resolution',
    title: 'Dependency injection registration and resolution',
    description:
      'Initializers merge service recipes by target, the IoC container separates recipes from cached instances, and decorators resolve those instances into properties or view state.',
    category: 'application runtime',
    renderer: 'hierarchy',
    docs: ['docs/ui-and-interaction-injection.md'],
    sources: [
      'docs/ui-and-interaction-injection.md',
      '../hosanna-ui/src/hosanna-bridge-core/IocContainer.ts',
      '../hosanna-ui/src/hosanna-bridge-core/AppUtils.ts',
      '../hosanna-ui/src/hosanna-bridge-core/decorators.ts',
      '../hosanna-ui/src/hosanna-ui/lib/decorators.ts',
      '../hosanna-ui/src/hosanna-ui/targets/common/app/AppInitializer.ts',
      '../hosanna-ui/src/hosanna-ui/views/lib/BaseView.ts',
    ],
    levels: [
      {
        items: [
          {
            id: 'recipes',
            title: 'Merged service recipes',
            lines: ['base → platform → custom', 'later key overrides'],
            role: 'info',
          },
        ],
      },
      {
        items: [
          {
            id: 'container',
            parent: 'recipes',
            title: 'IoC container',
            lines: ['recipe map', 'instance cache'],
            role: 'primary',
          },
        ],
      },
      {
        items: [
          {
            id: 'resolve',
            parent: 'container',
            title: 'AppUtils.resolve',
            lines: ['cache hit first', 'required may create recipe'],
            role: 'secondary',
          },
          {
            id: 'register',
            parent: 'container',
            title: 'AppUtils.register',
            lines: ['direct runtime instance'],
            role: 'warning',
          },
        ],
      },
      {
        items: [
          {
            id: 'instance',
            parent: ['resolve', 'register'],
            title: 'Service instance',
            lines: ['cached recipe result', 'or registered value'],
            role: 'success',
          },
        ],
      },
      {
        items: [
          {
            id: 'inject',
            parent: 'instance',
            title: '@inject',
            lines: ['lazy cached property'],
            role: 'success',
          },
          {
            id: 'inject-state',
            parent: 'instance',
            title: '@injectState',
            lines: ['resolve into state'],
            role: 'success',
          },
          {
            id: 'inject-observable',
            parent: 'instance',
            title: '@injectObservable',
            lines: ['state + observer wiring'],
            role: 'success',
          },
        ],
      },
    ],
    notes: [
      {
        role: 'warning',
        text: 'An optional resolve returns undefined without lazy recipe creation. Roku decorator timing can differ after generated-target transformation.',
      },
    ],
  }),
  diagram({
    id: 'observable-delivery-flow',
    output: 'observable-delivery-flow',
    title: 'Observable change delivery',
    description:
      'HsObservable suppresses unchanged values by default, updates its version, synchronously notifies matching handlers, and lets observing views schedule their next render update.',
    category: 'application runtime',
    renderer: 'flow',
    docs: ['docs/ui-and-interaction-observableObjects.md'],
    sources: [
      'docs/ui-and-interaction-observableObjects.md',
      '../hosanna-ui/src/hosanna-ui/hosanna-api.ts',
      '../hosanna-ui/src/hosanna-ui/lib/decorators.ts',
      '../hosanna-ui/src/hosanna-ui/views/lib/BaseView.ts',
    ],
    columns: 4,
    stages: [
      {
        title: 'Assignment',
        lines: ['observable field setter'],
        role: 'info',
      },
      {
        title: 'setField',
        lines: ['same value?', 'default: suppress'],
        role: 'warning',
      },
      {
        title: 'Store change',
        lines: ['state + version', 'alwaysNotify may continue'],
        role: 'primary',
      },
      {
        title: 'Notify now',
        lines: ['exact field handlers', '__internalState handlers'],
        role: 'secondary',
      },
      {
        title: 'View observer',
        lines: ['filter update', 'owner still active'],
        role: 'info',
      },
      {
        title: 'makeDirty',
        lines: ['schedule view'],
        role: 'primary',
      },
      {
        title: 'ViewManager',
        lines: ['next update pass'],
        role: 'success',
      },
    ],
    notes: [
      {
        text: '@observable and @injectObservable remove prior owner subscriptions before wiring exact fields or the internal-state channel; release removes those observers.',
      },
    ],
  }),
  diagram({
    id: 'app-launch-runtime-lifecycle',
    output: 'app-launch-runtime-lifecycle',
    title: 'Application launch and runtime lifecycle',
    description:
      'BaseApp performs synchronous scene and service setup, runs an ordered eight-stage asynchronous launch, and only then connects optional runtime services.',
    category: 'application runtime',
    renderer: 'lanes',
    docs: ['docs/ui-and-interaction-application-architecture-base-app-and-launch.md'],
    sources: [
      'docs/ui-and-interaction-application-architecture-base-app-and-launch.md',
      '../hosanna-ui/src/hosanna-ui/lib/BaseApp.ts',
    ],
    laneHeight: 180,
    lanes: [
      {
        id: 'sync',
        title: 'Sync bootstrap',
        role: 'primary',
        steps: [
          {title: 'Scene + metrics', lines: ['prepare scene', 'observe resolution']},
          {title: 'Services', lines: ['configure IoC', 'base + platform']},
          {title: 'View root', lines: ['beforeLaunch', 'resolve + add views']},
          {title: 'Begin', lines: ['beginAppLaunch', 'startLoop']},
        ],
      },
      {
        id: 'async-a',
        title: 'Async stages 1–4',
        role: 'info',
        steps: [
          {title: '1 · Build config', lines: ['soft failure']},
          {title: '2 · Async services', lines: ['required']},
          {title: '3 · AppConfig', lines: ['required config + assets']},
          {title: '4 · Class registry', lines: ['fallback allowed']},
        ],
      },
      {
        id: 'async-b',
        title: 'Async stages 5–8',
        role: 'secondary',
        steps: [
          {title: '5 · Device', lines: ['AppConfig + performance', 'soft fallback']},
          {title: '6 · Shapes', lines: ['required']},
          {title: '7 · SG precreate', lines: ['required']},
          {title: '8 · Pools', lines: ['soft fallback']},
        ],
      },
      {
        id: 'post',
        title: 'Post-launch',
        role: 'success',
        steps: [
          {title: 'Remote debug', lines: ['connect if enabled']},
          {title: 'Application', lines: ['onLaunch']},
          {title: 'Input', lines: ['register adapters']},
          {title: 'Platform ready', lines: ['afterPlatformLaunch']},
        ],
      },
    ],
    bridges: [
      {fromLane: 'sync', toLane: 'async-a', afterStep: 3, label: 'launch promise'},
      {fromLane: 'async-a', toLane: 'async-b', afterStep: 3, label: 'continue'},
      {fromLane: 'async-b', toLane: 'post', afterStep: 3, label: 'ready'},
    ],
    notes: [
      {
        role: 'warning',
        text: 'Required stages stop launch when rejected. Soft stages log or fall back and allow the remaining launch sequence to continue.',
      },
    ],
  }),
  diagram({
    id: 'focus-dispatch-resolution',
    output: 'focus-dispatch-resolution',
    title: 'Focus input dispatch and next-view resolution',
    description:
      'FocusManager dispatches normalized input through the focused view chain, while containers—not the manager—own geometric, axis, grid, or collection-specific navigation.',
    category: 'focus and input',
    renderer: 'flow',
    docs: ['docs/ui-and-interaction-focus-management.md'],
    sources: [
      'docs/ui-and-interaction-focus-management.md',
      '../hosanna-ui/src/hosanna-bridge-lib/FocusManager.ts',
      '../hosanna-ui/src/hosanna-bridge-lib/IFocusManager.ts',
      '../hosanna-ui/src/hosanna-ui/views/lib/BaseView.ts',
      '../hosanna-ui/src/hosanna-ui/views/groups/Group.ts',
      '../hosanna-ui/src/hosanna-ui/views/groups/HGroup.ts',
      '../hosanna-ui/src/hosanna-ui/views/groups/VGroup.ts',
      '../hosanna-ui/src/hosanna-ui/views/groups/GridGroup.ts',
      '../hosanna-ui/src/hosanna-list/CollectionView.ts',
    ],
    columns: 4,
    stages: [
      {
        title: 'Normalized event',
        lines: ['direction / press / repeat', 'preventDefault + consumed'],
        role: 'info',
      },
      {
        title: 'FocusManager',
        lines: ['notify observers', 'dispatch to focused view'],
        role: 'primary',
      },
      {
        title: 'Focused view',
        lines: ['onInputEvent', 'findNextFocusable'],
        role: 'secondary',
      },
      {
        title: 'Resolve token',
        lines: ['view object / Maintain', 'None / Exit / undefined'],
        role: 'warning',
      },
      {
        title: 'Apply outcome',
        lines: [
          'view → setFocus · Maintain → stop',
          'None / undefined → parent',
          'Exit → viewOwner boundary',
        ],
        role: 'success',
      },
    ],
    notes: [
      {
        text: 'Ownership boundary: Group supplies geometric fallback; HGroup, VGroup, and GridGroup own local algorithms; CollectionView owns row/item focus and its interaction queue.',
      },
    ],
  }),
  diagram({
    id: 'font-resolution-and-loading',
    output: 'font-resolution-and-loading',
    title: 'Font resolution and platform loading',
    description:
      'FontManager resolves theme keys or direct strings, caches both spellings, creates a target font object, and coordinates asynchronous browser font readiness.',
    category: 'AppConfig',
    renderer: 'lanes',
    docs: ['docs/ui-and-interaction-fonts.md'],
    sources: [
      'docs/ui-and-interaction-fonts.md',
      '../hosanna-ui/src/hosanna-bridge-lib/FontManager.ts',
      '../hosanna-ui/src/hosanna-bridge-targets/web/lib/WebFontService.ts',
    ],
    lanes: [
      {
        id: 'resolve',
        title: 'Shared lookup',
        role: 'primary',
        steps: [
          {title: 'fontKey', lines: ['theme key or direct string']},
          {title: 'getFontWithKey', lines: ['resolve AppConfig token']},
          {title: 'Parse + cache', lines: ['name / URI + size', 'raw + resolved keys']},
        ],
      },
      {
        id: 'web',
        title: 'Web',
        role: 'info',
        steps: [
          {title: 'loadAllFonts', lines: ['defaults + config + glob']},
          {title: 'FontFace', lines: ['ready or failed']},
          {title: 'Label update', lines: ['remeasure when ready'], role: 'success'},
        ],
      },
      {
        id: 'native',
        title: 'Roku',
        role: 'secondary',
        steps: [
          {title: 'Create font', lines: ['URI or system name']},
          {title: 'Target adapter', lines: ['SceneGraph-compatible']},
          {title: 'View use', lines: ['renderer font field'], role: 'success'},
        ],
      },
      {
        id: 'simple',
        title: 'SimpleLabel',
        role: 'warning',
        steps: [
          {title: 'Simple lookup', lines: ['getSimpleLabelFontInfoWithKey']},
          {title: 'Tuple', lines: ['font URI + size']},
          {title: 'Fallback', lines: ['size 36']},
        ],
      },
    ],
    notes: [
      {
        text: 'Shared resolution feeds both platform font creation and the SimpleLabel URI/size tuple; web readiness can trigger label remeasurement.',
      },
    ],
  }),
  diagram({
    id: 'view-animation-responsibility-map',
    output: 'view-animation-responsibility-map',
    title: 'View animation layers and lifecycle',
    description:
      'ViewAnimator wraps one renderer, ViewJsonAnimator interpolates concrete renderer fields, and HosannaViewAnimator resolves logical view state into those concrete bindings.',
    category: 'animation',
    renderer: 'lanes',
    docs: [
      'docs/ui-and-interaction-animations.md',
      'docs/ui-and-interaction-animations-viewjson-animator.md',
      'docs/ui-and-interaction-animations-hosanna-view-animator.md',
    ],
    sources: [
      'docs/ui-and-interaction-animations.md',
      'docs/ui-and-interaction-animations-viewjson-animator.md',
      'docs/ui-and-interaction-animations-hosanna-view-animator.md',
      '../hosanna-ui/src/hosanna-ui/lib/animation.ts',
    ],
    laneHeight: 174,
    lanes: [
      {
        id: 'view',
        title: 'ViewAnimator',
        lines: ['single renderer'],
        role: 'info',
        steps: [
          {title: 'One renderer', lines: ['from / to fields']},
          {title: 'Delegate', lines: ['ViewJsonAnimator']},
          {title: 'Complete', lines: ['shared lifecycle']},
        ],
      },
      {
        id: 'json',
        title: 'ViewJsonAnimator',
        lines: ['concrete renderer maps'],
        role: 'primary',
        steps: [
          {title: 'Value maps', lines: ['numeric / array / object', 'color interpolation']},
          {title: 'TimerService', lines: ['linear 16 ms updates']},
          {title: 'Write fields', lines: ['reverse / repeat rules']},
          {title: 'Cleanup', lines: ['natural or stopped']},
        ],
      },
      {
        id: 'hosanna',
        title: 'Hosanna view layer',
        lines: ['HosannaViewAnimator', 'logical view subtree'],
        role: 'secondary',
        steps: [
          {title: 'Resolve IDs', lines: ['view + state properties']},
          {title: 'Resolve bindings', lines: ['concrete renderer fields']},
          {title: 'Animate current', lines: ['stop prior + sample']},
          {title: 'Persist state', lines: ['target logical patch']},
        ],
      },
    ],
    bridges: [
      {fromLane: 'view', toLane: 'json', afterStep: 1, label: 'delegates'},
      {fromLane: 'json', toLane: 'hosanna', afterStep: 2, label: 'engine used by', dashed: true},
    ],
    notes: [
      {
        role: 'warning',
        text: 'This layer is linear: no easing. delay and constructor useCurrentState are currently unused; repeat without reverse ends. Hosanna user callbacks run only after natural completion, while current stop cleanup still persists the target logical state.',
      },
    ],
  }),
  diagram({
    id: 'navigation-and-transition-ownership',
    output: 'navigation-and-transition-ownership',
    title: 'Navigation ownership and transition execution',
    description:
      'TabController owns independent per-tab navigation stacks, while each NavController owns stack mutations and executes the resolved aggregate transition.',
    category: 'navigation',
    renderer: 'lanes',
    docs: [
      'docs/ui-and-interaction-navigating-between-screens.md',
      'docs/ui-and-interaction-animations-transitions.md',
    ],
    sources: [
      'docs/ui-and-interaction-navigating-between-screens.md',
      'docs/ui-and-interaction-animations-transitions.md',
      '../hosanna-ui/src/hosanna-ui/views/aggregate-views/TabController.ts',
      '../hosanna-ui/src/hosanna-ui/views/aggregate-views/NavController.ts',
      '../hosanna-ui/src/hosanna-ui/views/aggregate-views/AggregateViewTransition.ts',
      '../hosanna-ui/src/hosanna-ui/views/aggregate-views/SimpleTransition.ts',
      '../hosanna-ui/src/hosanna-ui/views/aggregate-views/FadeTransition.ts',
      '../hosanna-ui/src/hosanna-ui/views/aggregate-views/SlideTransition.ts',
    ],
    laneHeight: 178,
    lanes: [
      {
        id: 'tabs',
        title: 'TabController',
        lines: ['tab ownership'],
        role: 'info',
        steps: [
          {title: 'Select tab', lines: ['hide / detach previous']},
          {title: 'Lazy controller', lines: ['one NavController per tab']},
          {title: 'Independent stack', lines: ['preserve tab history']},
          {title: 'Attach / wake', lines: ['notify + restore focus']},
        ],
      },
      {
        id: 'nav',
        title: 'NavController',
        lines: ['stack ownership'],
        role: 'primary',
        steps: [
          {title: 'Stack operation', lines: ['guard active transition']},
          {title: 'Inflate + mutate', lines: ['direction + depth']},
          {title: 'Resolve transition', lines: ['operation → controller', 'config → Fade fallback']},
          {title: 'Execute', lines: ['Simple / Fade / Slide', 'or animated:false']},
        ],
      },
      {
        id: 'finish',
        title: 'Transition finish',
        lines: ['shared lifecycle'],
        role: 'success',
        steps: [
          {title: 'Lifecycle', lines: ['will remove / add']},
          {title: 'Source policy', lines: ['remove or hibernate', 'depth + performance']},
          {title: 'Target', lines: ['mount / wake', 'first or reappear']},
          {title: 'Complete', lines: ['focus + cleanup']},
        ],
      },
    ],
    bridges: [
      {fromLane: 'tabs', toLane: 'nav', afterStep: 1, label: 'owns'},
      {fromLane: 'nav', toLane: 'finish', afterStep: 3, label: 'execute()'},
    ],
    notes: [
      {
        role: 'warning',
        text: 'Direct tab selection is not an aggregate transition. A tab transitionStyleKey configures pushes and pops inside that tab’s NavController.',
      },
    ],
  }),
  diagram({
    id: 'async-command-task-pipeline',
    output: 'async-command-task-pipeline',
    title: 'Async command dispatch across task pools',
    description:
      'UI code dispatches a named command into a configured task pool, a generated handler map invokes the task-side implementation, and completion returns by event to callbacks or promises.',
    category: 'application runtime',
    renderer: 'sequence',
    docs: ['docs/ui-and-interaction-background-commands.md'],
    sources: [
      'docs/ui-and-interaction-background-commands.md',
      '../hosanna-ui/src/hosanna-ui/async/AsyncCommandHandler.ts',
      '../hosanna-ui/src/hosanna-ui/async/AsyncCommandQueue.ts',
      '../hosanna-ui/src/hosanna-ui/async/AsyncManager.ts',
      '../hosanna-ui/src/hosanna-ui/app-roku/AsyncManagerTask.ts',
      '../hosanna-ui/src/hosanna-ui/targets/web/app/WebAsyncManagerTask.ts',
    ],
    participants: [
      {id: 'ui', title: 'UI / render', subtitle: 'dispatch', role: 'info'},
      {id: 'pool', title: 'Command router', subtitle: 'pool selection', role: 'primary'},
      {id: 'queue', title: 'Pool queue', subtitle: 'pending commands', role: 'primary'},
      {id: 'task', title: 'Async task', subtitle: 'AsyncManagerTask', role: 'secondary'},
      {id: 'handler', title: 'Handler map', subtitle: 'scope.method', role: 'warning'},
      {id: 'return', title: 'Event return', subtitle: 'callback / promise', role: 'success'},
    ],
    messages: [
      {from: 'ui', to: 'pool', label: 'dispatch / dispatchAsync'},
      {from: 'pool', to: 'pool', label: 'scope.handler + args + ID'},
      {from: 'pool', to: 'queue', label: 'named pool or default'},
      {from: 'queue', to: 'task', label: 'round-robin assignment'},
      {from: 'task', to: 'handler', label: 'resolve generated map'},
      {from: 'handler', to: 'handler', label: 'AbstractAsyncHandler method'},
      {from: 'handler', to: 'task', label: 'complete(IAsyncEvent)', kind: 'return'},
      {from: 'task', to: 'queue', label: 'Completed / Failed / Updated', kind: 'async'},
      {from: 'queue', to: 'return', label: 'original command ID'},
      {from: 'return', to: 'ui', label: 'settle promise / update UI', kind: 'return'},
    ],
    notes: [
      {
        role: 'warning',
        text: 'Cancellation is best effort and handler dependent; do not assume cancel alone settles the caller promise. Roku uses a worker loop; the web simulator emulates the task on the render thread.',
      },
    ],
  }),
  diagram({
    id: 'safe-area-layout-model',
    output: 'safe-area-layout-model',
    title: 'Safe-area layers and presentation choices',
    description:
      'Screen metrics distinguish drawing and interaction insets, deviceLayout exposes content bounds, and SafeArea wrappers consume selected remaining edges without shrinking their own outer bounds.',
    category: 'layout',
    renderer: 'hierarchy',
    docs: ['docs/ui-and-interaction-safe-areas.mdx'],
    sources: [
      'docs/ui-and-interaction-safe-areas.mdx',
      '../hosanna-ui/src/hosanna-ui/views/groups/SafeArea.ts',
      '../hosanna-ui/src/hosanna-ui/views/screens/SafeAreaScreen.ts',
      '../hosanna-ui/src/hosanna-bridge-targets/common/device/HosannaDeviceLayoutInfo.ts',
      '../hosanna-ui/src/hosanna-bridge-core/api.ts',
    ],
    levels: [
      {
        items: [
          {
            id: 'design',
            title: 'Full design bounds',
            lines: ['edge-to-edge drawing canvas'],
            role: 'primary',
          },
        ],
      },
      {
        items: [
          {
            id: 'drawing',
            parent: 'design',
            title: 'Drawing-safe rectangle',
            lines: ['screenInfo.safeAreaInsets'],
            role: 'info',
          },
          {
            id: 'interaction',
            parent: 'design',
            title: 'Interaction-safe rectangle',
            lines: ['interactionInsets', 'fallback: drawing insets'],
            role: 'secondary',
          },
        ],
      },
      {
        items: [
          {
            id: 'content',
            parent: 'drawing',
            title: 'deviceLayout content rect',
            lines: ['safe-area insets', '+ layout-owned padding'],
            role: 'success',
          },
          {
            id: 'safe',
            parent: ['drawing', 'interaction'],
            title: 'SafeArea wrapper',
            lines: ['Drawing or Interaction', 'selected remaining edges'],
            role: 'success',
          },
        ],
      },
      {
        items: [
          {
            id: 'contained',
            parent: 'safe',
            title: 'Contained presentation',
            lines: ['unsafe fill + SafeArea'],
            role: 'info',
          },
          {
            id: 'full',
            parent: 'safe',
            title: 'FullBleed presentation',
            lines: ['authored views', 'wrap controls selectively'],
            role: 'warning',
          },
        ],
      },
    ],
    notes: [
      {
        text: 'SafeArea retains its full outer size, clips and positions children inside selected insets, and nested wrappers consume only the protection not already supplied by an ancestor. Metrics changes invalidate layout.',
      },
    ],
  }),
  diagram({
    id: 'group-layout-and-focus-boundaries',
    output: 'group-layout-and-focus-boundaries',
    title: 'Group layout and focus ownership',
    description:
      'Group preserves explicit child positions, HGroup and VGroup stack on one axis, and GridGroup lays out rows while each container retains local focus responsibility.',
    category: 'layout',
    renderer: 'matrix',
    docs: ['docs/ui-and-interaction-layout-with-groups.md'],
    sources: [
      'docs/ui-and-interaction-layout-with-groups.md',
      '../hosanna-ui/src/hosanna-ui/views/groups/Group.ts',
      '../hosanna-ui/src/hosanna-ui/views/groups/HGroup.ts',
      '../hosanna-ui/src/hosanna-ui/views/groups/VGroup.ts',
      '../hosanna-ui/src/hosanna-ui/views/groups/GridGroup.ts',
    ],
    columns: [{title: 'Group'}, {title: 'HGroup'}, {title: 'VGroup'}, {title: 'GridGroup'}],
    labelWidth: 190,
    rowHeight: 88,
    rows: [
      {
        title: 'Placement',
        cells: [
          {lines: ['preserve child', 'translation'], role: 'info'},
          {lines: ['left → right', 'itemSpacing'], role: 'primary'},
          {lines: ['top → bottom', 'itemSpacing'], role: 'primary'},
          {lines: ['row-major', 'x/y spacing'], role: 'secondary'},
        ],
      },
      {
        title: 'Measurement',
        cells: [
          {lines: ['max translated', 'child bounds'], role: 'info'},
          {lines: ['sum widths', 'max height'], role: 'success'},
          {lines: ['max width', 'sum heights'], role: 'success'},
          {lines: ['row widths', 'max row heights'], role: 'success'},
        ],
      },
      {
        title: 'Alignment',
        cells: [
          {lines: ['explicit', 'positions'], role: 'neutral'},
          {lines: ['content + child', 'explicit size'], role: 'info'},
          {lines: ['content + child', 'explicit size'], role: 'info'},
          {lines: ['per-row X', 'whole-grid Y'], role: 'info'},
        ],
      },
      {
        title: 'Local focus',
        cells: [
          {lines: ['geometric', 'fallback'], role: 'warning'},
          {lines: ['axis', 'navigation'], role: 'warning'},
          {lines: ['axis', 'navigation'], role: 'warning'},
          {lines: ['row / column', 'navigation'], role: 'warning'},
        ],
      },
    ],
    notes: [
      {
        text: 'All groups exclude includeInLayout(false) children. The group owns child measure, placement, and local focus; ViewManager owns the group’s outer placement. Groups do not provide CSS padding, margin, gap, or background.',
      },
    ],
  }),
  diagram({
    id: 'control-runtime-anatomy',
    output: 'control-runtime-anatomy',
    title: 'Anatomy of a Hosanna control',
    description:
      'A Button declaration becomes a generated struct and stateful BaseView, composes primitive subviews, receives AppConfig status styling and focus input, and updates a platform renderer tree.',
    category: 'controls',
    renderer: 'hierarchy',
    docs: ['docs/controls/overview.md'],
    sources: [
      'docs/controls/overview.md',
      '../hosanna-ui/src/hosanna-ui/views/controls/Button.ts',
      '../hosanna-ui/src/hosanna-ui/views/lib/BaseView.ts',
      '../hosanna-ui/src/hosanna-bridge-lib/FocusManager.ts',
      '../hosanna-ui/src/hosanna-ui/views/lib/AppConfig.ts',
    ],
    levels: [
      {
        items: [
          {
            id: 'authored',
            title: 'Authored Button',
            lines: ['DSL state + callback', 'controls.Button style key'],
            role: 'info',
          },
        ],
      },
      {
        items: [
          {
            id: 'struct',
            parent: 'authored',
            title: 'Generated ViewStruct',
            lines: ['state setters', 'event map + stable ID'],
            role: 'primary',
          },
        ],
      },
      {
        items: [
          {
            id: 'button-view',
            parent: 'struct',
            title: 'ButtonView / BaseView',
            lines: ['pending state', 'layout + exact status'],
            role: 'secondary',
          },
        ],
      },
      {
        items: [
          {
            id: 'style',
            parent: 'button-view',
            title: 'AppConfig overlay',
            lines: ['normal / focused / disabled', 'sparse fields'],
            role: 'warning',
          },
          {
            id: 'input',
            parent: 'button-view',
            title: 'Input + focus',
            lines: ['FocusManager or pointer', 'OK / click → onClick'],
            role: 'info',
          },
          {
            id: 'primitives',
            parent: 'button-view',
            title: 'Composed primitives',
            lines: ['background Image', 'Label + icon Image'],
            role: 'success',
          },
        ],
      },
      {
        items: [
          {
            id: 'manager',
            parent: ['style', 'input', 'primitives'],
            title: 'ViewManager',
            lines: ['dirty pass + reconcile', 'measure + layout'],
            role: 'primary',
          },
        ],
      },
      {
        items: [
          {
            id: 'renderer',
            parent: 'manager',
            title: 'Target renderer tree',
            lines: ['Roku / web simulator'],
            role: 'success',
          },
        ],
      },
    ],
  }),
  diagram({
    id: 'video-player-platform-boundaries',
    lastVerified: '2026-08-14',
    sourceVersion: 'hosanna-ui@5d09f5821118696b36c787cba732fc2c63d4ccd6',
    output: 'video-player-platform-boundaries',
    title: 'Shared SGVideo delegates playback to platform slots',
    description:
      'VideoPlayerView owns public playback state. Roku uses SceneGraph Video; the web simulator uses WebSGVideo and browser media playback.',
    category: 'media',
    renderer: 'hierarchy',
    docs: ['docs/ui-and-interaction-primitives.md', 'docs/ui-and-interaction-tv-video-and-captions.md'],
    sources: [
      'docs/ui-and-interaction-primitives.md',
      'docs/ui-and-interaction-tv-video-and-captions.md',
      '../hosanna-ui/src/hosanna-ui/views/primitives/VideoPlayer.ts',
      '../hosanna-ui/src/hosanna-ui/views/lib/SharedVideoPlayerState.ts',
      '../hosanna-ui/src/hosanna-bridge-targets/web/sg/WebSGVideo.ts',
      '../hosanna-ui/src/hosanna-bridge-targets/web/lib/video/captions/WebVideoSidecarCaptions.ts',
      '../hosanna-ui/src/hosanna-bridge-targets/web/lib/video/captions/WebVtt.ts',
      '../hosanna-ui/src/hosanna-bridge-targets/common-native/sg/PlaylistVideoController.ts',
    ],
    levels: [
      {
        items: [
          {
            id: 'app',
            title: 'Application / controller',
            lines: ['content + commands', 'callbacks'],
            role: 'info',
          },
        ],
      },
      {
        items: [
          {
            id: 'view',
            parent: 'app',
            title: 'VideoPlayerView',
            lines: ['SharedVideoPlayerState', 'lifecycle + observers'],
            role: 'primary',
          },
        ],
      },
      {
        items: [
          {
            id: 'boundary',
            parent: 'view',
            title: 'ISGNVideo boundary',
            lines: ['commands down', 'fields + events back'],
            role: 'secondary',
          },
        ],
      },
      {
        items: [
          {
            id: 'roku',
            parent: 'boundary',
            title: 'Roku',
            lines: ['SceneGraph Video'],
            role: 'warning',
          },
          {
            id: 'shared-web',
            parent: 'boundary',
            title: 'Shared Web SGVideo',
            lines: ['playlist + state', 'WebVTT overlay'],
            role: 'success',
          },
        ],
      },
      {
        items: [
          {
            id: 'browser-slot',
            parent: 'shared-web',
            title: 'Browser slot',
            lines: ['HTML media', 'HLS / DASH'],
            role: 'success',
          },
        ],
      },
    ],
    notes: [
      {
        role: 'warning',
        text: 'Validate playback, DRM, tracks, captions and lifecycle behavior on the Roku models supported by the application. Browser media preview is development feedback.',
      },
    ],
  }),
];
