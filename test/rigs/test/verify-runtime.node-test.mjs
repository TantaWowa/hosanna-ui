import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyPrivateRuntime } from '../runner/verify-runtime.mjs';

test('the composite verifies builds and journeys in one disposable runtime', async () => {
  const calls = [];
  let cleanupCount = 0;
  await verifyPrivateRuntime({
    frameworkRoot: '/framework',
    runtimeRoot: '',
    materialize: async (options) => {
      assert.deepEqual(options, { frameworkRoot: '/framework' });
      return {
        runtimeRoot: '/temporary/runtime',
        cleanup: async () => { cleanupCount += 1; },
      };
    },
    verifyBuilds: async (options) => calls.push(['builds', options]),
    runJourneys: async (options) => calls.push(['journeys', options]),
  });
  assert.deepEqual(calls, [
    ['builds', { runtimeRoot: '/temporary/runtime', target: 'all' }],
    ['journeys', { runtimeRoot: '/temporary/runtime' }],
  ]);
  assert.equal(cleanupCount, 1);
});

test('the composite reuses a configured runtime without materializing or cleaning it', async () => {
  const calls = [];
  await verifyPrivateRuntime({
    runtimeRoot: '/shared/runtime',
    materialize: async () => { throw new Error('must not materialize'); },
    verifyBuilds: async (options) => calls.push(['builds', options]),
    runJourneys: async (options) => calls.push(['journeys', options]),
  });
  assert.deepEqual(calls, [
    ['builds', { runtimeRoot: '/shared/runtime', target: 'all' }],
    ['journeys', { runtimeRoot: '/shared/runtime' }],
  ]);
});

test('the composite removes its runtime when journeys fail', async () => {
  let cleanupCount = 0;
  await assert.rejects(() => verifyPrivateRuntime({
    runtimeRoot: '',
    materialize: async () => ({
      runtimeRoot: '/temporary/runtime',
      cleanup: async () => { cleanupCount += 1; },
    }),
    verifyBuilds: async () => {},
    runJourneys: async () => { throw new Error('journeys failed'); },
  }), /journeys failed/);
  assert.equal(cleanupCount, 1);
});

test('the composite removes its runtime when a build fails', async () => {
  let cleanupCount = 0;
  await assert.rejects(() => verifyPrivateRuntime({
    runtimeRoot: '',
    materialize: async () => ({
      runtimeRoot: '/temporary/runtime',
      cleanup: async () => { cleanupCount += 1; },
    }),
    verifyBuilds: async () => { throw new Error('build failed'); },
    runJourneys: async () => { throw new Error('must not run'); },
  }), /build failed/);
  assert.equal(cleanupCount, 1);
});
