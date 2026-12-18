import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = path.resolve(packageRoot, '../..');
const appRoot = path.join(repositoryRoot, 'rigs');
const rigSourceRoot = path.join(appRoot, 'src/hosanna-ui-examples/rigs');
const execFileAsync = promisify(execFile);

async function sourceFiles(root) {
  const entries = await readdir(root, { withFileTypes: true });
  const nested = await Promise.all(entries
    .filter((entry) => !['node_modules', 'dist', 'src-generated', 'out'].includes(entry.name))
    .map((entry) => {
      const target = path.join(root, entry.name);
      return entry.isDirectory() ? sourceFiles(target) : [target];
    }));
  return nested.flat();
}

test('the canonical rigs app is top-level, standalone, and exposes only Roku and browser launch scripts', async () => {
  await Promise.all([
    'package.json',
    'package-lock.json',
    'tsconfig.browser.json',
    'tsconfig.web.json',
    'assets/meta/app.config.json',
    'src/hosanna-ui-examples/ExampleApp.ts',
    'src/hosanna-ui-examples/rigs/ExampleSpringboard.ts',
    'platforms/browser/index.ts',
    'platforms/roku/src/manifest',
  ].map((relativePath) => access(path.join(appRoot, relativePath))));

  await assert.rejects(access(path.join(packageRoot, 'app')));

  const manifest = JSON.parse(await readFile(path.join(appRoot, 'package.json'), 'utf8'));
  assert.equal(manifest.name, '@tantawowa/hosanna-ui-rigs');
  assert.equal(manifest.private, true);
  assert.equal(manifest.engines.node, '>=24.17.0 <25');
  assert.equal(manifest.workspaces, undefined);
  for (const script of [
    'setup',
    'dev:browser',
    'build:browser',
    'build:roku',
    'test:boundary',
    'test:regression',
  ]) {
    assert.equal(typeof manifest.scripts[script], 'string', `missing rigs script ${script}`);
  }

  assert.doesNotMatch(JSON.stringify(manifest.scripts), /hst (?:run|build) (?:ios|apple-tv|android|tizen|webos)/);

  for (const excludedHost of [
    'tsconfig.wear-os.json',
    'tsconfig.apple.json',
    'tsconfig.android.json',
    'tsconfig.android-lib.json',
    'tsconfig.android-bridge.json',
    'tsconfig.tizen.json',
    'tsconfig.webos.json',
    'platforms/apple',
    'platforms/android',
    'platforms/tizen',
    'platforms/webos',
    'platforms/apple/hosanna-watch',
    'platforms/apple/hosanna-ios/HosannaCarPlay.entitlements',
    'platforms/native/apple/watchos.xcconfig',
    'platforms/android/app/src/auto',
    'platforms/android/app/src/wear',
  ]) {
    await assert.rejects(access(path.join(appRoot, excludedHost)));
  }

});

test('the rig and disposable journey host lock the public npm compiler without legacy configuration', async () => {
  for (const root of [appRoot, packageRoot]) {
    const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    const lock = JSON.parse(await readFile(path.join(root, 'package-lock.json'), 'utf8'));
    const version = manifest.devDependencies['@tantawowa/hsc'];
    assert.match(version, /^\d+\.\d+\.\d+$/, `${root} must declare an exact compiler version`);
    assert.equal(lock.packages[''].devDependencies['@tantawowa/hsc'], version);
    const compiler = lock.packages['node_modules/@tantawowa/hsc'];
    assert.equal(compiler.version, version);
    assert.equal(new URL(compiler.resolved).origin, 'https://registry.npmjs.org');
    assert.match(compiler.integrity, /^sha512-/);
    const config = path.join(root, 'hosanna.json');
    if (root === appRoot) {
      assert.deepEqual(JSON.parse(await readFile(config, 'utf8')), { 'solid-entry': 'solid/Screens.tsx' });
    } else {
      await assert.rejects(access(config));
    }
  }
});

test('Roku and browser build products remain local and cannot be staged with the rig source', async () => {
  const generatedPaths = [
    'rigs/.hosanna-tools/source.local.json',
    'rigs/.hosanna-tools/build/vite-cache/deps/_metadata.json',
    'rigs/src-generated/runtime/example.ts',
    'rigs/dist/index.html',
    'rigs/assets/images/rigs/button-shadows/example.9.png',
    'test/roku-effect-native/app/images/shadow-comparison/example.9.png',
    'rigs/out/roku.zip',
    'rigs/node_modules/.cache/example.json',
  ];
  const { stdout } = await execFileAsync(
    'git',
    ['check-ignore', '--no-index', ...generatedPaths],
    { cwd: repositoryRoot, encoding: 'utf8' },
  );
  assert.deepEqual(stdout.trim().split('\n').sort(), generatedPaths.sort());
});

test('the springboard registers concentrated proofs and excludes client sample families', async () => {
  const source = await readFile(path.join(rigSourceRoot, 'ExampleSpringboard.ts'), 'utf8');
  const registrations = [...source.matchAll(/\{\s*label:\s*['"`][^'"`]+['"`],\s*view:/g)];
  assert.ok(registrations.length >= 120, `expected at least 120 registered proofs, found ${registrations.length}`);
  assert.doesNotMatch(source, /wow-samples|sample-apps|Luna|Lumen|NINETY|HosannaChannel/);

  for (const excludedPath of [
    'src/hosanna-ui-examples/sample-apps',
    'src/hosanna-ui-examples/rigs/wow-samples',
  ]) {
    await assert.rejects(access(path.join(appRoot, excludedPath)));
  }
});

test('the runnable app has no stale Wow or removed application-host configuration', async () => {
  const source = await Promise.all([
    'vite.config.ts',
    'tsconfig.roku.json',
    'platforms/roku/bsconfig.json',
  ].map((relativePath) => readFile(path.join(appRoot, relativePath), 'utf8')));
  assert.doesNotMatch(source.join('\n'), /wow-samples|wow-asset-bundles|sample-apps\/(?:car|watch)/i);
});

test('custom supplementary proof classes are registered by the rig app', async () => {
  const appConfig = JSON.parse(await readFile(
    path.join(appRoot, 'assets/meta/app.config.json'),
    'utf8',
  ));
  assert.equal(
    appConfig.classMap.SupplementaryViewSampleHeader,
    '@hs-src/hosanna-ui-examples/rigs/collection-view/SupplementaryViewSamples,SupplementaryViewSampleHeader',
  );
  assert.equal(
    appConfig.classMap.SupplementaryViewSampleFooter,
    '@hs-src/hosanna-ui-examples/rigs/collection-view/SupplementaryViewSamples,SupplementaryViewSampleFooter',
  );
});

test('host manifests use the private rig identity and launch defaults are Roku-only', async () => {
  const hostFiles = await Promise.all([
    'build-config/debug.json',
    'platforms/browser/index.ts',
    'platforms/roku/src/manifest',
  ].map((relativePath) => readFile(path.join(appRoot, relativePath), 'utf8')));
  for (const source of hostFiles) {
    assert.doesNotMatch(source, /Hosanna UI Samples|hosanna-ui-samples/);
  }
  const runConfig = JSON.parse(await readFile(
    path.join(appRoot, '.hosanna-tools/run.json'),
    'utf8',
  ));
  assert.deepEqual(Object.keys(runConfig.defaults.platforms).sort(), ['browser', 'roku']);
  assert.equal(runConfig.defaults.platforms.browser.device, 'rokufhd');
  assert.equal(runConfig.defaults.platforms.roku.target, 'device');
  assert.deepEqual(Object.keys(runConfig.apps), ['browser-emulator']);
});

test('the app and automation have no executable dependency on Hosanna UI Samples', async () => {
  const roots = [
    path.join(appRoot, 'src'),
    path.join(appRoot, 'scripts'),
    path.join(packageRoot, 'runner'),
    path.join(repositoryRoot, 'test/collection-view-contracts/browser-capture'),
  ];
  const files = (await Promise.all(roots.map(sourceFiles))).flat()
    .filter((file) => /\.(?:json|mjs|ts)$/.test(file))
    .filter((file) => !/\.(?:test|spec)\.(?:mjs|ts)$/.test(file));
  const source = (await Promise.all(files.map((file) => readFile(file, 'utf8')))).join('\n');
  assert.doesNotMatch(source, /hosanna-ui-samples|HOSANNA_SAMPLES_ROOT/);
});

test('AGENTS names the framework implementation owner and the proof-only rig boundary', async () => {
  const source = await readFile(path.join(repositoryRoot, 'AGENTS.md'), 'utf8');
  assert.match(source, /Root `src\/` is the Hosanna UI framework source/);
  assert.match(source, /small, concentrated tests that reproduce or prove app-visible Hosanna/);
  assert.match(source, /Add or\s+change framework behavior in those owners, never in a rig/);
  assert.match(source, /`rigs\/` is not framework source/);
});

test('the app boundary validator prepares generated fixtures before validating assets', async () => {
  const { stdout } = await execFileAsync(
    'npm',
    ['run', 'test:boundary'],
    { cwd: appRoot, encoding: 'utf8' },
  );
  assert.match(stdout, /Rig boundary valid:/);
});

test('Keygen fullSource excludes the app and its private regression automation', async () => {
  const manifest = JSON.parse(await readFile(
    path.join(repositoryRoot, 'distribution/manifest.json'),
    'utf8',
  ));
  const { matchFiles } = await import(pathToFileURL(
    path.join(repositoryRoot, 'scripts/source-artifact-manifest.mjs'),
  ));
  const { stdout } = await execFileAsync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard'],
    { cwd: repositoryRoot, encoding: 'utf8' },
  );
  const repositoryFiles = stdout.split('\n').filter(Boolean);
  const privateFiles = repositoryFiles.filter((file) =>
    file.startsWith('rigs/') || file.startsWith('test/rigs/'));
  const shippedFiles = new Set(matchFiles(
    repositoryFiles,
    manifest.fullSource.include,
    manifest.fullSource.exclude,
    manifest.fullSource.forceInclude,
  ));

  assert.ok(privateFiles.some((file) => file.startsWith('rigs/')));
  assert.ok(privateFiles.some((file) => file.startsWith('test/rigs/')));
  assert.deepEqual(privateFiles.filter((file) => shippedFiles.has(file)), []);
});
