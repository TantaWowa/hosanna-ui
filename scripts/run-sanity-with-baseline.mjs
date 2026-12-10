#!/usr/bin/env node

import { execSync } from 'child_process';
import { Buffer } from 'buffer';
import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import {
  buildBaselineEntry,
  compareToBaseline,
  DEFAULT_TOLERANCE_PERCENT,
  findBaseline,
  fmtMs,
  getBaselineFilePath,
  getMachineProfile,
  getRepoRoot,
  loadBaselines,
  saveBaselines,
  upsertBaseline,
} from './perf-baseline.mjs';

const SEPARATOR = '═'.repeat(72);
const THIN_SEPARATOR = '─'.repeat(72);
const VITEST_JSON_REPORT_PATH = path.resolve('.tmp', 'sanity-baseline-vitest-report.json');

function isTruthyEnv(value) {
  if (typeof value !== 'string') {
    return false;
  }

  const normalized = value.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on';
}

function isFalsyEnv(value) {
  if (typeof value !== 'string') {
    return false;
  }

  const normalized = value.trim().toLowerCase();
  return normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off';
}

function shouldAutoRecordBaseline() {
  const explicit = process.env.HOSANNA_SANITY_BASELINE_RECORD;
  if (isTruthyEnv(explicit)) {
    return true;
  }

  if (isFalsyEnv(explicit)) {
    return false;
  }

  return !isTruthyEnv(process.env.CI);
}

function runSanitySuiteWithJsonReport() {
  fs.mkdirSync(path.dirname(VITEST_JSON_REPORT_PATH), { recursive: true });
  if (fs.existsSync(VITEST_JSON_REPORT_PATH)) {
    fs.unlinkSync(VITEST_JSON_REPORT_PATH);
  }

  execSync(`npm run test:sanity -- --reporter=json --outputFile=${VITEST_JSON_REPORT_PATH}`, {
    stdio: 'inherit',
    env: { ...process.env },
    cwd: getRepoRoot(),
  });
}

function loadPerTestDurationsFromReport(reportPath) {
  if (!fs.existsSync(reportPath)) {
    return {};
  }

  let report;
  try {
    report = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
  } catch {
    return {};
  }

  const durations = {};
  for (const suiteResult of report.testResults ?? []) {
    for (const testResult of suiteResult.assertionResults ?? []) {
      if (typeof testResult.fullName !== 'string') {
        continue;
      }

      const duration = Number(testResult.duration);
      if (!Number.isFinite(duration) || duration < 0) {
        continue;
      }
      durations[testResult.fullName] = Math.round(duration);
    }
  }
  return durations;
}

function printPerTestTimingReport(testDurationsMs, baselineTestDurationsMs = {}) {
  const tests = Object.entries(testDurationsMs).sort((a, b) => b[1] - a[1]);
  if (tests.length === 0) {
    console.info('  Per-test timing: no individual test durations were parsed.');
    return;
  }

  console.info('  Per-test timing (slowest first):');
  for (const [testName, durationMs] of tests) {
    const baselineDuration = baselineTestDurationsMs[testName];
    if (!Number.isFinite(baselineDuration)) {
      console.info(`   - ${fmtMs(durationMs)}  ${testName} (new)`);
      continue;
    }

    const delta = durationMs - baselineDuration;
    const deltaPrefix = delta >= 0 ? '+' : '';
    const pct = baselineDuration > 0 ? `${deltaPrefix}${((delta / baselineDuration) * 100).toFixed(1)}%` : 'n/a';
    console.info(`   - ${fmtMs(durationMs)}  ${testName} (baseline ${fmtMs(baselineDuration)}, Δ ${deltaPrefix}${fmtMs(delta)}, ${pct})`);
  }
}

function emitManualBaselineCommands(entry) {
  const json = JSON.stringify(entry);
  const b64 = Buffer.from(json, 'utf-8').toString('base64');

  console.info('');
  console.info('  Copy/paste option A (auto-merge this machine baseline):');
  console.info(`  HOSANNA_BASELINE_ENTRY_B64='${b64}' node -e "const fs=require('fs');const p='perf-baselines.json';const data=fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):{_comment:'Performance baselines for sanity timing tests.',baselines:[]};const entry=JSON.parse(Buffer.from(process.env.HOSANNA_BASELINE_ENTRY_B64,'base64').toString('utf8'));const idx=(data.baselines||[]).findIndex(b=>b&&b.fingerprint===entry.fingerprint);if(idx>=0)data.baselines[idx]=entry;else(data.baselines=data.baselines||[]).push(entry);fs.writeFileSync(p,JSON.stringify(data,null,2)+'\\n');console.log('Updated',p,'for fingerprint',entry.fingerprint);"`);
  console.info('');
  console.info('  Copy/paste option B (review JSON first):');
  console.info('  --- baseline-entry.json ---');
  console.info(JSON.stringify(entry, null, 2));
  console.info('  --- end baseline-entry.json ---');
}

function main() {
  const profile = getMachineProfile();
  const baselineFilePath = getBaselineFilePath();
  const baselines = loadBaselines(baselineFilePath);
  const existingBaseline = findBaseline(baselines, profile.fingerprint);
  const canAutoRecord = shouldAutoRecordBaseline();

  console.info(SEPARATOR);
  console.info('  HOSANNA UI SANITY BASELINE CHECK');
  console.info(SEPARATOR);
  console.info(`  Machine:     ${profile.cpu}`);
  console.info(`  Cores:       ${profile.cpuCores}`);
  console.info(`  RAM:         ${profile.totalMemoryGB}GB`);
  console.info(`  Platform:    ${profile.platform}/${profile.arch}`);
  console.info(`  Fingerprint: ${profile.fingerprint}`);
  console.info(THIN_SEPARATOR);

  if (existingBaseline) {
    console.info(`  Baseline:    ${fmtMs(existingBaseline.sanityDurationMs)} (tolerance: ${existingBaseline.tolerancePercent}%)`);
    console.info(`  Recorded:    ${existingBaseline.updatedAt}`);
  } else {
    console.info('  Baseline:    (none — first run on this machine)');
  }

  console.info(`  Auto-record: ${canAutoRecord ? 'enabled' : 'disabled'}`);
  console.info(`  File:        ${baselineFilePath}`);
  console.info(SEPARATOR);
  console.info('');

  const startMs = performance.now();
  let testsExitCode = 0;

  try {
    runSanitySuiteWithJsonReport();
  } catch (error) {
    testsExitCode = error.status ?? 1;
  }

  const durationMs = performance.now() - startMs;
  const testDurationsMs = loadPerTestDurationsFromReport(VITEST_JSON_REPORT_PATH);

  console.info('');
  console.info(SEPARATOR);
  console.info('  HOSANNA UI SANITY TIMING RESULTS');
  console.info(SEPARATOR);
  console.info(`  Duration: ${fmtMs(durationMs)}`);
  console.info('');

  if (testsExitCode !== 0) {
    console.error(`  ❌ Sanity tests failed (exit code ${testsExitCode}).`);
    console.error('  Skipping performance baseline comparison.');
    console.info(SEPARATOR);
    process.exit(testsExitCode);
  }

  const comparison = compareToBaseline(existingBaseline, durationMs, profile, testDurationsMs);
  console.info(comparison.message);
  console.info('');
  printPerTestTimingReport(testDurationsMs, existingBaseline?.testDurationsMs);
  console.info('');

  const newEntry = buildBaselineEntry(profile, durationMs, DEFAULT_TOLERANCE_PERCENT, testDurationsMs);

  if (comparison.status === 'warn_no_baseline') {
    if (canAutoRecord) {
      upsertBaseline(baselines, newEntry);
      saveBaselines(baselines, baselineFilePath);
      console.info(`  📝 Baseline recorded: ${fmtMs(durationMs)}`);
      console.info('     Saved to perf-baselines.json — commit this file to track future runs.');
    } else {
      console.info('  ⚠️ No baseline exists for this machine. This run will pass so you can bootstrap baselines.');
      emitManualBaselineCommands(newEntry);
    }
    console.info(SEPARATOR);
    process.exit(0);
  }

  if (comparison.status === 'pass') {
    console.info(SEPARATOR);
    process.exit(0);
  }

  console.info(SEPARATOR);
  process.exit(2);
}

main();
