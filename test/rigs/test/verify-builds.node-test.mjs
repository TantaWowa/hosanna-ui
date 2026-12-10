import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createBuildVerificationPlan, verifyDisposableBuilds } from '../runner/verify-builds.mjs';

test('the all-target plan builds Web and generates before the device-free Roku build', () => {
  const plan = createBuildVerificationPlan('all');
  assert.deepEqual(plan.map((step) => step.label), [
    'Web source generation',
    'Web production build',
    'Roku source generation',
    'Roku production build',
  ]);
  assert.deepEqual(plan[0].args.slice(1), [
    'generate:all', '--rootFolder', './src',
  ]);
  assert.deepEqual(plan[1].args.slice(1), [
    'build', '--config', 'vite.config.ts',
  ]);
  assert.deepEqual(plan[2].args.slice(1), [
    'generate:all', '--rootFolder', './src',
  ]);
  assert.deepEqual(plan[3].args.slice(1), [
    'build', 'roku', 'prod', 'device',
    '--hsconfig', 'platforms/hsconfig-roku.prod.json', '--non-interactive',
  ]);
});

test('build verification uses one runtime and removes it after every target succeeds', async () => {
  const calls = [];
  let cleanupCount = 0;
  await verifyDisposableBuilds({
    target: 'all',
    frameworkRoot: '/framework',
    materialize: async (options) => {
      assert.deepEqual(options, { frameworkRoot: '/framework' });
      return {
        runtimeRoot: '/temporary/runtime',
        cleanup: async () => { cleanupCount += 1; },
      };
    },
    execute: async (_command, args, options) => calls.push({
      args,
      cwd: options.cwd,
      path: options.env.PATH,
    }),
  });
  assert.equal(calls.length, 4);
  assert.ok(calls.every((call) => call.cwd === '/temporary/runtime'));
  assert.ok(calls.every((call) => call.path.startsWith(
    `/temporary/runtime/node_modules/.bin${path.delimiter}`,
  )));
  assert.equal(cleanupCount, 1);
});

test('build verification removes its runtime after a build failure', async () => {
  let cleanupCount = 0;
  await assert.rejects(() => verifyDisposableBuilds({
    target: 'web',
    materialize: async () => ({
      runtimeRoot: '/temporary/runtime',
      cleanup: async () => { cleanupCount += 1; },
    }),
    execute: async () => { throw new Error('compile failed'); },
  }), /compile failed/);
  assert.equal(cleanupCount, 1);
});
