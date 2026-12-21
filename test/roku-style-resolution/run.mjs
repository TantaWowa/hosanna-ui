import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFile, copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertStyleMeasurements } from '../performance/compare-results.mjs';
import { materializeContractRigRuntime } from '../rigs/runner/materialize-runtime.mjs';
import { verifyBuildsInRuntime } from '../rigs/runner/verify-builds.mjs';

const counts = { control: 1800, cards: 350, urls: 175, pins: 40 };
// Relative to a fixed recursive copy in this process. Device milliseconds
// are not portable to the simulator or between shared CI runners.
const limits = { cards: 1.12, urls: 0.68, pins: 1.65 };

function verifyOutput({ control, cards, urls, pins }) {
  const input = control.result;
  assert.equal(input.horizontalAlignment, 'start');
  assert.equal(input.child.horizontalAlignment, 'start');
  assert.deepEqual(cards.result, {
    ...input, horizontalAlignment: 'left', child: { ...input.child, horizontalAlignment: 'left' },
  });
  assert.deepEqual(urls.result, {
    hero: 'https://cdn/a-en.png', a: 'pkg:/b-en.avif', b: '//cdn/-en/a-en.jpg', c: '/js/ui-en.png',
    d: 'HTTP://a/a-en', e: 'user@locale.com', f: 'text@locale',
  });
  assert.deepEqual(pins.result.views.base, [
    { id: 'poster', width: 384, height: 216 }, { id: 'title' }, { id: 'label' },
  ]);
  assert.deepEqual(pins.result._dataMap.constraints, [
    { viewId: 'title', property: 'x', fn: 'pin', args: ['poster', 'left', 'right', 24] },
    { viewId: 'title', property: 'y', fn: 'pin', args: ['poster', 'top', 'top', 0] },
    { viewId: 'label', property: 'width', fn: 'fillX', args: ['cell', 'left', 'cell', 'right', 0, 40] },
  ]);
}

export function evaluateSamples(samples) {
  assert.equal(samples.length, 10, 'Expected ten measured rounds after warm-up');
  for (const [index, sample] of samples.entries()) {
    assert.equal(sample.round, index, 'Missing or duplicated round');
    for (const [name, count] of Object.entries(counts)) {
      const batch = sample[name];
      assert.equal(batch.count, count, name);
      assert.equal(batch.unchanged, true, name + ' changed the input or leaked state');
      assert.ok(Number.isInteger(batch.ms) && batch.ms > 0, name + ' has invalid timing');
    }
    verifyOutput(sample);
  }
  function median(name) {
    const times = samples.map(sample => sample[name].ms).sort((a, b) => a - b);
    return (times[4] + times[5]) / 2;
  }
  const control = median('control');
  const report = [
    '### Roku recursive style performance (BrightScript simulator)',
    '',
    '10 measured rounds after 2 warm-ups. Median copy control ' + control + ' ms.',
    '',
    '| Workload | Count | Median (ms) | Ratio to control | Limit |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];
  const failures = [];
  for (const [name, limit] of Object.entries(limits)) {
    const time = median(name);
    const ratio = time / control;
    report.push(`| ${name} | ${counts[name]} | ${time} | ${ratio.toFixed(3)} | ${limit} |`);
    if (ratio > limit) failures.push(name);
  }
  return { report: report.join('\n') + '\n', failures };
}

export async function withSimulatorDirectory(run) {
  const scratch = await mkdtemp(path.join(tmpdir(), 'hosanna-styles-'));
  try {
    for (const file of ['package.json', 'package-lock.json']) {
      await copyFile(path.join(import.meta.dirname, file), path.join(scratch, file));
    }
    return await run(scratch);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

async function runBenchmark(runtimeRoot) {
  const source = path.join(runtimeRoot, 'platforms/roku/src/source');
  const files = (await readdir(source)).filter(file => /^(hs_bridge_\w+|source_\d+)\.brs$/.test(file));
  assert.ok(files.includes('hs_bridge_core.brs') && files.includes('source_0.brs'), 'Missing compiled Roku rig');

  // Install the simulator only for this suite. No device or local server is needed.
  await withSimulatorDirectory(async scratch => {
    execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: scratch, stdio: 'inherit' });
    const simulate = entry => execFileSync(process.execPath, [
      path.join(scratch, 'node_modules/brs-node/bin/brs.cli.js'), '--no-sg',
      path.join(import.meta.dirname, 'workload.brs'), path.join(import.meta.dirname, entry),
      ...files.sort().map(file => path.join(source, file)),
    ], { cwd: scratch, encoding: 'utf8', timeout: 120_000 });
    const output = simulate('benchmark.brs');
    const samples = output.split(/\r?\n/).filter(line => line.startsWith('STYLE ')).map(line => JSON.parse(line.slice(6)));
    if (samples.length !== 10) console.error(output);
    const { report, failures } = evaluateSamples(samples);
    for (const name of Object.keys(counts)) {
      console.log(name + ' rounds (ms): ' + samples.map(sample => sample[name].ms).join(', '));
    }
    console.log(report);
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
    assert.equal(failures.length, 0, 'Style resolution exceeded its performance budget for ' + failures.join(', '));

    const prefix = 'HS_PERF_RESULT ';
    const line = simulate('device.brs').split(/\r?\n/).find(value => value.startsWith(prefix));
    assert.ok(line, 'The Roku style benchmark did not emit a result');
    const launch = JSON.parse(line.slice(prefix.length));
    assert.equal(launch.scenario, 'app-config-styles');
    assertStyleMeasurements(launch, 1);
  });
}

if (import.meta.main) {
  // CI already built this revision in its job-scoped runtime. Standalone
  // runs build a clean disposable rig against the local framework.
  if (process.env.HS_REGRESSION_RUNTIME_ROOT) {
    await runBenchmark(process.env.HS_REGRESSION_RUNTIME_ROOT);
  } else {
    const runtime = await materializeContractRigRuntime();
    try {
      await verifyBuildsInRuntime({ runtimeRoot: runtime.runtimeRoot, target: 'roku' });
      await runBenchmark(runtime.runtimeRoot);
    } finally {
      await runtime.cleanup();
    }
  }
}
