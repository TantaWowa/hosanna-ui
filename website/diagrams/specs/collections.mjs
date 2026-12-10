import {diagram} from './helpers.mjs';

const collectionSources = [
  '../hosanna-ui/src/hosanna-list/CollectionView.ts',
  '../hosanna-ui/src/hosanna-list/CollectionViewDataSource.ts',
  '../hosanna-ui/src/hosanna-list/BaseCollectionViewRow.ts',
  '../hosanna-ui/src/hosanna-list/BaseCollectionViewLayout.ts',
  '../hosanna-ui/src/hosanna-list/DynamicCell.ts',
  '../hosanna-ui/src/hosanna-list/CollectionViewInteractions.ts',
];

export const collectionDiagrams = [
  diagram({
    id: 'collectionview-sequence',
    output: 'collectionview-sequence',
    title: 'CollectionView render and input flow',
    description:
      'Data source changes invalidate row layout, render the visible window through rows and layouts, apply fragments to dynamic cells, and then route focus and input updates.',
    category: 'collections',
    renderer: 'flow',
    docs: ['docs/collections/collectionview-architecture.md'],
    sources: ['docs/collections/collectionview-architecture.md', ...collectionSources],
    stages: [
      {
        title: 'Data source change',
        lines: ['append or update rows', 'emit a structured change'],
        role: 'info',
      },
      {
        title: 'CollectionView',
        lines: ['invalidate affected layout', 'choose visible row window'],
        role: 'primary',
      },
      {
        title: 'Row and layout',
        lines: ['calculate visible indices', 'reuse or request cells'],
        role: 'neutral',
      },
      {
        title: 'DynamicCell',
        lines: ['resolve fragment', 'apply data and status'],
        role: 'success',
      },
      {
        title: 'Focus and input',
        lines: ['move row/item indices', 'animate and replay queued input'],
        role: 'secondary',
      },
    ],
    notes: [
      {
        role: 'warning',
        text: [
          'Only the visible window is rendered.',
          'Interaction queuing prevents a second directional event from racing an active movement.',
        ],
      },
    ],
  }),
  diagram({
    id: 'collectionview-classes',
    output: 'collectionview-classes',
    title: 'CollectionView runtime ownership',
    description:
      'CollectionView owns orchestration and focus state, observes its data source, delegates geometry to rows and layouts, and materializes visible content through DynamicCell.',
    category: 'collections',
    renderer: 'hierarchy',
    docs: ['docs/collections/collectionview-architecture.md'],
    sources: ['docs/collections/collectionview-architecture.md', ...collectionSources],
    levels: [
      {
        items: [
          {
            id: 'collection',
            title: 'CollectionView',
            lines: ['orchestration', 'focused row/item'],
            role: 'primary',
          },
          {
            id: 'data',
            title: 'Data source',
            lines: ['rows and item changes', 'loading callbacks'],
            role: 'info',
          },
        ],
      },
      {
        items: [
          {
            id: 'focus',
            parent: 'collection',
            title: 'Focus manager',
            lines: ['collection focus policy', 'row/item events'],
            role: 'secondary',
          },
          {
            id: 'row',
            parent: ['collection', 'data'],
            title: 'Row',
            lines: ['row settings', 'virtual position'],
            role: 'neutral',
          },
          {
            id: 'interactions',
            parent: 'collection',
            title: 'Interactions',
            lines: ['queue and replay', 'movement completion'],
            role: 'warning',
          },
        ],
      },
      {
        items: [
          {
            id: 'layout',
            parent: 'row',
            title: 'Layout',
            lines: ['visible indices', 'cell geometry'],
            role: 'neutral',
          },
        ],
      },
      {
        items: [
          {
            id: 'cell',
            parent: 'layout',
            title: 'DynamicCell',
            lines: ['fragment host', 'data and status'],
            role: 'success',
          },
        ],
      },
    ],
  }),
  diagram({
    id: 'collectionview-data-loading-flow',
    output: 'collectionview-data-loading-flow',
    title: 'CollectionView data loading paths',
    description:
      'Static and dynamically loaded rows both enter the data source, while dynamic rows expose loading state and callbacks before a render update is emitted.',
    category: 'collections',
    renderer: 'lanes',
    docs: ['docs/collections/collectionview-datasource-and-events.md'],
    sources: [
      'docs/collections/collectionview-datasource-and-events.md',
      '../hosanna-ui/src/hosanna-list/CollectionViewDataSource.ts',
      '../hosanna-ui/src/hosanna-list/CollectionViewEventDispatcher.ts',
    ],
    lanes: [
      {
        id: 'static',
        title: 'Static row',
        role: 'info',
        steps: [
          {title: 'Append row', lines: ['content supplied']},
          {title: 'Store row', lines: ['settings + items']},
          {title: 'Emit change', lines: ['render affected row'], role: 'success'},
        ],
      },
      {
        id: 'dynamic',
        title: 'Dynamic row',
        role: 'primary',
        steps: [
          {title: 'Request range', lines: ['trigger load']},
          {title: 'Loading state', lines: ['placeholder item'], role: 'warning'},
          {title: 'Apply result', lines: ['items + callback'], role: 'success'},
        ],
      },
    ],
    notes: [
      {
        text: 'Row settings decide loading behavior; the data source change is the boundary that causes CollectionView to invalidate and render.',
      },
    ],
  }),
  diagram({
    id: 'collectionview-layout-model',
    output: 'collectionview-layout-model',
    title: 'CollectionView row and cell layout model',
    description:
      'A CollectionView positions rows vertically, each row delegates item geometry to its layout, and focus is represented by row and item indices rather than raw pixels.',
    category: 'collections',
    renderer: 'hierarchy',
    docs: [
      'docs/collections/collectionview-overview.md',
      'docs/collections/collectionview-rows-and-settings.md',
    ],
    sources: [
      'docs/collections/collectionview-overview.md',
      'docs/collections/collectionview-rows-and-settings.md',
      '../hosanna-ui/src/hosanna-list/CollectionView.ts',
      '../hosanna-ui/src/hosanna-list/BaseCollectionViewRow.ts',
      '../hosanna-ui/src/hosanna-list/BaseCollectionViewLayout.ts',
    ],
    levels: [
      {
        items: [
          {
            id: 'collection',
            title: 'CollectionView',
            lines: ['visible row window', 'focusedRowIndex'],
            role: 'primary',
          },
        ],
      },
      {
        items: [
          {
            id: 'row-a',
            parent: 'collection',
            title: 'Row n',
            lines: ['row settings', 'virtual Y position'],
            role: 'info',
          },
          {
            id: 'row-b',
            parent: 'collection',
            title: 'Row n + 1',
            lines: ['independent layout', 'focusedItemIndex'],
            role: 'info',
          },
        ],
      },
      {
        items: [
          {
            id: 'cell-a',
            parent: 'row-a',
            title: 'Visible cells',
            lines: ['layout positions', 'reused hosts'],
            role: 'success',
          },
          {
            id: 'cell-b',
            parent: 'row-b',
            title: 'Visible cells',
            lines: ['layout positions', 'fragment content'],
            role: 'success',
          },
        ],
      },
    ],
    notes: [
      {
        role: 'info',
        text: 'Navigation APIs accept row/item indices; layouts translate those indices into virtual positions and renderer geometry.',
      },
    ],
  }),
  diagram({
    id: 'collectionview-input-scroll-flow',
    output: 'collectionview-input-scroll-flow',
    title: 'CollectionView input and scrolling paths',
    description:
      'Directional keys move through FocusManager and CollectionView focus policy, while wheel, drag, and pointer input target scrollable geometry directly.',
    category: 'collections',
    renderer: 'lanes',
    docs: ['docs/collections/collectionview-architecture.md'],
    sources: [
      'docs/collections/collectionview-architecture.md',
      '../hosanna-ui/src/hosanna-list/CollectionView.ts',
      '../hosanna-ui/src/hosanna-list/CollectionViewInteractions.ts',
      '../hosanna-ui/src/hosanna-bridge-targets/web/lib/input/CollectionViewScrollController.ts',
    ],
    lanes: [
      {
        id: 'keys',
        title: 'Directional keys',
        role: 'primary',
        steps: [
          {title: 'Input adapter', lines: ['normalized HsInputEvent']},
          {title: 'FocusManager', lines: ['focused-parent chain']},
          {title: 'CollectionView', lines: ['row/item resolution']},
          {title: 'Interactions', lines: ['animate or queue'], role: 'success'},
        ],
      },
      {
        id: 'pointer',
        title: 'Wheel / drag',
        role: 'info',
        steps: [
          {title: 'Pointer adapter', lines: ['hit test target']},
          {title: 'Scroll controller', lines: ['design-space delta']},
          {title: 'Row / layout', lines: ['virtual positions']},
          {title: 'Visible window', lines: ['cells + indicator'], role: 'success'},
        ],
      },
    ],
    notes: [
      {
        role: 'warning',
        text: 'Key input is focus-first; continuous scroll input is geometry-first. Both converge on row/layout virtual positions.',
      },
    ],
  }),
];
