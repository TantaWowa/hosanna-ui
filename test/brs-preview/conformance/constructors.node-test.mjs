import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildConstructorProbe, inventory, packages } from './constructors.mjs';
import { runSimulator } from './simulators.mjs';

const modules = process.env.BRS_ENGINE_MODULES;

function prepare(id) {
  const probe = buildConstructorProbe(id);
  assert.equal(createHash('sha256').update(probe.zip).digest('hex'), packages[id].sha, id);
  return probe;
}

test('the original 72 names retain their measured package and baseline', () => {
  assert.equal(new Set(inventory.map(row => row[0])).size, 72);
  assert.equal(inventory.filter(row => row[1] === 'Missing').length, 44);
  assert.equal(inventory.filter(row => row[1] === 'Partial').length, 28);
  assert.deepEqual(
    inventory.filter(row => row[3] === undefined).map(row => row[0]),
    ['ChannelStore']
  );
  for (const id of Object.keys(packages)) prepare(id);
});

// A returned invalid is a real observation. Never interpret a lost log line
// as an unsupported type or an exception as a successful abstract base test.
function compare(name, expected, lines) {
  const rows = lines
    .map(line => line.split('|'))
    .filter(
      ([tag, node, kind]) => tag === 'PROBE' && node === name && ['created', 'exception', 'missing'].includes(kind)
    );
  assert.equal(rows.length, 1, name + ' needs one constructor result');
  const [, , kind, subtype, parent] = rows[0];
  assert.equal(rows[0].length, kind === 'created' ? 5 : 3, name + ' has an incomplete result');
  if (kind === 'created') assert.ok(subtype, name + ' needs a subtype');
  const base = lines.includes('Only base SceneGraph behavior is available for ' + name);
  const actual =
    kind === 'created'
      ? (name === subtype ? '' : subtype + ' / ') + (parent || 'empty')
      : kind === 'missing'
        ? 'invalid'
        : 'exception';
  if (expected === undefined) return 'Unmeasured (' + actual + ')';
  if (expected === actual) return base ? 'Base' : 'Match';
  if (actual === 'exception' || actual === 'invalid') return 'Unsupported (' + actual + ')';
  return 'Mismatch (' + actual + ')';
}

test('matching ancestry, a base warning, a different subtype, an unavailable API and no device are distinct', () => {
  const created = 'PROBE|InfoPane|created|InfoLabel|Group';
  const warning = 'Only base SceneGraph behavior is available for InfoPane';
  assert.equal(compare('InfoPane', 'InfoLabel / Group', [created]), 'Match');
  assert.equal(compare('InfoPane', 'InfoLabel / Group', [warning, created]), 'Base');
  assert.equal(compare('InfoPane', 'Group', [created]), 'Mismatch (InfoLabel / Group)');
  assert.equal(compare('InfoPane', undefined, [created]), 'Unmeasured (InfoLabel / Group)');
  assert.equal(compare('DialogBase', 'invalid', ['PROBE|DialogBase|missing']), 'Match');
  assert.equal(compare('DialogBase', 'invalid', ['PROBE|DialogBase|exception']), 'Unsupported (exception)');
  assert.equal(compare('BifDisplay', 'Group', ['PROBE|BifDisplay|missing']), 'Unsupported (invalid)');
  assert.throws(() => compare('InfoPane', 'Group', ['PROBE|InfoPane|created|InfoLabel']), /incomplete result/);
  assert.throws(() => compare('InfoPane', 'Group', []), /one constructor result/);
  assert.throws(() => compare('InfoPane', 'Group', [created, created]), /one constructor result/);
});

test('replay all 72 HD constructors in both Edge previews', { skip: !modules, timeout: 90_000 }, async t => {
  const runs = {};
  for (const id of Object.keys(packages)) {
    const output = mkdtempSync(join(tmpdir(), 'sg-constructors-'));
    t.after(() => rmSync(output, { recursive: true, force: true }));
    const probe = prepare(id);
    runs[id] = {};
    for (const simulator of ['hosanna', 'engine']) {
      const { lines } = await runSimulator({ probe, simulator, modules, output });
      assert.equal(lines[0], 'PROBE|start');
      assert.equal(lines.at(-1), 'PROBE|done');
      runs[id][simulator] = lines;
    }
  }

  // Protect what worked on e3d0842 without treating its gaps as requirements.
  const shared = new Set([
    'DialogBase', 'StdDlgGraphicItem', 'StdDlgItemGroup',
    'StandardDialog', 'StandardKeyboardDialog', 'StandardPinPadDialog', 'StandardProgressDialog',
    'StdDlgActionCardItem', 'StdDlgBulletTextItem', 'StdDlgButton', 'StdDlgButtonArea', 'StdDlgContentArea',
    'StdDlgCustomItem', 'StdDlgDeterminateProgressItem', 'StdDlgKeyboardItem', 'StdDlgMultiStyleTextItem',
    'StdDlgProgressItem', 'StdDlgSideCardArea', 'StdDlgTextItem', 'StdDlgTitleArea',
    'Audio', 'SoundEffect',
    'AnimatedImage', 'Effect', 'RSGPalette', 'FloatArrayFieldInterpolator',
    'DynamicCustomKeyboard', 'DynamicKeyboard', 'DynamicKeyGrid', 'DynamicMiniKeyboard',
    'DynamicPinPad', 'ParentalControlPinPad', 'VoiceTextEditBox',
    'Video', 'TrickPlayBar', 'ProgressBar',
  ]);
  const baseOnly = new Set(['MonospaceLabel', 'TimeGrid']);
  const counts = { hosanna: {}, engine: {} };
  for (const [name, previous, id, device] of inventory) {
    const hosanna = compare(name, device, runs[id].hosanna);
    const engine = compare(name, device, runs[id].engine);
    t.diagnostic('| ' + [name, previous, id, device ?? 'Unmeasured', hosanna, engine].join(' | ') + ' |');
    for (const [source, result] of Object.entries({ hosanna, engine })) {
      const status = result.split(' ')[0];
      counts[source][status] = (counts[source][status] ?? 0) + 1;
    }
    if (baseOnly.has(name)) assert.ok(['Match', 'Base'].includes(hosanna), name + ' ' + hosanna);
    if (previous === 'Partial' || shared.has(name) || name === 'ZoomRowList' || name === 'ComponentLibrary') {
      assert.equal(hosanna, 'Match', name);
    }
  }
  t.diagnostic(JSON.stringify(counts));
});
