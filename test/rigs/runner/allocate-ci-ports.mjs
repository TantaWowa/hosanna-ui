#!/usr/bin/env node

import { fileURLToPath } from 'node:url';

const FIRST_PORT = 20_000;
const NUMBERED_SLOT_COUNT = 90;
const SLOT_WIDTH = 500;
const DEVICE_RUNNER_SLOT = 5;
const NAMED_RUNNER_SLOTS = new Map([
  ['ms-devices', DEVICE_RUNNER_SLOT],
]);
const PORT_OFFSETS = [
  ['HS_TEST_MANAGEMENT_PORT', 0],
  ['HS_TEST_WEB_APP_PORT', 10],
  ['HS_TEST_DEVICE_APP_PORT', 30],
  ['HS_TEST_EXTENSION_PORT', 50],
  ['HS_TEST_VITE_PORT', 60],
  ['HS_TEST_BROWSER_PORT', 70],
  ['HS_TEST_ASSET_PORT', 80],
  ['PERF_WEB_PORT', 90],
];

function runnerSlot(runnerName) {
  const value = String(runnerName ?? '');
  const namedSlot = NAMED_RUNNER_SLOTS.get(value);
  if (namedSlot !== undefined) return namedSlot;
  const suffix = value.match(/(\d+)$/)?.[1];
  const numberedSlot = Number(suffix) - 1;
  if (!suffix || !Number.isInteger(numberedSlot) || numberedSlot < 0 || numberedSlot >= NUMBERED_SLOT_COUNT) {
    throw new Error(
      `Expected a self-hosted runner name ending in 1-${NUMBERED_SLOT_COUNT} or a configured named runner; received "${value}"`,
    );
  }
  return numberedSlot >= DEVICE_RUNNER_SLOT ? numberedSlot + 1 : numberedSlot;
}

export function createCiTestPortEnvironment(runnerName, runnerEnvironment) {
  // Each GitHub-hosted job has its own VM. Only shared machines need named slots.
  const slot = runnerEnvironment === 'github-hosted' ? 0 : runnerSlot(runnerName);
  const base = FIRST_PORT + slot * SLOT_WIDTH;
  return Object.fromEntries(PORT_OFFSETS.map(([name, offset]) => [name, String(base + offset)]));
}

export function formatCiTestPortEnvironment(environment) {
  return Object.entries(environment)
    .map(([name, value]) => `${name}=${value}`)
    .join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const environment = createCiTestPortEnvironment(process.argv[2] ?? process.env.RUNNER_NAME, process.env.RUNNER_ENVIRONMENT);
  process.stdout.write(`${formatCiTestPortEnvironment(environment)}\n`);
}
