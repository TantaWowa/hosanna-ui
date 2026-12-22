#!/usr/bin/env node

import { spawn, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  assertUsablePerformanceResult,
  currentRevision,
  combinePerformanceLaunches,
  findRokuRunFailure,
  installFrameworkSource,
  materializeFrameworkRef,
  optionValue,
  PERFORMANCE_SCENARIO_DEFINITIONS,
  performanceScenario,
} from './performance-framework-source.mjs';

const frameworkRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const appTemplateRoot = path.join(frameworkRoot, 'test/performance/app');
const scenarioId = performanceScenario();
const scenarioDefinition = PERFORMANCE_SCENARIO_DEFINITIONS.find(definition => definition.id === scenarioId);
const requiresFocusPercent = scenarioDefinition?.requiresFocusPercent === true;
const measureStyles = scenarioId === 'app-config-styles';
const freshBaselinePath = path.join(frameworkRoot, `test-results/performance/${scenarioId}-roku-baseline.json`);
const candidatePath = path.join(frameworkRoot, `test-results/performance/${scenarioId}-roku-candidate.json`);
const comparatorPath = path.join(frameworkRoot, 'test/performance/compare-results.mjs');
const resultPrefix = 'HS_PERF_RESULT ';
const assetServerPort = 5170;
const baselineRef = optionValue('--baseline-ref') ?? process.env.PERF_BASE_SHA ?? 'main';
const launchCycles = 3;

function deviceIp() {
  const value = optionValue('--device');
  const octets = value?.split('.').map(octet => /^\d{1,3}$/.test(octet) ? Number(octet) : Number.NaN);
  const isIpv4 = octets?.length === 4
    && octets.every(octet => Number.isInteger(octet) && octet >= 0 && octet <= 255);
  if (!value || !isIpv4) {
    throw new Error('Usage: npm run perf:roku -- --device=<ROKU_IP>');
  }
  return value;
}

async function prepareRuntimeCopy(frameworkSourceRoot, label) {
  const runtimeRoot = await mkdtemp(path.join(os.tmpdir(), 'hosanna-perf-roku-'));
  console.info(`\nPreparing ${label}: ${frameworkSourceRoot}`);
  await cp(appTemplateRoot, runtimeRoot, {
    recursive: true,
    verbatimSymlinks: true,
    filter: source => {
      const relative = path.relative(appTemplateRoot, source);
      const first = relative.split(path.sep)[0];
      if (['dist', 'node_modules', 'src-generated', 'test-results'].includes(first)) return false;
      if (!requiresFocusPercent && [
        'app-src/performance/scenarios/CollectionViewMixedListenersScenario.ts',
        'app-src/performance/scenarios/FocusPercentRecyclingListenerProbe.ts',
      ].includes(relative)) return false;
      return true;
    },
  });
  if (requiresFocusPercent) {
    await cp(
      path.join(appTemplateRoot, 'PerformanceApp.focus-percent.template.ts'),
      path.join(runtimeRoot, 'app-src/performance/PerformanceApp.ts'),
    );
  }
  await symlink(path.join(frameworkRoot, 'node_modules'), path.join(runtimeRoot, 'node_modules'), 'dir');
  await installFrameworkSource(runtimeRoot, frameworkSourceRoot, path.join(runtimeRoot, 'app-src'));
  const runToken = randomUUID();
  const scenarioPath = measureStyles
    ? await prepareStyleBenchmark(runtimeRoot)
    : path.join(runtimeRoot, 'src/performance/scenarios/CollectionViewHorizontalScrollScenario.ts');
  const scenarioSource = await readFile(scenarioPath, 'utf8');
  if (!scenarioSource.includes('__HS_PERF_RUN_TOKEN__')) {
    throw new Error('Could not stamp the Roku benchmark run token');
  }
  await writeFile(scenarioPath, scenarioSource.replace('__HS_PERF_RUN_TOKEN__', runToken));
  const appPath = path.join(runtimeRoot, 'src/performance/PerformanceApp.ts');
  const appSource = await readFile(appPath, 'utf8');
  if (!appSource.includes('__HS_PERF_SCENARIO__')) {
    throw new Error('Could not stamp the Roku benchmark scenario');
  }
  await writeFile(appPath, appSource.replace('__HS_PERF_SCENARIO__', scenarioId));
  const generate = spawnSync('npx', ['hst', 'generate:all', '--rootFolder', './src'], { cwd: runtimeRoot, encoding: 'utf8' });
  if (generate.status !== 0) {
    throw new Error(generate.stderr.trim() || generate.stdout.trim() || 'Could not generate Roku runtime sources');
  }
  return { runtimeRoot, runToken };
}

async function prepareStyleBenchmark(runtimeRoot) {
  const styles = path.join(frameworkRoot, 'test/roku-style-resolution');
  const main = path.join(runtimeRoot, 'src/hosanna-bridge-targets/roku/main.brs');
  const sources = await Promise.all(['workload.brs', 'device.brs'].map(file => readFile(path.join(styles, file), 'utf8')));
  await writeFile(main, sources.join('\n'));
  const configPath = path.join(runtimeRoot, 'platforms/hsconfig-roku.prod.json');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  for (const file of ['hs_bridge_core.brs', 'hs_bridge_data.brs', 'hs_bridge_reflection.brs']) {
    config.staticFiles.push({ src: `platforms/roku/src/components/${file}`, dest: `../source/${file}` });
  }
  await writeFile(configPath, JSON.stringify(config));
  return main;
}

function startAssetServer(runtimeRoot) {
  const publicRoot = path.join(runtimeRoot, 'public');
  const server = http.createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
      const filePath = path.resolve(publicRoot, `.${pathname}`);
      if (!filePath.startsWith(`${publicRoot}${path.sep}`)) {
        response.writeHead(403).end();
        return;
      }
      response.writeHead(200);
      response.end(await readFile(filePath));
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(assetServerPort, '0.0.0.0', () => resolve(server));
  });
}

function capture(runtimeRoot, ip, runToken) {
  return new Promise((resolve, reject) => {
    const child = spawn('npx', [
      'hst', 'run', 'roku', 'prod', 'device',
      '--device', ip,
      '--shape-delivery', 'embedded',
      '--font-delivery', 'embedded',
      '--hsc-project', 'platforms/hsconfig-roku.prod.json',
      '--source-root', './platforms/roku/src',
      '--logs',
      '--replace',
      '--non-interactive',
    ], {
      cwd: runtimeRoot,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let settled = false;
    let deploymentObserved = false;
    let pendingResult;
    let resultGraceTimeout;
    let buffered = '';
    const timeout = setTimeout(() => finish(new Error('Timed out waiting for Roku HS_PERF_RESULT')), 600_000);

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      clearTimeout(resultGraceTimeout);
      child.kill('SIGTERM');
      error ? reject(error) : resolve(result);
    };

    const consume = chunk => {
      const text = chunk.toString();
      process.stdout.write(text);
      if (pendingResult) return;
      buffered += text;
      const failureMarker = !deploymentObserved ? findRokuRunFailure(buffered) : undefined;
      if (failureMarker) {
        finish(new Error(`Roku benchmark build or deployment failed: ${failureMarker}`));
        return;
      }
      if (!deploymentObserved) {
        if (buffered.includes('App deployed successfully!')) {
          deploymentObserved = true;
          buffered = '';
        } else {
          buffered = buffered.slice(-4096);
        }
        return;
      }
      const index = buffered.indexOf(resultPrefix);
      if (index < 0) {
        buffered = buffered.slice(-4096);
        return;
      }
      const resultStart = index + resultPrefix.length;
      const lineEnd = buffered.indexOf('\n', resultStart);
      if (lineEnd < 0) return;
      const line = buffered.slice(resultStart, lineEnd).trim();
      try {
        const parsed = JSON.parse(line);
        if (parsed.runToken !== runToken) {
          buffered = buffered.slice(index + resultPrefix.length + line.length);
          return;
        }
        pendingResult = parsed;
        resultGraceTimeout = setTimeout(() => finish(undefined, pendingResult), 15_000);
      } catch (error) {
        finish(error);
      }
    };

    child.stdout.on('data', consume);
    child.stderr.on('data', consume);
    child.on('error', finish);
    child.on('exit', code => {
      if (settled) return;
      if (pendingResult) {
        finish(undefined, pendingResult);
      } else {
        finish(new Error(`Roku run exited before producing a result (code ${String(code)})`));
      }
    });
  });
}

async function captureSource(frameworkSourceRoot, label, revision, ip) {
  const { runtimeRoot, runToken } = await prepareRuntimeCopy(frameworkSourceRoot, label);
  await writeFile(path.join(runtimeRoot, '.hs-devices.json'), `${JSON.stringify({
    devices: [{ type: 'roku', id: ip, ip, name: `Performance Roku ${ip}` }],
  }, undefined, 2)}\n`);
  const assetServer = measureStyles ? undefined : await startAssetServer(runtimeRoot);
  try {
    const captured = await capture(runtimeRoot, ip, runToken);
    const result = { ...captured, revision };
    assertUsablePerformanceResult(result);
    return result;
  } finally {
    if (assetServer) await new Promise(resolve => assetServer.close(resolve));
    await rm(runtimeRoot, { recursive: true, force: true });
  }
}

async function main() {
  const ip = deviceIp();
  const baselineSource = await materializeFrameworkRef(frameworkRoot, baselineRef);
  const captures = { baseline: [], candidate: [] };
  const candidateRevision = currentRevision(frameworkRoot);
  try {
    for (let cycle = 0; cycle < launchCycles; cycle++) {
      const order = cycle % 2 === 0 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
      for (const kind of order) {
        const isBaseline = kind === 'baseline';
        captures[kind].push(await captureSource(
          isBaseline ? baselineSource.sourceRoot : path.join(frameworkRoot, 'src'),
          `${kind} cycle ${cycle + 1}/${launchCycles}`,
          isBaseline ? baselineSource.revision : candidateRevision,
          ip,
        ));
      }
    }
  } finally {
    await baselineSource.cleanup();
  }
  const baseline = combinePerformanceLaunches(captures.baseline);
  const candidate = combinePerformanceLaunches(captures.candidate);
  await mkdir(path.dirname(candidatePath), { recursive: true });
  await writeFile(freshBaselinePath, `${JSON.stringify(baseline, undefined, 2)}\n`);
  await writeFile(candidatePath, `${JSON.stringify(candidate, undefined, 2)}\n`);
  console.info(`\nSaved fresh baseline: ${freshBaselinePath}`);
  console.info(`Saved candidate: ${candidatePath}`);

  const { compareResults, formatComparison } = await import(pathToFileURL(comparatorPath).href);
  const report = formatComparison(compareResults(baseline, candidate), {
    includeSceneGraphFields: process.argv.includes('--sg-fields'),
  });
  const deferredReportPath = process.env.HS_PERF_REPORT_FILE;
  if (deferredReportPath) {
    await writeFile(deferredReportPath, `${report}\n`);
  } else {
    console.info(`\n${report}`);
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
