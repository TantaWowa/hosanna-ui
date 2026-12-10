#!/usr/bin/env node
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const outputPath = path.join(repoRoot, '.tmp/fragment-constraint-benchmark-output.json');
const baselinePath = path.join(repoRoot, 'perf-baselines/fragment-constraints.json');
/** Wall-clock medians in jsdom vary widely; call-count metrics are the strict gate. */
const DEFAULT_MEDIAN_TOLERANCE_PERCENT = 35;

function runBenchmarkTests() {
  execSync(
    'npx vitest run src/hosanna-ui/lib/FragmentConstraints.benchmark.export.test.ts src/hosanna-ui/lib/FragmentConstraints.perf.test.ts src/hosanna-ui/lib/FragmentConstraints.ab.test.ts',
    {
      cwd: repoRoot,
      stdio: 'inherit',
      env: { ...process.env, NODE_OPTIONS: process.env.NODE_OPTIONS ?? '--max-old-space-size=8000' },
    },
  );
}

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function benchmarkConfigMatches(baseline, current) {
  if (!baseline.config || !current.config) {
    return true;
  }
  return JSON.stringify(baseline.config) === JSON.stringify(current.config);
}

function compareScenario(name, baseline, current, medianTolerancePercent) {
  const b = baseline.scenarios?.[name];
  const c = current.scenarios?.[name];
  if (!b || !c) {
    return { name, status: 'skip', message: 'missing scenario' };
  }

  const messages = [];

  if (!benchmarkConfigMatches(baseline, current)) {
    messages.push(
      'benchmark config changed — run `npm run test:perf:baseline` to refresh perf-baselines/fragment-constraints.json',
    );
    return { name, status: 'fail', message: messages.join('; ') };
  }

  const medianThreshold = b.medianMs * (1 + medianTolerancePercent / 100);
  if (c.medianMs > medianThreshold) {
    messages.push(
      `medianMs regression: ${c.medianMs.toFixed(3)} > ${medianThreshold.toFixed(3)} (baseline ${b.medianMs}, tolerance ${medianTolerancePercent}%)`,
    );
  }

  if (c.getNodeBoundsCalls > b.getNodeBoundsCalls) {
    messages.push(`getNodeBoundsCalls regression: ${c.getNodeBoundsCalls} > ${b.getNodeBoundsCalls}`);
  }

  if (c.applyFragmentConstraintsPasses > b.applyFragmentConstraintsPasses) {
    messages.push(
      `applyFragmentConstraintsPasses regression: ${c.applyFragmentConstraintsPasses} > ${b.applyFragmentConstraintsPasses}`,
    );
  }

  if (messages.length > 0) {
    return { name, status: 'fail', message: messages.join('; ') };
  }

  return { name, status: 'pass' };
}

function compareToBaseline(baseline, current, medianTolerancePercent = DEFAULT_MEDIAN_TOLERANCE_PERCENT) {
  const results = Object.keys(baseline.scenarios ?? {}).map((name) =>
    compareScenario(name, baseline, current, medianTolerancePercent),
  );
  const failures = results.filter((r) => r.status === 'fail');
  return { results, failures };
}

const mode = process.argv.includes('--record') ? 'record' : process.argv.includes('--compare') ? 'compare' : 'run';

runBenchmarkTests();

if (!fs.existsSync(outputPath)) {
  console.error(`Benchmark output not found: ${outputPath}`);
  process.exit(1);
}

const output = loadJson(outputPath);

if (mode === 'record') {
  fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
  fs.writeFileSync(baselinePath, JSON.stringify(output, null, 2) + '\n', 'utf-8');
  console.info(`Recorded baseline → ${baselinePath}`);
  process.exit(0);
}

if (mode === 'compare') {
  if (!fs.existsSync(baselinePath)) {
    console.warn(`No baseline at ${baselinePath}; recording from current run.`);
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, JSON.stringify(output, null, 2) + '\n', 'utf-8');
    process.exit(0);
  }

  const baseline = loadJson(baselinePath);
  const medianTolerance = Number(
    process.env.FRAGMENT_CONSTRAINT_PERF_TOLERANCE_PERCENT ?? DEFAULT_MEDIAN_TOLERANCE_PERCENT,
  );
  const { failures, results } = compareToBaseline(baseline, output, medianTolerance);

  for (const r of results) {
    if (r.status === 'pass') {
      console.info(`✓ ${r.name}`);
    } else if (r.status === 'fail') {
      console.error(`✗ ${r.name}: ${r.message}`);
    }
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} fragment constraint benchmark regression(s).`);
    process.exit(1);
  }

  console.info('\nFragment constraint benchmarks within tolerance.');
  process.exit(0);
}

console.info(`Benchmark output: ${outputPath}`);
