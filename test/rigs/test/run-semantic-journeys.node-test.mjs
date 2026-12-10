import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createBalancedJourneyShards,
  createShardEnvironment,
  createSpawnOptions,
  createSemanticJourneyPlan,
  parseSemanticJourneyArguments,
  runDisposableSemanticJourneys,
  runSemanticJourneyShards,
  terminateProcessTree,
} from '../runner/run-semantic-journeys.mjs';
test('semantic subprocesses own their descendants and terminate the whole process tree', () => {
  assert.equal(createSpawnOptions({ cwd: '/runtime' }, 'darwin').detached, true);
  assert.equal(createSpawnOptions({ cwd: 'C:\\runtime' }, 'win32').detached, false);

  const groupSignals = [];
  terminateProcessTree(
    { pid: 1234 },
    'SIGINT',
    { platform: 'darwin', kill: (pid, signal) => groupSignals.push([pid, signal]) },
  );
  assert.deepEqual(groupSignals, [[-1234, 'SIGINT']]);

  const childSignals = [];
  terminateProcessTree(
    { pid: 5678, kill: (signal) => childSignals.push(signal) },
    'SIGTERM',
    { platform: 'win32' },
  );
  assert.deepEqual(childSignals, ['SIGTERM']);
});

for (const [name, exitOnSignal] of [
  ['reaps a detached Vitest child that ignores SIGTERM before finishing', false],
  ['remains failed when the Vitest child exits cleanly after SIGTERM', true],
]) test(`cancellation ${name}`, {
  skip: process.platform === 'win32',
  timeout: 15_000,
}, async (t) => {
  const runtimeRoot = await mkdtemp(path.join(os.tmpdir(), 'hosanna-cancellation-test-'));
  const lockPath = path.join(runtimeRoot, 'owned-child.lock');
  const runnerUrl = new URL('../runner/run-semantic-journeys.mjs', import.meta.url).href;
  let runner;
  let childPid;
  let output = '';
  let exited;
  let receivedSignal;
  const signalled = new Promise((resolve) => { receivedSignal = resolve; });
  const deadline = async (promise, timeoutMs, message) => {
    let timer;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), timeoutMs); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    await mkdir(path.join(runtimeRoot, 'node_modules/vitest'), { recursive: true });
    await writeFile(path.join(runtimeRoot, 'node_modules/vitest/vitest.mjs'), `
      import { writeFileSync } from 'node:fs';
      writeFileSync(${JSON.stringify(lockPath)}, JSON.stringify({ pid: process.pid }), { flag: 'wx' });
      process.on('SIGTERM', () => {
        console.log('STUB_SIGTERM');
        if (${exitOnSignal}) process.exit(0);
      });
      setInterval(() => {}, 1000);
      console.log('STUB_READY ' + process.pid);
    `);
    runner = spawn(process.execPath, ['--input-type=module', '-e', `
      import { runSemanticJourneysInRuntime } from ${JSON.stringify(runnerUrl)};
      try {
        await runSemanticJourneysInRuntime({ runtimeRoot: ${JSON.stringify(runtimeRoot)}, prepared: true });
      } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
      }
    `], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    exited = new Promise((resolve) => runner.once('exit', (code, signal) => resolve({ code, signal })));
    const ready = new Promise((resolve, reject) => {
      runner.once('error', reject);
      runner.stdout.on('data', (chunk) => {
        output += chunk;
        if (output.includes('STUB_SIGTERM')) receivedSignal();
        const match = output.match(/STUB_READY (\d+)/);
        if (match) resolve(Number(match[1]));
      });
    });
    runner.stderr.on('data', (chunk) => { output += chunk; });
    childPid = await deadline(ready, 5_000, 'stub Vitest child did not become ready');
    assert.equal(JSON.parse(await readFile(lockPath, 'utf8')).pid, childPid);
    t.diagnostic(`Test-owned runner PID ${runner.pid}; child PID ${childPid}.`);
    process.kill(runner.pid, 'SIGTERM');
    await deadline(signalled, 2_000, 'SIGTERM did not reach the stub Vitest child');
    if (!exitOnSignal) process.kill(runner.pid, 'SIGTERM');
    const result = await deadline(exited, 8_000, 'cancelled runner left its lock-owning Vitest child alive');
    assert.match(output, /STUB_SIGTERM/);
    assert.equal(result.code, 1);
    assert.match(output, /exited with SIGTERM/);
    assert.throws(() => process.kill(childPid, 0), { code: 'ESRCH' });
    t.diagnostic('SIGTERM reached the stub; cancellation finished only after its lock-owning PID exited.');
  } finally {
    // Both process groups were created by this test. Never signal an unrelated runtime.
    if (!childPid) {
      try { childPid = JSON.parse(await readFile(lockPath, 'utf8')).pid; } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    if (childPid) {
      try { process.kill(-childPid, 'SIGKILL'); } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    if (exited) {
      try { await deadline(exited, 2_000, 'test runner cleanup did not finish'); } finally {
        if (runner.exitCode === null && runner.signalCode === null) {
          process.kill(-runner.pid, 'SIGKILL');
          await exited;
        }
      }
    }
    await rm(runtimeRoot, { recursive: true, force: true });
    if (childPid) assert.throws(() => process.kill(childPid, 0), { code: 'ESRCH' });
    t.diagnostic('Test-owned child exited and temporary lock was removed.');
  }
});

test('the semantic plan generates, typechecks, installs Chromium, and runs Vitest serially', () => {
  const plan = createSemanticJourneyPlan(['smoke/launch.test.ts']);
  assert.deepEqual(plan.map((step) => step.label), [
    'source generation',
    'generated import postprocessing',
    'semantic journey typecheck',
    'Playwright Chromium installation',
    'Browser semantic journeys',
  ]);
  assert.deepEqual(plan[0].args.slice(1), ['generate:all', '--rootFolder', './src']);
  assert.deepEqual(plan[1].args, ['scripts/postprocess-core-imports.mjs']);
  assert.deepEqual(plan[2].args.slice(1), ['--project', 'tsconfig.integration.json']);
  assert.deepEqual(plan[3].args.slice(1), ['install', '--only-shell', 'chromium']);
  assert.deepEqual(plan[4].args.slice(1), [
    'run', '--config', 'vitest.integration.config.ts', 'smoke/launch.test.ts',
  ]);
});

test('headed browser semantic plans install full Chromium', () => {
  const plan = createSemanticJourneyPlan([], { HS_TEST_HEADED: '1' });
  assert.deepEqual(plan[3].args.slice(1), ['install', 'chromium']);
});

test('semantic verification uses one runtime and preserves artifacts outside it', async () => {
  const calls = [];
  let cleanupCount = 0;
  await runDisposableSemanticJourneys({
    frameworkRoot: '/framework',
    artifactDirectory: '/durable/artifacts',
    extraArgs: ['smoke/launch.test.ts'],
    environment: { PATH: process.env.PATH },
    materialize: async (options) => {
      assert.deepEqual(options, { frameworkRoot: '/framework' });
      return {
        runtimeRoot: '/temporary/runtime',
        cleanup: async () => { cleanupCount += 1; },
      };
    },
    execute: async (_command, args, options) => calls.push({ args, options }),
  });
  assert.equal(calls.length, 5);
  assert.ok(calls.every((call) => call.options.cwd === '/temporary/runtime'));
  assert.ok(calls.every((call) => call.options.env.HS_RIG_ARTIFACT_DIR === '/durable/artifacts'));
  assert.ok(calls.every((call) => call.options.env.PATH.startsWith(
    `/temporary/runtime/node_modules/.bin${path.delimiter}`,
  )));
  assert.equal(cleanupCount, 1);
});

test('semantic verification reuses a configured runtime without materializing or cleaning it', async () => {
  const calls = [];
  await runDisposableSemanticJourneys({
    environment: { HS_REGRESSION_RUNTIME_ROOT: '/shared/runtime' },
    materialize: async () => { throw new Error('must not materialize'); },
    execute: async (_command, _args, options) => calls.push(options),
  });
  assert.equal(calls.length, 5);
  assert.ok(calls.every(({ cwd }) => cwd === '/shared/runtime'));
});

test('semantic verification removes its runtime after a journey failure', async () => {
  let cleanupCount = 0;
  await assert.rejects(() => runDisposableSemanticJourneys({
    environment: {},
    materialize: async () => ({
      runtimeRoot: '/temporary/runtime',
      cleanup: async () => { cleanupCount += 1; },
    }),
    execute: async (_command, args) => {
      if (args.includes('vitest.integration.config.ts')) throw new Error('journey failed');
    },
  }), /journey failed/);
  assert.equal(cleanupCount, 1);
});

test('four shards receive distinct files, ports, and artifact folders', async () => {
  const calls = [];
  await runSemanticJourneyShards({
    shards: 4,
    journeyFiles: ['heavy.test.ts', 'one.test.ts', 'two.test.ts', 'three.test.ts'],
    artifactDirectory: '/durable/artifacts',
    environment: {
      HS_TEST_MANAGEMENT_PORT: '20000',
      HS_TEST_WEB_APP_PORT: '20010',
      HS_TEST_DEVICE_APP_PORT: '20030',
      HS_TEST_EXTENSION_PORT: '20050',
      HS_TEST_VITE_PORT: '20060',
      HS_TEST_BROWSER_PORT: '20070',
      HS_TEST_ASSET_PORT: '20080',
    },
    runShard: async (options) => calls.push(options),
  });
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.map(({ extraArgs }) => extraArgs.at(-1)).sort(), [
    'heavy.test.ts', 'one.test.ts', 'three.test.ts', 'two.test.ts',
  ]);
  assert.deepEqual(calls.map(({ environment }) => environment.HS_TEST_VITE_PORT), [
    '20060', '20160', '20260', '20360',
  ]);
  assert.deepEqual(calls.map(({ environment }) => environment.HS_TEST_ASSET_PORT), ['20080', '20180', '20280', '20380']);
  assert.deepEqual(calls.map(({ artifactDirectory }) => artifactDirectory), [
    '/durable/artifacts/shard-1',
    '/durable/artifacts/shard-2',
    '/durable/artifacts/shard-3',
    '/durable/artifacts/shard-4',
  ]);
});

test('parallel shards prepare one shared runtime then reuse its dependencies in isolated workspaces', async () => {
  const prepared = [];
  const cloned = [];
  const cleaned = [];
  const calls = [];
  await runSemanticJourneyShards({
    shards: 2,
    journeyFiles: ['first.test.ts', 'second.test.ts'],
    artifactDirectory: '/durable/artifacts',
    environment: {
      HS_REGRESSION_RUNTIME_ROOT: '/shared/runtime',
      HS_TEST_VITE_PORT: '20060',
    },
    prepareSharedRuntime: async (options) => prepared.push(options),
    cloneSharedRuntime: async ({ sourceRuntimeRoot }) => {
      const shardNumber = cloned.length + 1;
      cloned.push(sourceRuntimeRoot);
      return {
        runtimeRoot: `/isolated/shard-${shardNumber}`,
        cleanup: async () => cleaned.push(shardNumber),
      };
    },
    runPreparedShard: async (options) => calls.push(options),
  });
  assert.equal(prepared.length, 1);
  assert.equal(prepared[0].runtimeRoot, '/shared/runtime');
  assert.deepEqual(cloned, ['/shared/runtime', '/shared/runtime']);
  assert.deepEqual(calls.map(({ runtimeRoot }) => runtimeRoot), [
    '/isolated/shard-1', '/isolated/shard-2',
  ]);
  assert.ok(calls.every(({ prepared: isPrepared }) => isPrepared));
  assert.deepEqual(calls.map(({ environment }) => environment.HS_TEST_VITE_PORT), ['20060', '20160']);
  assert.deepEqual(calls.map(({ artifactDirectory }) => artifactDirectory), [
    '/durable/artifacts/shard-1', '/durable/artifacts/shard-2',
  ]);
  assert.deepEqual(cleaned.sort(), [1, 2]);
});

test('weighted sharding isolates the longest file and assigns every file exactly once', () => {
  const shards = createBalancedJourneyShards(
    ['heavy.test.ts', 'medium.test.ts', 'small-a.test.ts', 'small-b.test.ts', 'small-c.test.ts'],
    2,
    {
      'heavy.test.ts': 100,
      'medium.test.ts': 40,
      'small-a.test.ts': 20,
      'small-b.test.ts': 20,
      'small-c.test.ts': 20,
    },
  );
  assert.deepEqual(shards[0], { files: ['heavy.test.ts'], estimatedSeconds: 100 });
  assert.deepEqual(shards[1], {
    files: ['medium.test.ts', 'small-a.test.ts', 'small-b.test.ts', 'small-c.test.ts'],
    estimatedSeconds: 100,
  });
  assert.deepEqual(shards.flatMap(({ files }) => files).sort(), [
    'heavy.test.ts', 'medium.test.ts', 'small-a.test.ts', 'small-b.test.ts', 'small-c.test.ts',
  ]);
});

test('shard port derivation rejects invalid and overflowing port allocations', () => {
  assert.throws(() => createShardEnvironment({}, 0), /positive shard number/);
  assert.throws(
    () => createShardEnvironment({ HS_TEST_VITE_PORT: '65500' }, 2),
    /exceeds 65535/,
  );
});

test('a failed shard waits for every sibling to clean up before rejecting', async () => {
  let releaseSecondShard;
  let secondShardCleanedUp = false;
  const secondShardGate = new Promise((resolve) => { releaseSecondShard = resolve; });
  const run = runSemanticJourneyShards({
    shards: 2,
    journeyFiles: ['first.test.ts', 'second.test.ts'],
    environment: {},
    runShard: async ({ extraArgs }) => {
      if (extraArgs.includes('first.test.ts')) throw new Error('first shard failed');
      await secondShardGate;
      secondShardCleanedUp = true;
    },
  });
  let rejected = false;
  run.catch(() => { rejected = true; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(rejected, false);
  releaseSecondShard();
  await assert.rejects(run, /1 semantic journey shard\(s\) failed/);
  assert.equal(secondShardCleanedUp, true);
});

test('journey CLI rejects non-Roku launches before materialization', () => {
 for (const platform of ['ios','apple-tv','android','android-tv','tizen','webos']) {
  assert.throws(() => parseSemanticJourneyArguments(['--platform='+platform], {}), /only Roku/);
  assert.throws(() => parseSemanticJourneyArguments([], {HS_TEST_PLATFORM: platform}), /only Roku/);
 }
 assert.equal(parseSemanticJourneyArguments(['--platform=roku'], {}).environment.HS_TEST_TARGET, 'web');
});
