// These reviewed interactions use the same pinned blobs as the launch
// checks, with their own ordered event and motion comparisons.
const nested = {
  resolution: 'hd',
  catalogId: 'nested-forward-focus-probe',
  components: [
    'FwdContainer.xml',
    'LinksScene.xml',
    'ProbeButton.xml',
    'ProbeGallery.xml',
    'ProbeList.xml',
    'ProbeScene.xml',
  ],
};
const inputs = (keys, spacing) => keys.split(' ').map((key, i) => ({ key, atMs: i * spacing, holdMs: 50 }));
const slideKeys =
  'Right Right Left Left Right Right2 Left Left Left Right_Left Left Play Left Fwd Left Right Left Right Left';
const slide = { Right2: 'right right', Right_Left: 'right left', Fwd: 'fastforward' };

export const focusCases = new Map([
  [
    'nested-forward-focus-probe',
    {
      ...nested,
      deviceVariant: 'gallery-os16.0',
      engineVariant: 'gallery',
      steps: [{ stop: /\|MANUAL\|keys$/, inputs: inputs('right right down down down up', 350) }],
      stop: /^PROBE\|state after-up /,
    },
  ],
  [
    'nested-forward-focus-probe-links',
    {
      ...nested,
      deviceVariant: 'links-os16.0',
      engineVariant: 'links',
      launch: { mode: 'links' },
    },
  ],
  [
    'detached-focus-adoption-probe',
    {
      resolution: 'hd',
      deviceVariant: 'os16.1',
      components: [
        'ChildView.xml',
        'KeyGroup.xml',
        'PlainRow.xml',
        'PlainRowView.xml',
        'ProbeScene.xml',
        'RowView.xml',
        'SelfKey.xml',
        'SelfRow.xml',
        'SimpleItem.xml',
      ],
      steps: Array.from({ length: 26 }, () => ({ stop: /\|await\|Play\|$/, key: 'play' })),
      stop: /\|done\|$/,
      timeout: 65_000,
    },
  ],
  [
    'panelset-slide-probe',
    {
      resolution: 'hd',
      deviceVariant: 'os16.0',
      components: ['ProbePanel.xml', 'ProbeScene.xml'],
      steps: slideKeys.split(' ').map(key => ({
        stop: new RegExp('^PROBE[|]await[|]' + key + '$'),
        inputs: inputs(slide[key] ?? key.toLowerCase(), 150),
      })),
      timeout: 90_000,
    },
  ],
]);
for (const mode of ['bounce', 'bounceDirect', 'noUnfocus', 'chainGate', 'forward']) {
  focusCases.set('panelset-bounce-focus-probe-' + mode, {
    catalogId: 'panelset-bounce-focus-probe',
    resolution: 'hd',
    deviceVariant: 'os16.0.4',
    components: ['DetailPanel.xml', 'ProbeLog.brs', 'ProbeScene.xml'],
    launch: { case: mode },
    steps: [{ stop: /\|ready\|/, inputs: inputs(mode === 'forward' ? 'right left right down' : 'right down', 600) }],
    stop: mode === 'noUnfocus' ? /\|state\|.*details\[F\]=details/ : /\|item\|.*itemFocused=1$/,
  });
}
