#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import {
  captureUsablePerformanceResult,
  currentRevision,
  combinePerformanceLaunches,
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
const freshBaselinePath = path.join(frameworkRoot, `test-results/performance/${scenarioId}-web-baseline.json`);
const candidatePath = path.join(frameworkRoot, `test-results/performance/${scenarioId}-web-candidate.json`);
const comparatorPath = path.join(frameworkRoot, 'test/performance/compare-results.mjs');
const portValue = optionValue('--port') ?? process.env.PERF_WEB_PORT ?? '5179';
const port = Number(portValue);
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error(`Invalid Web benchmark port: ${portValue}`);
}
const resultPrefix = 'HS_PERF_RESULT ';
const headless = !process.argv.includes('--headed');
const baselineRef = optionValue('--baseline-ref') ?? process.env.PERF_BASE_SHA ?? 'main';
const launchCycles = Number(optionValue('--launch-cycles') ?? 2);
if (!Number.isInteger(launchCycles) || launchCycles < 1) {
  throw new Error('--launch-cycles must be a positive integer');
}

async function waitForServer(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ready = await new Promise(resolve => {
      const request = http.get(`http://127.0.0.1:${port}`, response => {
        response.resume();
        resolve(Boolean(response.statusCode && response.statusCode < 500));
      });
      request.on('error', () => resolve(false));
      request.setTimeout(1000, () => {
        request.destroy();
        resolve(false);
      });
    });
    if (ready) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Timed out waiting for the Web app to start');
}

async function waitForServerStop(timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const stopped = await new Promise(resolve => {
      const request = http.get(`http://127.0.0.1:${port}`, response => {
        response.resume();
        resolve(false);
      });
      request.on('error', () => resolve(true));
      request.setTimeout(500, () => {
        request.destroy();
        resolve(true);
      });
    });
    if (stopped) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Web benchmark server did not release port ${port}`);
}

function signalServerTree(server, signal) {
  if (server.pid === undefined) return;
  try {
    if (process.platform === 'win32') server.kill(signal);
    else process.kill(-server.pid, signal);
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

async function stopServer(server) {
  signalServerTree(server, 'SIGTERM');
  try {
    await waitForServerStop(5000);
  } catch {
    signalServerTree(server, 'SIGKILL');
    await waitForServerStop(5000);
  }
}

function installTerminationHandlers(server) {
  const remove = () => {
    process.off('SIGINT', onSigint);
    process.off('SIGTERM', onSigterm);
  };
  const terminate = signal => {
    remove();
    signalServerTree(server, 'SIGTERM');
    process.kill(process.pid, signal);
  };
  const onSigint = () => terminate('SIGINT');
  const onSigterm = () => terminate('SIGTERM');
  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);
  return remove;
}

async function prepareRuntimeCopy(frameworkSourceRoot, label) {
  const runtimeRoot = await mkdtemp(path.join(os.tmpdir(), 'hosanna-perf-web-'));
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
  await cp(path.join(frameworkRoot, 'assets/fonts-web'), path.join(runtimeRoot, 'assets/fonts-web'), {
    recursive: true,
    force: true,
  });
  await symlink(path.join(frameworkRoot, 'node_modules'), path.join(runtimeRoot, 'node_modules'), 'dir');
  await installFrameworkSource(runtimeRoot, frameworkSourceRoot, path.join(runtimeRoot, 'app-src'));
  return runtimeRoot;
}

async function captureSource(frameworkSourceRoot, label, revision) {
  return captureUsablePerformanceResult(async attempt => {
    const attemptLabel = attempt === 1 ? label : `${label} retry ${attempt}/2`;
    const runtimeRoot = await prepareRuntimeCopy(frameworkSourceRoot, attemptLabel);
    try {
      const captured = await capture(runtimeRoot);
      return { ...captured, revision };
    } finally {
      await rm(runtimeRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }, {
    onRetry: error => {
      const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
      console.warn(`\n${label} capture failed (${reason}); retrying once in a fresh app/browser.`);
    },
  });
}

async function capture(runtimeRoot) {
  const server = spawn(
    'npx',
    ['hst', 'run', 'web', 'dev', 'browser', '--no-open', '--vitePort', String(port)],
    {
      cwd: runtimeRoot,
      env: process.env,
      stdio: ['ignore', 'inherit', 'inherit'],
      detached: process.platform !== 'win32',
    },
  );
  const removeTerminationHandlers = installTerminationHandlers(server);

  try {
    await waitForServer();
    const browser = await chromium.launch({
      headless,
    });
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.on('pageerror', error => console.error(`[browser] ${error.message}`));
      let resultTimeout;
      const result = new Promise((resolve, reject) => {
        resultTimeout = setTimeout(() => reject(new Error('Timed out waiting for HS_PERF_RESULT')), 120_000);
        page.on('console', message => {
          const text = message.text();
          if (!text.startsWith(resultPrefix)) {
            if (message.type() === 'error') console.error(`[browser] ${text}`);
            return;
          }
          clearTimeout(resultTimeout);
          try {
            resolve(JSON.parse(text.slice(resultPrefix.length)));
          } catch (error) {
            reject(error);
          }
        });
      });
      result.catch(() => {});

      const query = new URLSearchParams({
        performanceScenario: scenarioId,
        logLevel: 'error',
        adapters: 'keyboard',
      });
      try {
        await page.goto(`http://127.0.0.1:${port}/?${query}`, { waitUntil: 'domcontentloaded' });
        return await result;
      } finally {
        clearTimeout(resultTimeout);
      }
    } finally {
      await browser.close();
    }
  } finally {
    removeTerminationHandlers();
    await stopServer(server);
  }
}

async function main() {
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
