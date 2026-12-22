#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PERFORMANCE_SCENARIO_DEFINITIONS } from './performance-framework-source.mjs';
import { formatPerformanceGitHubSummary } from './performance-summary.mjs';

const platform = process.argv[2];
if (platform !== 'web' && platform !== 'roku') {
  throw new Error('Usage: node run-vertical-suite.mjs <web|roku> [--group=vertical | --scenario=<id>] [runner options]');
}

function optionValue(name) {
  const exactIndex = process.argv.indexOf(name);
  if (exactIndex >= 0) return process.argv[exactIndex + 1];
  const prefix = `${name}=`;
  return process.argv.find(argument => argument.startsWith(prefix))?.slice(prefix.length);
}

const selectedGroup = optionValue('--group');
const selectedScenario = optionValue('--scenario');
const knownGroups = new Set(PERFORMANCE_SCENARIO_DEFINITIONS.map(definition => definition.group));
if (selectedGroup && !knownGroups.has(selectedGroup)) throw new Error(`Unknown performance scenario group: ${selectedGroup}`);
if (selectedScenario && !PERFORMANCE_SCENARIO_DEFINITIONS.some(definition => definition.id === selectedScenario)) {
  throw new Error(`Unknown performance scenario: ${selectedScenario}`);
}
if (selectedGroup && selectedScenario) throw new Error('Select either --group or --scenario, not both');

const forwardedArgs = process.argv.slice(3).filter((argument, index, args) => {
  if (argument.startsWith('--group=') || argument.startsWith('--scenario=')) return false;
  if ((argument === '--group' || argument === '--scenario')) return false;
  return index === 0 || (args[index - 1] !== '--group' && args[index - 1] !== '--scenario');
});
const runnerPath = path.join(path.dirname(fileURLToPath(import.meta.url)), `run-${platform}.mjs`);
const requestedScenarios = PERFORMANCE_SCENARIO_DEFINITIONS.filter(definition =>
  (!definition.platform || definition.platform === platform)
    && (!selectedGroup || definition.group === selectedGroup)
    && (!selectedScenario || definition.id === selectedScenario),
);
if (requestedScenarios.length === 0) {
  throw new Error(`The selected benchmark is unavailable on ${platform}.`);
}
const focusPercentRequested = requestedScenarios.some(definition => definition.requiresFocusPercent);
if (focusPercentRequested && (selectedGroup || selectedScenario) && !optionValue('--baseline-ref') && !process.env.PERF_BASE_SHA) {
  throw new Error('Focus-percentage scenarios require an explicit feature-capable --baseline-ref (or PERF_BASE_SHA).');
}
const skippedOptInScenarios = !selectedGroup && !selectedScenario
  ? requestedScenarios.filter(definition => definition.optIn || definition.requiresFocusPercent)
  : [];
const scenarios = requestedScenarios.filter(definition => !skippedOptInScenarios.includes(definition));
if (skippedOptInScenarios.length > 0) {
  console.info(`Skipping opt-in scenarios from the default ${platform} suite: ${skippedOptInScenarios.map(definition => definition.id).join(', ')}.`);
  console.info('Select an explicit --scenario or --group. Listener scenarios need a feature-capable baseline.');
}

const reportRoot = await mkdtemp(path.join(os.tmpdir(), 'hosanna-perf-reports-'));
const reports = [];
const completedScenarios = [];
let failedScenario;
try {
  for (const scenario of scenarios) {
    console.info(`\nRunning ${scenario.id} on ${platform}: ${scenario.description}`);
    const reportPath = path.join(reportRoot, `${scenario.id}.txt`);
    const result = spawnSync(process.execPath, [runnerPath, ...forwardedArgs, `--scenario=${scenario.id}`], {
      env: { ...process.env, HS_PERF_REPORT_FILE: reportPath },
      stdio: 'inherit',
    });
    if (result.status !== 0) {
      failedScenario = scenario;
      process.exitCode = result.status ?? 1;
      break;
    }
    reports.push((await readFile(reportPath, 'utf8')).trimEnd());
    completedScenarios.push(scenario);
  }

  if (reports.length > 0) {
    console.info(`\nPerformance comparison reports\n\n${reports.join('\n\n')}`);
  }
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath && (reports.length > 0 || failedScenario)) {
    await appendFile(summaryPath, formatPerformanceGitHubSummary(reports, completedScenarios, failedScenario));
  }
} finally {
  await rm(reportRoot, { recursive: true, force: true });
}
