import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, copyFile, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from 'vite';
import {
  clonePreparedContractRigRuntime,
  createMaterializationPlan,
  materializeContractRigRuntime,
  parseMaterializeRuntimeArguments,
} from '../runner/materialize-runtime.mjs';

test('materialization installs the selected framework as a local npm package before integration', () => {
  const plan = createMaterializationPlan('/tmp/framework-checkout');
  assert.deepEqual(plan[0], { command: 'npm', args: ['ci', '--ignore-scripts'] });
  assert.deepEqual(plan[1], { command: 'npm', args: [
    'install', '--save-dev', '--ignore-scripts', '--no-audit', '--no-fund', '/tmp/framework-checkout',
  ] });
  assert.deepEqual(plan[2].args.slice(1), ['sdk:install']);
});

test('monorepo materialization links the selected candidate after install and before invoking hst', async (t) => {
  const frameworkRoot = await mkdtemp(path.join(tmpdir(), 'candidate-framework-'));
  t.after(() => rm(frameworkRoot, { recursive: true, force: true }));
  await mkdir(path.join(frameworkRoot, 'packages/tools'), { recursive: true });
  await writeFile(path.join(frameworkRoot, 'packages/tools/package.json'), '{"name":"@tantawowa/hosanna-tools"}\n');
  const calls = [];
  const runtime = await materializeContractRigRuntime({
    frameworkRoot,
    execute: async (command, args, options) => calls.push({ command, args, cwd: options.cwd }),
  });
  try {
    assert.deepEqual(calls.map(({ command, args }) => ({ command, args })), [
      { command: 'npm', args: ['ci', '--ignore-scripts'] },
      { command: 'npm', args: ['install', '--save-dev', '--ignore-scripts', '--no-audit', '--no-fund', frameworkRoot] },
      {
        command: process.execPath,
        args: [path.join(frameworkRoot, 'scripts/monorepo.mjs'), 'link-consumer', runtime.runtimeRoot],
      },
      {
        command: process.execPath,
        args: [
          'node_modules/@tantawowa/hosanna-tools/dist/cli.js',
          'sdk:install',
        ],
      },
      {
        command: process.execPath,
        args: [path.join(frameworkRoot, 'scripts/monorepo.mjs'), 'link-consumer', runtime.runtimeRoot],
      },
      {
        command: process.execPath,
        args: ['scripts/sync-button-shadow-fixtures.mjs', '--fixture-root', '.button-shadow-fixtures'],
      },
    ]);
    assert.ok(calls.every(({ cwd }) => cwd === runtime.runtimeRoot));
  } finally {
    await runtime.cleanup();
  }
});

test('candidate link failure prevents falling back to a registry hst', async (t) => {
  const frameworkRoot = await mkdtemp(path.join(tmpdir(), 'unbuilt-framework-'));
  t.after(() => rm(frameworkRoot, { recursive: true, force: true }));
  await mkdir(path.join(frameworkRoot, 'packages/tools'), { recursive: true });
  await writeFile(path.join(frameworkRoot, 'packages/tools/package.json'), '{}\n');
  const calls = [];
  await assert.rejects(materializeContractRigRuntime({
    frameworkRoot,
    execute: async (_command, args, { cwd }) => {
      calls.push({ args, cwd });
      if (args.includes('link-consumer')) throw new Error('Build tools before linking');
    },
  }), /Build tools before linking/);
  assert.equal(calls.length, 3);
  assert.equal(calls.some(({ args }) => args.includes('sdk:install')), false);
  await assert.rejects(access(calls[0].cwd));
});

test('a materialized host installs and executes candidate tools before and after SDK reconciliation', async (t) => {
  const frameworkRoot = await mkdtemp(path.join(await realpath(tmpdir()), 'linked-framework-'));
  t.after(() => rm(frameworkRoot, { recursive: true, force: true }));
  await mkdir(path.join(frameworkRoot, 'scripts'), { recursive: true });
  await writeFile(path.join(frameworkRoot, 'scripts/monorepo.mjs'),
    await readFile(new URL('../../../scripts/monorepo.mjs', import.meta.url)));
  await writeFile(path.join(frameworkRoot, 'monorepo.json'), JSON.stringify({ packages: [
    { id: 'tools', name: '@tantawowa/hosanna-tools', path: 'packages/tools', kind: 'npm' },
    { id: 'eslint-plugin', name: '@tantawowa/hosanna-eslint-plugin', path: 'packages/eslint-plugin' },
    { id: 'supported-apis', name: '@tantawowa/hosanna-supported-apis', path: 'packages/supported-apis' },
  ] }));
  const candidate = path.join(frameworkRoot, 'packages/tools');
  await mkdir(path.join(candidate, 'dist'), { recursive: true });
  await writeFile(path.join(candidate, 'package.json'), JSON.stringify({
    name: '@tantawowa/hosanna-tools', version: '1.0.0', files: ['dist'], bin: { hst: 'dist/cli.js' },
  }));
  await writeFile(path.join(candidate, 'dist/cli.js'), `
    const fs = require('node:fs');
    fs.writeFileSync('candidate-hst.json', JSON.stringify(process.argv.slice(2)));
    // Model npm dependency reconciliation during SDK setup replacing the link.
    fs.rmSync('node_modules/@tantawowa/hosanna-tools', { recursive: true, force: true });
    fs.mkdirSync('node_modules/@tantawowa/hosanna-tools/dist', { recursive: true });
    fs.writeFileSync('node_modules/@tantawowa/hosanna-tools/dist/cli.js', 'throw new Error("Registry tools should not execute");');
  `);
  const runtime = await materializeContractRigRuntime({
    frameworkRoot,
    execute: async (command, args, options) => {
      if (command === 'npm') {
        // Keep this contract offline: the install is mocked only for the
        // initial host; candidate packing and npm installation are real.
        await writeFile(path.join(options.cwd, 'package.json'), JSON.stringify({
          name: 'candidate-host', private: true,
          dependencies: { '@tantawowa/hosanna-tools': '1.0.0' },
        }));
        const installed = path.join(options.cwd, 'node_modules/@tantawowa/hosanna-tools/dist');
        await mkdir(installed, { recursive: true });
        await mkdir(path.join(options.cwd, 'node_modules/.bin'), { recursive: true });
        await writeFile(path.join(installed, 'cli.js'), 'throw new Error("Registry tools should not execute");\n');
        if (args[0] === 'ci') await symlink('../@tantawowa/hosanna-tools/dist/cli.js', path.join(options.cwd, 'node_modules/.bin/hst'));
        return;
      }
      // Asset generation is covered by its own fixture contract; this fake
      // npm install only supplies the tooling needed to prove executable resolution.
      if (args[0] === 'scripts/sync-button-shadow-fixtures.mjs') {
        assert.deepEqual(args.slice(1), ['--fixture-root', '.button-shadow-fixtures']);
        return;
      }
      const result = spawnSync(command, args, {
        ...options, env: { ...options.env, npm_config_offline: 'true' }, encoding: 'utf8',
      });
      assert.equal(result.status, 0, result.stderr);
    },
  });
  try {
    assert.equal(await realpath(path.join(runtime.runtimeRoot, 'node_modules/.bin/hst')),
      path.join(await realpath(runtime.runtimeRoot), 'node_modules/@tantawowa/hosanna-tools/dist/cli.js'));
    assert.deepEqual(JSON.parse(await readFile(path.join(runtime.runtimeRoot, 'candidate-hst.json'), 'utf8')), [
      'sdk:install',
    ]);
  } finally {
    await runtime.cleanup();
  }
});

test('exporting a runtime requires keeping it and a GitHub environment file', () => {
  assert.throws(
    () => parseMaterializeRuntimeArguments(['--github-env'], { GITHUB_ENV: '/tmp/github-env' }),
    /--github-env requires --keep/,
  );
  assert.throws(
    () => parseMaterializeRuntimeArguments(['--keep', '--github-env'], {}),
    /GITHUB_ENV is required/,
  );
  assert.deepEqual(
    parseMaterializeRuntimeArguments(['--keep', '--github-env'], { GITHUB_ENV: '/tmp/github-env' }),
    { keep: true, githubEnv: true },
  );
});

test('prepared shard clones reuse dependencies and omit build output', async (t) => {
  const sourceRuntimeRoot = await mkdtemp(path.join(tmpdir(), 'prepared-runtime-'));
  t.after(() => rm(sourceRuntimeRoot, { recursive: true, force: true }));
  await mkdir(path.join(sourceRuntimeRoot, 'node_modules'), { recursive: true });
  await mkdir(path.join(sourceRuntimeRoot, 'framework', 'src', 'hosanna-ui'), { recursive: true });
  await mkdir(path.join(sourceRuntimeRoot, 'src-generated'), { recursive: true });
  await mkdir(path.join(sourceRuntimeRoot, 'dist'), { recursive: true });
  await writeFile(path.join(sourceRuntimeRoot, 'node_modules/dependency.txt'), 'installed');
  await writeFile(path.join(sourceRuntimeRoot, 'src-generated/generated.ts'), 'generated');
  await writeFile(path.join(sourceRuntimeRoot, 'dist/large-output'), 'output');
  await symlink('framework', path.join(sourceRuntimeRoot, 'hosanna-ui'), 'dir');

  const runtime = await clonePreparedContractRigRuntime({ sourceRuntimeRoot });
  try {
    assert.equal(
      await realpath(path.join(runtime.runtimeRoot, 'node_modules')),
      await realpath(path.join(sourceRuntimeRoot, 'node_modules')),
    );
    assert.equal(
      await realpath(path.join(runtime.runtimeRoot, 'hosanna-ui')),
      await realpath(path.join(sourceRuntimeRoot, 'hosanna-ui')),
    );
    await access(path.join(runtime.runtimeRoot, 'src-generated/generated.ts'));
    await assert.rejects(access(path.join(runtime.runtimeRoot, 'dist/large-output')));
  } finally {
    await runtime.cleanup();
  }
});

test('concurrent shard clones own disjoint Vite caches while sharing installed dependencies', async (t) => {
  const sourceRuntimeRoot = await mkdtemp(path.join(tmpdir(), 'prepared-vite-runtime-'));
  t.after(() => rm(sourceRuntimeRoot, { recursive: true, force: true }));
  const cacheRelativePath = '.hosanna-tools/build/vite-cache';
  await mkdir(path.join(sourceRuntimeRoot, cacheRelativePath), { recursive: true });
  await mkdir(path.join(sourceRuntimeRoot, 'framework'), { recursive: true });
  await writeFile(path.join(sourceRuntimeRoot, cacheRelativePath, 'old-root-metadata.json'), '{}');
  await writeFile(path.join(sourceRuntimeRoot, '.hosanna-tools/source.json'), '{"mode":"shared"}');
  await writeFile(path.join(sourceRuntimeRoot, 'package.json'), '{"name":"vite-cache-contract","private":true}');
  await copyFile(new URL('../../../rigs/vite.config.ts', import.meta.url), path.join(sourceRuntimeRoot, 'vite.config.ts'));
  await symlink(fileURLToPath(new URL('../../../node_modules', import.meta.url)), path.join(sourceRuntimeRoot, 'node_modules'), 'dir');
  await symlink('framework', path.join(sourceRuntimeRoot, 'hosanna-ui'), 'dir');

  const runtimes = await Promise.all([0, 1].map(() => clonePreparedContractRigRuntime({ sourceRuntimeRoot })));
  t.after(() => Promise.all(runtimes.map((runtime) => runtime.cleanup())));
  assert.equal(
    await realpath(path.join(runtimes[0].runtimeRoot, 'node_modules')),
    await realpath(path.join(runtimes[1].runtimeRoot, 'node_modules')),
  );
  const configs = await Promise.all(runtimes.map(({ runtimeRoot }) => resolveConfig({
    root: runtimeRoot,
    configFile: path.join(runtimeRoot, 'vite.config.ts'),
    logLevel: 'silent',
  }, 'serve')));

  // Resolve symlinks before creating caches, so a regression cannot write into
  // the shared dependency installation merely to discover the collision.
  async function physicalPath(target) {
    try {
      return await realpath(target);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return path.join(await physicalPath(path.dirname(target)), path.basename(target));
    }
  }
  const physicalCaches = await Promise.all(configs.map((config) => physicalPath(config.cacheDir)));
  assert.notEqual(physicalCaches[0], physicalCaches[1]);
  await Promise.all(runtimes.map(async ({ runtimeRoot }, index) => {
    await assert.rejects(access(path.join(runtimeRoot, cacheRelativePath, 'old-root-metadata.json')));
    await access(path.join(runtimeRoot, '.hosanna-tools/source.json'));
    assert.ok(physicalCaches[index].startsWith(`${await realpath(runtimeRoot)}${path.sep}`));
    await mkdir(configs[index].cacheDir, { recursive: true });
    await writeFile(path.join(configs[index].cacheDir, 'metadata.json'), `shard-${index}`);
  }));
  assert.deepEqual(await Promise.all(configs.map((config) => readFile(path.join(config.cacheDir, 'metadata.json'), 'utf8'))), [
    'shard-0', 'shard-1',
  ]);
  await runtimes[0].cleanup();
  assert.equal(await readFile(path.join(configs[1].cacheDir, 'metadata.json'), 'utf8'), 'shard-1');
  await access(path.join(runtimes[1].runtimeRoot, 'node_modules/vite/package.json'));
});

test('materialization copies the standalone app, journeys, and test configuration before installation', async () => {
  const calls = [];
  const runtime = await materializeContractRigRuntime({
    frameworkRoot: '/tmp/framework-checkout',
    execute: async (command, args, options) => calls.push({ command, args, cwd: options.cwd }),
  });
  try {
    await access(path.join(runtime.runtimeRoot, 'src/hosanna-ui-examples/ExampleApp.ts'));
    await access(path.join(runtime.runtimeRoot, 'integration/smoke/launch.test.ts'));
    await access(path.join(runtime.runtimeRoot, 'package.json'));
    await access(path.join(runtime.runtimeRoot, 'package-lock.json'));
    await access(path.join(runtime.runtimeRoot, 'tsconfig.integration.json'));
    await access(path.join(runtime.runtimeRoot, 'vitest.integration.config.ts'));
    const runtimePackage = JSON.parse(await readFile(path.join(runtime.runtimeRoot, 'package.json'), 'utf8'));
    assert.equal(runtimePackage.type, undefined);
    const source = await readFile(
      path.join(runtime.runtimeRoot, 'src/hosanna-ui-examples/ExampleApp.ts'),
      'utf8',
    );
    assert.doesNotMatch(source, /hosanna-ui-samples/);
    await assert.rejects(access(path.join(runtime.runtimeRoot, 'node_modules')));
    await assert.rejects(access(path.join(runtime.runtimeRoot, 'hosanna-ui')));
    await assert.rejects(access(path.join(runtime.runtimeRoot, 'src-generated')));
    await assert.rejects(access(path.join(runtime.runtimeRoot, 'dist')));
    await access(path.join(runtime.runtimeRoot, '.button-shadow-fixtures/generate-shadow-assets.mjs'));
    await access(path.join(runtime.runtimeRoot, '.button-shadow-fixtures/assets/offer-arrow.svg'));
    assert.equal(calls.length, 4);
    assert.deepEqual(calls[3].args, [
      'scripts/sync-button-shadow-fixtures.mjs', '--fixture-root', '.button-shadow-fixtures',
    ]);
    assert.ok(calls.every((call) => call.cwd === runtime.runtimeRoot));
  } finally {
    await runtime.cleanup();
  }
});
