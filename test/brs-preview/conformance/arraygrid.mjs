// Each run uses the original probe and the same input plan on both previews.
// Reference packages and raw recordings stay in the pinned external checkout.
import sharp from 'sharp';

const fhd = { resolution: 'fhd', timeout: 35_000 };
const down = { stop: /\|await\|Down\|/, key: 'down' };
const grid = { resolution: 'hd', components: ['ProbeScene.xml', 'ProbeItem.xml'] };

// These four grids print the same twelve prompts. The package drives the
// intervening jumps, animation and skipFocusAnimations writes itself.
const gridKeys = [
  'Right',
  'Right',
  'Right',
  'Left',
  'Down',
  'Down',
  'Down',
  'Down_Down',
  'HoldDown',
  'Up',
  'HoldRight',
  'Down',
];
function gridStep(prompt) {
  const stop = new RegExp('^PROBE\\|await\\|' + prompt + '$');
  if (prompt === 'Down_Down') return { stop, inputs: [{ key: 'down' }, { key: 'down', atMs: 150 }] };
  if (prompt.startsWith('Hold')) return { stop, inputs: [{ key: prompt.slice(4).toLowerCase(), holdMs: 1200 }] };
  return { stop, key: prompt.toLowerCase() };
}

function shortRow(style) {
  const landed = /^PROBE\|rowItemFocused=/;
  const move = key => ({ stop: landed, key });
  // Floating focus arrives at the end of the short row. The rejected Right
  // has no callback, so wait for the following Down in that case.
  const horizontal =
    style === 'floatingFocus'
      ? [{ stop: landed, inputs: [{ key: 'right' }, { key: 'down', atMs: 800 }] }]
      : [move('right'), move('down')];
  return {
    catalogId: 'rowlist-short-row-probe',
    resolution: 'hd',
    components: ['ProbeScene.xml', 'ProbeCell.xml'],
    launch: { style },
    deviceVariant: style + '-os16.0',
    deviceOnly: true,
    ...(style === 'fixedFocusWrap' && { image: 'device-wrap-short-row-right.jpg', focusFrame: 8 }),
    ...(style === 'fixedFocus' && { image: 'device-fixed-back-to-short-row.jpg', focusFrame: 10 }),
    skipped: ['Before the device ready marker, individual fractional progress values and unrecorded engine baseline'],
    steps: [
      { stop: /^PROBE\|ready\|/, key: 'right' },
      ...Array(4).fill(move('right')),
      move('down'),
      ...horizontal,
      move('up'),
      move('up'),
    ],
    stop: landed,
    timeout: 20_000,
  };
}

function selection(variant) {
  const selected = /\|itemSelected=/;
  const pair = (key, atMs, stop = selected) => ({
    stop,
    inputs: [
      { key, holdMs: 40 },
      { key: 'select', atMs },
    ],
  });
  const first = pair('right', 90, /\|MANUAL\|press$/);
  const queued = {
    stop: selected,
    inputs: [
      { key: 'left', holdMs: 40 },
      { key: 'left', atMs: 80, holdMs: 40 },
      { key: 'select', atMs: 160 },
    ],
  };
  return {
    ...grid,
    catalogId: 'grid-ok-midmotion-probe',
    deviceVariant: variant + '-os16.0',
    deviceOnly: true,
    skipped: ['Initial focus before movement, individual fractional progress values and unrecorded engine baseline'],
    steps:
      variant === 'rest'
        ? [first, pair('right', 650), { stop: selected, key: 'select' }]
        : [first, pair('right', 180), pair('down', 90), queued],
    stop: selected,
  };
}

const listKeys = ['Down', 'Down', 'Down', 'Down', 'Down_Down', 'HoldDown', 'Up', 'Down'];

const rowKeys = ['Right', 'Right', 'Left', 'Down', 'Down', 'Up', 'Down_Down', 'HoldRight', 'HoldDown', 'Down', 'Right'];
const zoomStart = /\|step\|57 list:ZR$/;

export const arrayGridCases = new Map([
  [
    'rowlist-focus-motion-probe',
    {
      ...grid,
      components: ['ProbeScene.xml', 'ProbeRowItem.xml'],
      deviceVariant: 'os16.0',
      timeout: 155_000,
      steps: Array(3).fill(rowKeys).flat().map(gridStep),
      stop: zoomStart,
      skipped: [
        'ZoomRowList starts at step 57. Compare discrete RowList callbacks separately from fractional samples.',
      ],
    },
  ],
  [
    'list-focus-motion-probe',
    {
      ...grid,
      deviceVariant: 'os16.0',
      timeout: 165_000,
      steps: Array(4).fill(listKeys).flat().map(gridStep),
      skipped: ['Per-frame positions and percentages. Check discrete callbacks by numbered list step.'],
    },
  ],
  [
    'focus-motion-edge-probe',
    {
      ...grid,
      components: [...grid.components, 'ProbeScene.brs'],
      assets: ['images/circle-400x200.png'],
      deviceVariant: 'os16.0',
      timeout: 30_000,
      stop: /^PROBE\|\d+\|done$/,
      skipped: ['Poster sizes, startup timing and exact fractional progress at timer callbacks'],
    },
  ],
  [
    'grid-focus-motion-probe',
    {
      ...grid,
      deviceVariant: 'os16.0',
      timeout: 210_000,
      steps: Array(4).fill(gridKeys).flat().map(gridStep),
      skipped: ['Per-frame focus percentages and axis samples. Compare discrete callbacks by numbered step.'],
    },
  ],
  ['grid-ok-midmotion-probe', selection('midmotion')],
  ['grid-ok-midmotion-probe-rest', selection('rest')],
  ...['fixedFocusWrap', 'fixedFocus', 'floatingFocus'].map(style => [
    'rowlist-short-row-probe-' + style,
    shortRow(style),
  ]),
  [
    'rowlist-empty-row-probe',
    {
      ...fhd,
      deviceVariant: 'os16.0',
      components: ['ProbeScene.xml', 'RowItem.xml'],
      steps: [down, down],
      stop: /\|done\|end\|/,
    },
  ],
  [
    'rowlist-row-removal-probe',
    {
      ...fhd,
      timeout: 55_000,
      components: ['ProbeScene.xml', 'ProbeItem.xml'],
      steps: [down, down],
      stop: /\|done\|end\|/,
      skipped: ['Recycled instance numbers and other cells outside the removed banner and its replacement'],
    },
  ],
  [
    'focus-populate-buttons-probe-grid',
    {
      ...fhd,
      catalogId: 'focus-populate-buttons-probe',
      deviceVariant: 'os16.0',
      components: ['ProbeScene.xml', 'ProbeCell.xml', 'ProbeLog.brs', 'ProbeButtonGroup.xml', 'ProbeIconButton.xml'],
      stop: /\|A6\|settled\|/,
      skipped: ['Button focus after the grid checks (B1–B4)'],
    },
  ],
]);

// A different refresh rate changes the number and value of fractional
// samples. Retain the moving axis, every integer landing, and callback order.
function motionEvents(lines) {
  const events = [];
  for (const line of lines) {
    const sample = /^(currFocusColumn|currFocusRow)=(-?\d+\.\d+(?:e[+-]?\d+)?)$/i.exec(line);
    if (sample && !Number.isInteger(Number(sample[2]))) {
      const moving = sample[1] + '=moving';
      if (events.at(-1) !== moving) events.push(moving);
    } else events.push(line);
  }
  return events;
}

// Keep each step independent. A missed callback in one move must not shift
// the comparison of the next 70 steps. Even rejected keys have a named step.
function gridMotion(lines, rows = false) {
  const steps = [['setup']];
  for (const line of lines) {
    if (rows && zoomStart.test(line)) break;
    const [, seq, time, kind, value = ''] = line.split('|');
    if (kind === 'step') steps.push([value]);
    else if (seq === 'await') steps.at(-1).push('await ' + time);
    else if (seq === 'done') steps.push(['done']);
    else if (
      (kind === 'lf' && (steps.length === 1 || !/\.currFocus(Row|Column)=/.test(value))) ||
      (kind === 'item' && /\.(itemHasFocus|rowHasFocus)=/.test(value))
    ) {
      steps.at(-1).push(value);
    }
  }
  const outcomes = steps
    .filter(([step]) => /^\d+ (list|key|hold|act):/.test(step))
    .map(([step, ...fields]) =>
      [step, ...fields.filter(field => field.includes(rows ? '.rowItemFocused=' : '.itemFocused='))].join(' ')
    );
  return { events: steps.map(fields => fields.join(' | ')), outcomes };
}

// Compare the destinations separately so that a correct itemSelected value
// cannot conceal an absent scroll or an out-of-order itemFocused callback.
export function arrayGridTrace(id, lines) {
  const plan = arrayGridCases.get(id);
  if (id === 'grid-focus-motion-probe' || id === 'list-focus-motion-probe') return gridMotion(lines);
  if (id === 'rowlist-focus-motion-probe') return gridMotion(lines, true);
  if (id === 'focus-motion-edge-probe') {
    const rows = lines.map(line => line.replace(/^PROBE\|(?:\d+\|)?/, ''));
    const start = rows.indexOf('case|A focus taken mid-motion');
    const events =
      start < 0
        ? []
        : rows
            .slice(start)
            .filter(line => !line.startsWith('poster|'))
            .map(line =>
              line.replace(/currFocusRow=(\d+\.\d+)/, (match, value) =>
                Number(value) > 0 && Number(value) < 3 ? 'currFocusRow=moving' : match
              )
            );
    return { events, outcomes: events.filter(event => event.includes('|itemFocused=')) };
  }
  if (plan.catalogId === 'rowlist-short-row-probe') {
    const start = lines.findIndex(line => line.startsWith('PROBE|ready|'));
    const events = motionEvents(start < 0 ? [] : lines.slice(start).map(line => line.slice(6)));
    return { events, outcomes: events.filter(event => event.startsWith('rowItemFocused=')) };
  }
  if (plan.catalogId === 'grid-ok-midmotion-probe') {
    const fields = lines.map(line => line.replace(/^PROBE\|\d+\|/, ''));
    let start = fields.indexOf('MANUAL|press') + 1;
    if (!start) return { events: [], outcomes: [] };
    while (/^(currFocusRow|currFocusColumn|itemFocused)=0$/.test(fields[start])) start++;
    const events = motionEvents(fields.slice(start));
    return { events, outcomes: events.filter(event => event.startsWith('itemSelected=')) };
  }

  const rows = lines.map(line => line.replace(/^PROBE\|(?:(?:\d+|---)\|)?/, ''));
  if (plan.catalogId === 'focus-populate-buttons-probe') {
    const events = rows.filter(row => /^A[1-6]\|/.test(row));
    return { events, outcomes: events.filter(row => row.includes('|settled|')) };
  }
  if (id === 'rowlist-row-removal-probe') {
    const events = rows
      .filter(row => {
        const [phase, , item = ''] = row.split('|');
        if (['create', 'remove', 'await'].includes(phase)) return true;
        if (!['before', 'removed', 'down'].includes(phase)) return false;
        return (
          item.startsWith('list ') ||
          item.includes(' title=recommended-0 ') ||
          (phase === 'before' && item.includes(' title=banner-0 '))
        );
      })
      .map(row => row.replace(/\|item\d+ title=/, '|title='));
    return { events, outcomes: events.filter(row => row.includes('|list rows=')) };
  }
  const events = rows.filter(row => !row.startsWith('boot|'));
  return { events, outcomes: events.filter(row => row.includes('|state|')) };
}

// The first short row sits at y=120..219 in this HD fixture. Count long white
// edges in its band, ignoring the caption and the much shorter cell labels.
export async function shortRowRing(image) {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== 1280 || info.height !== 720 || info.channels !== 3) throw new Error('Expected an HD frame');
  const cols = new Uint16Array(info.width);
  const rows = [];
  for (let y = 80; y < 260; y++) {
    let count = 0;
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 3;
      if (data[i] >= 170 && data[i + 1] >= 170 && data[i + 2] >= 170) {
        count++;
        cols[x]++;
      }
    }
    if (count > 100) rows.push(y);
  }
  const left = cols.findIndex(count => count > 70);
  const right = cols.findLastIndex(count => count > 70);
  if (left === -1 || right - left < 100 || !rows.length || rows.at(-1) - rows[0] < 70) return;
  return [left, rows[0], right - left + 1, rows.at(-1) - rows[0] + 1];
}
