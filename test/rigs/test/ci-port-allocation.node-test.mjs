import assert from 'node:assert/strict';
import test from 'node:test';
import { createCiTestPortEnvironment, formatCiTestPortEnvironment } from '../runner/allocate-ci-ports.mjs';
import { createShardEnvironment } from '../runner/run-semantic-journeys.mjs';

const expectedNames = [
  'HS_TEST_MANAGEMENT_PORT',
  'HS_TEST_WEB_APP_PORT',
  'HS_TEST_DEVICE_APP_PORT',
  'HS_TEST_EXTENSION_PORT',
  'HS_TEST_VITE_PORT',
  'HS_TEST_BROWSER_PORT',
  'HS_TEST_ASSET_PORT',
];

test('parallel self-hosted runners and their four shards receive disjoint valid test ports', () => {
  const allocated = new Set();
  const runnerNames = [
    ...Array.from({ length: 90 }, (_, index) => `ms${index + 1}`),
    'ms-devices',
  ];
  for (const runnerName of runnerNames) {
    const baseEnvironment = createCiTestPortEnvironment(runnerName);
    assert.deepEqual(Object.keys(baseEnvironment), [...expectedNames, 'PERF_WEB_PORT']);
    const performance = Number(baseEnvironment.PERF_WEB_PORT);
    assert.ok(performance > 0 && performance < 65_536 && !allocated.has(performance));
    allocated.add(performance);
    for (let shardNumber = 1; shardNumber <= 4; shardNumber += 1) {
      const environment = createShardEnvironment(baseEnvironment, shardNumber);
      for (const name of expectedNames) {
        const port = Number(environment[name]);
        assert.ok(Number.isInteger(port) && port > 0 && port <= 65_535);
        assert.equal(allocated.has(port), false, `port ${port} was allocated twice`);
        allocated.add(port);
      }
    }
  }
});

test('an isolated GitHub-hosted VM uses the first port range regardless of runner name', () => {
  const hosted = createCiTestPortEnvironment('Hosted Agent', 'github-hosted');
  assert.deepEqual(hosted, createCiTestPortEnvironment('ms1'));
  assert.throws(() => createCiTestPortEnvironment('Hosted Agent', 'self-hosted'), /configured named runner/);
});

test('unknown named runners fail instead of sharing another runner slot', () => {
  assert.throws(
    () => createCiTestPortEnvironment('unconfigured-runner'),
    /configured named runner/,
  );
});

test('the dedicated device runner stays below the macOS ephemeral port range', () => {
  const environment = createShardEnvironment(
    createCiTestPortEnvironment('ms-devices'),
    4,
  );
  for (const port of Object.values(environment)) {
    assert.ok(Number(port) < 49_152, `port ${port} entered the ephemeral range`);
  }
});

test('CI port output can be appended directly to GITHUB_ENV', () => {
  const environment = createCiTestPortEnvironment('ms3');
  const output = formatCiTestPortEnvironment(environment);
  assert.equal(output.split('\n').length, expectedNames.length + 1);
  for (const name of expectedNames) {
    assert.match(output, new RegExp(`^${name}=\\d+$`, 'm'));
  }
});
