import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const integrationRoot = path.join(packageRoot, 'integration');
const springboardPath = path.resolve(
  packageRoot,
  '../../rigs/src/hosanna-ui-examples/rigs/ExampleSpringboard.ts',
);
const expectedFiles = [
  'certification/platform-certification.test.ts',
  'collection/audio-guide-initial-focus.test.ts',
  'collection/epg-data-refresh.test.ts',
  'collection/essential-collection.test.ts',
  'collection/focus-percent.test.ts',
  'collection/focus-transitions.test.ts',
  'collection/leading-edge-rail-focus.test.ts',
  'collection/pinned-header-wake.test.ts',
  'collection/repeat-focus-handover.test.ts',
  'collection/selection.test.ts',
  'collection/solid-cells.test.ts',
  'collection/solid-flex-grid.test.ts',
  'collection/solid-row-focus.test.ts',
  'collection/supplementary-header-long-press.test.ts',
  'collection/variable-width-boundary.test.ts',
  'component-libraries/component-library-assets.test.ts',
  'component-libraries/component-library.test.ts',
  'controls/essential-controls.test.ts',
  'controls/pill-shape-sizing.test.ts',
  'controls/shape-focus-transitions.test.ts',
  'controls/shape-layout-bounds.test.ts',
  'dialogs/dialogs.test.ts',
  'fragments/fragments.test.ts',
  'fragments/layout-cache-bound-geometry.test.ts',
  'fragments/shape-focus-geometry.test.ts',
  'images/animated-image.test.ts',
  'images/images.test.ts',
  'images/video-thumbnails.test.ts',
  'input/input-methods.test.ts',
  'labels/labels.test.ts',
  'layout/essential-layouts.test.ts',
  'navigation/history.test.ts',
  'navigation/nested-pop.test.ts',
  'navigation/solid-journey.test.ts',
  'navigation/solid-navigation.test.ts',
  'navigation/solid-tabs.test.ts',
  'scenegraph/button-shadows.test.ts',
  'scenegraph/field-contract.test.ts',
  'scenegraph/poster-effect.test.ts',
  'scenegraph/solid-tsx.test.ts',
  'scenegraph/task-initialization.test.ts',
  'scenegraph/video-task.test.ts',
  'smoke/launch.test.ts',
  'video/live-timeline.test.ts',
  'viewmodel/view-model-binding.test.ts',
];

async function filesUnder(root) {
  const entries = await readdir(root, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const target = path.join(root, entry.name);
    return entry.isDirectory() ? filesUnder(target) : [target];
  }));
  return files.flat();
}

test('the semantic cut is exactly 45 Roku/browser files and 101 static declarations', async () => {
  const files = (await filesUnder(integrationRoot))
    .filter((file) => file.endsWith('.test.ts'))
    .map((file) => path.relative(integrationRoot, file))
    .sort();
  assert.deepEqual(files, expectedFiles);

  const sources = await Promise.all(files.map((file) => readFile(path.join(integrationRoot, file), 'utf8')));
  const declarations = sources.flatMap((source) => [
    ...source.matchAll(/^\s*test(?:\.(?:runIf|skipIf)\([^)]*\))?\(/gm),
  ]);
  assert.equal(declarations.length, 101);
});

test('all 67 journey launch aliases are registered by the canonical rig springboard', async () => {
  const files = (await filesUnder(integrationRoot)).filter((file) => file.endsWith('.test.ts'));
  const aliases = new Set();
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    const rigConstants = Object.fromEntries(
      [...source.matchAll(/const\s+(\w*RIG\w*)\s*=\s*['"]([^'"]+)['"]/g)]
        .map((match) => [match[1], match[2]]),
    );
    for (const match of source.matchAll(/openRig\(\s*hs,\s*(?:['"]([^'"]+)['"]|(\w+))/g)) {
      const alias = match[1] ?? rigConstants[match[2]];
      assert.ok(alias, `Unable to resolve rig alias in ${file}`);
      aliases.add(alias);
    }
  }
  assert.equal(aliases.size, 67);

  const springboard = await readFile(springboardPath, 'utf8');
  for (const alias of aliases) {
    const escapedAlias = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.ok(
      new RegExp(`view:\\s*${escapedAlias}\\b`).test(springboard)
        || springboard.includes(`label: '${alias}'`)
        || springboard.includes(`label: "${alias}"`),
      `${alias} is not launch-registered`,
    );
  }
});

test('the semantic suite excludes external, client, visual-baseline, and PR1-owned boundaries', async () => {
  const files = await filesUnder(integrationRoot);
  const relativeFiles = files.map((file) => path.relative(integrationRoot, file));
  const source = (await Promise.all(files.map((file) => readFile(file, 'utf8')))).join('\n');

  assert.equal(relativeFiles.some((file) => /long-press-header-matrix|repeat-focus-lifecycle-matrix/.test(file)), false);
  assert.doesNotMatch(source, /hosanna-ui-samples|HS_UPDATE_SCREENSHOTS|toMatchScreenshot|HOSANNA_SAMPLES_ROOT/);
  assert.doesNotMatch(source, /\b(?:Wow|Lumen|Luna|Ninety)\b/);
  // Journeys use the Hosanna command plane even when a proof is target-specific.
  const journeySource = (await Promise.all(files
    .filter(file => path.basename(file) !== 'hosanna-test.config.ts')
    .map(file => readFile(file, 'utf8')))).join('\n');
  assert.doesNotMatch(journeySource, /\b(?:adb|tizen|webos|android-tv)\b/i);
  assert.doesNotMatch(source, /\b(?:apple-tv|ios|android)\b/i);
  assert.doesNotMatch(source, /performance\.now\(|baseline|comparator|external media/i);
});

test('journeys reset persistent state and each own their one required launch', async () => {
  const configSource = await readFile(path.join(integrationRoot, 'hosanna-test.config.ts'), 'utf8');
  const rigSource = await readFile(path.join(integrationRoot, 'support/rig.ts'), 'utf8');
  const smokeSource = await readFile(path.join(integrationRoot, 'smoke/launch.test.ts'), 'utf8');

  assert.match(configSource, /await hs\.registry\.clear\(\)/);
  assert.doesNotMatch(configSource, /await hs\.app\.(?:deepLink|relaunch)\(/);
  assert.equal([...rigSource.matchAll(/await hs\.app\.deepLink\(/g)].length, 1);
  assert.equal([...smokeSource.matchAll(/await hs\.app\.deepLink\(/g)].length, 1);
  assert.match(rigSource, /\(\) => hs\.app\.status\(\)/);
  assert.doesNotMatch(rigSource, /await hs\.app\.relaunch\(\)/);
});
