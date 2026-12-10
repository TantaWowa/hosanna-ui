// Canonical browser-capture orchestrator owned by hosanna-ui tests.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { materializeContractRigRuntime } from '../../rigs/runner/materialize-runtime.mjs';
import { defaultContractRigId, getContractRig } from './collection-view-contract-rigs.mjs';

const captureRoot = import.meta.dirname;
const frameworkRoot = resolve(captureRoot, '../../..');
const rigPackageRoot = resolve(captureRoot, '../../rigs');
const rigPackageRequire = createRequire(resolve(rigPackageRoot, 'package.json'));
const { chromium } = rigPackageRequire('playwright');
const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const rigId = args.rig || defaultContractRigId;
const captureOnly = args['capture-only'] === 'true';
const traversalOnly = args['traversal-only'] === 'true';
const baseOnly = args['base-only'] === 'true';
const horizontalOnly = args['horizontal-only'] === 'true';
const tabsOnly = args['tabs-only'] === 'true';
const singleOnly = args['single-only'] === 'true';
const visibleOnly = args['visible-only'] === 'true';
const append = args.append === 'true';
const onlyStrategy = args.strategy;
const onlyTab = args.tab;
const onlyRow = args.row;
const onlyScenario = args.scenario;
const onlyRows = args.rows === undefined ? undefined : Number(args.rows);
// Generic capture profiles call these journeys; accept the documented
// --scenario alias so focused commands behave consistently across profiles.
const onlyJourney = args.journey || args.scenario;
const onlySecondary = args.secondary;
const debug = args.debug === 'true';
const vitePort = Number(args['vite-port'] || 5170);
const managementPort = Number(args['management-port'] || 59150);
const webAppPort = Number(args['web-app-port'] || managementPort + 1);
const deviceAppPort = Number(args['device-app-port'] || managementPort + 2);
const extensionPort = Number(args['extension-port'] || managementPort + 3);
const rig = getContractRig(rigId);
const artifact = resolve(process.env.HOSANNA_CV_CAPTURE_FILE || rig.artifact);
const baseUrl = `http://localhost:${vitePort}/`;
const requiredPorts = [vitePort, managementPort, webAppPort, deviceAppPort, extensionPort];
const captureEnvironment = {
  ...process.env,
  HOSANNA_MANAGEMENT_PORT: String(managementPort),
  HOSANNA_EXTENSION_PORT: String(extensionPort),
};
const debuggerLaunchFields = managementPort === 59150 && webAppPort === 59151
  ? {}
  : {
    hsTestMode: 'true',
    hsTestRunId: `collection-view-contract-${process.pid}`,
    hsTestManagementPort: String(managementPort),
    hsTestWebAppPort: String(webAppPort),
    hsTestDeviceAppPort: String(deviceAppPort),
  };
const debuggerLaunchQuery = new URLSearchParams(debuggerLaunchFields).toString();
const withDebuggerLaunchQuery = (query) => debuggerLaunchQuery
  ? `${query}&${debuggerLaunchQuery}`
  : query;

const run = (command, args, options = {}) => new Promise((resolveRun, rejectRun) => {
  const child = spawn(command, args, { stdio: 'inherit', ...options });
  child.once('error', rejectRun);
  child.once('exit', (code, signal) => {
    if (code === 0) resolveRun();
    else rejectRun(new Error(`${command} ${args.join(' ')} failed (${signal || code})`));
  });
});

const waitForServer = async () => {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (server?.exitCode !== null) {
      throw new Error(`Contract rig launcher exited before ${baseUrl} became ready`);
    }
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {}
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 500));
  }
  throw new Error(`Timed out waiting for ${baseUrl}`);
};

const waitForCaptureAppsDisconnected = async () => {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://localhost:${managementPort}/connected-apps`);
      const payload = await response.json();
      if (!(payload.apps ?? []).some((app) => app.connected)) return;
    } catch {}
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 50));
  }
  throw new Error('Previous browser capture app did not disconnect from the debugger');
};

const isPortAvailable = (port) => new Promise((resolveAvailable, rejectAvailable) => {
  const probe = createNetServer();
  probe.unref();
  probe.once('error', (error) => {
    if (error?.code === 'EADDRINUSE') resolveAvailable(false);
    else rejectAvailable(error);
  });
  probe.listen(port, '127.0.0.1', () => {
    probe.close((error) => {
      if (error) rejectAvailable(error);
      else resolveAvailable(true);
    });
  });
});

const assertPortsAvailable = async (ports) => {
  const occupied = [];
  for (const port of ports) {
    if (!await isPortAvailable(port)) occupied.push(port);
  }
  if (occupied.length > 0) {
    throw new Error(
      `CollectionView capture requires free local ports; already in use: ${occupied.join(', ')}`,
    );
  }
};

const waitForChildExit = async (child, timeoutMs) => {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  let timer;
  try {
    await Promise.race([
      once(child, 'exit'),
      new Promise((_, rejectWait) => {
        timer = setTimeout(
          () => rejectWait(new Error(`Timed out waiting for process ${child.pid} to exit`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

const signalProcessGroup = (
  child,
  signal,
  { ignorePermissionDenied = false } = {},
) => {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (
      error?.code !== 'ESRCH' &&
      !(ignorePermissionDenied && error?.code === 'EPERM')
    ) {
      throw error;
    }
  }
};

const waitForPortsAvailable = async (ports, timeoutMs = 10_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const availability = await Promise.all(ports.map(isPortAvailable));
    if (availability.every(Boolean)) return;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error(`Launcher ports were not released after shutdown: ${ports.join(', ')}`);
};

const terminateServerAndWait = async (child) => {
  if (!child) return;
  if (child.exitCode === null && child.signalCode === null) {
    signalProcessGroup(child, 'SIGTERM');
    try {
      await waitForChildExit(child, 10_000);
    } catch {
      signalProcessGroup(child, 'SIGKILL');
      await waitForChildExit(child, 5_000);
    }
  }
  await waitForPortsAvailable(requiredPorts);
};

let server;
let browser;
let executionRuntime;
let cleanupPromise;

const cleanup = async () => {
  if (cleanupPromise) return cleanupPromise;
  cleanupPromise = (async () => {
    const errors = [];
    const attempt = async (label, action) => {
      try {
        await action();
      } catch (error) {
        errors.push(new Error(`${label}: ${error?.message || error}`, { cause: error }));
      }
    };

    await attempt('close browser', async () => {
      if (browser) await browser.close();
    });
    await attempt('terminate contract rig launcher', async () => {
      await terminateServerAndWait(server);
    });
    await attempt('remove disposable contract rig runtime', async () => {
      if (executionRuntime) await executionRuntime.cleanup();
    });
    return errors;
  })();
  return cleanupPromise;
};

let emergencyCleanupStarted = false;
const emergencyCleanup = async (exitCode) => {
  if (emergencyCleanupStarted) return;
  emergencyCleanupStarted = true;
  const errors = [];
  const attempt = (label, action) => {
    try {
      action();
    } catch (error) {
      errors.push(new Error(`${label}: ${error?.message || error}`, { cause: error }));
    }
  };
  const blockBriefly = (milliseconds) => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
  };

  if (browser) {
    try {
      await Promise.race([
        browser.close(),
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('browser close timed out after 2 seconds')), 2_000);
        }),
      ]);
    } catch (error) {
      errors.push(new Error(`close browser: ${error?.message || error}`, { cause: error }));
    }
  }
  attempt('terminate contract rig launcher immediately', () => {
    signalProcessGroup(server, 'SIGTERM');
    blockBriefly(250);
    // On macOS the already-terminated detached group can briefly report EPERM
    // instead of ESRCH while the parent event loop is blocked in this handler.
    signalProcessGroup(server, 'SIGKILL', { ignorePermissionDenied: true });
    blockBriefly(100);
  });
  attempt('remove disposable contract rig runtime', () => {
    const runtimeRoot = executionRuntime?.runtimeRoot;
    if (!runtimeRoot) return;
    const relativeRuntime = relative(tmpdir(), runtimeRoot);
    const isTemporaryChild = relativeRuntime !== '' &&
      relativeRuntime !== '..' &&
      !relativeRuntime.startsWith(`..${sep}`);
    if (!isTemporaryChild) {
      throw new Error(`Refusing to remove non-temporary contract rig runtime: ${runtimeRoot}`);
    }
    rmSync(runtimeRoot, { recursive: true, force: true });
  });

  for (const error of errors) console.error(error);
  process.exit(errors.length > 0 ? 1 : exitCode);
};
process.once('SIGINT', () => void emergencyCleanup(130));
process.once('SIGTERM', () => void emergencyCleanup(143));
process.once('SIGHUP', () => void emergencyCleanup(129));

await assertPortsAvailable(requiredPorts);
executionRuntime = await materializeContractRigRuntime({ frameworkRoot });
const executionRoot = executionRuntime.runtimeRoot;

let captureError;
try {
  if (!append) await rm(artifact, { force: true });

  server = spawn('npx', [
    'hst',
    'run',
    'web',
    'dev',
    'browser',
    '--no-open',
    `--vitePort=${vitePort}`,
    `--managementPort=${managementPort}`,
    `--webAppPort=${webAppPort}`,
    `--deviceAppPort=${deviceAppPort}`,
    `--extensionPort=${extensionPort}`,
  ], {
    cwd: executionRoot,
    stdio: 'inherit',
    detached: true,
    env: captureEnvironment,
  });
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  let journeyBrowserContext = await browser.newContext();
  let page = await journeyBrowserContext.newPage();
  const observePage = (capturePage) => {
    capturePage.on('pageerror', (error) => {
      console.error('[browser pageerror]', error.stack || error);
    });
    capturePage.on('console', (message) => {
      if (debug || message.type() === 'error') {
        const location = message.location();
        const source = location.url
          ? ` (${location.url}:${location.lineNumber}:${location.columnNumber})`
          : '';
        console.error(`[browser console:${message.type()}]${source}`, message.text());
      }
    });
  };
  observePage(page);

  if (rig.captureProfile === 'strategy-row-count') {
    for (const rowCount of rig.rowCounts.filter((value) => onlyRows === undefined || value === onlyRows)) {
      for (const strategy of rig.strategies.filter((value) => !onlyStrategy || value === onlyStrategy)) {
        for (const journey of rig.journeys.filter((value) => !onlyJourney || value === onlyJourney)) {
          const variant = `rows-${rowCount}`;
          const url = `${baseUrl}?${withDebuggerLaunchQuery(`adapters=keyboard,mouse&defaultSpringboardRig=${rig.originalName}&noAutoOpenLastScreen=true&cvContractStrategy=${strategy}&cvContractRows=${rowCount}`)}`;
          console.log(`\nCapturing ${rigId}/${variant}/${strategy}/${journey}`);
          for (let attempt = 1; attempt <= 3; attempt++) {
            await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
            await new Promise((resolveDelay) => setTimeout(resolveDelay, 2_000));
            try {
              await run('node', [
                resolve(captureRoot, 'capture-collection-view-rig-journey.mjs'),
                `--fixture=${rig.fixture}`,
                `--variant=${variant}`,
                `--strategy=${strategy}`,
                `--journey=${journey}`,
                `--collection-view-id=${rig.collectionViewId}`,
                `--entry-key-count=${rig.entryKeyCount ?? 0}`,
                ...(rig.captureArgs ?? []),
                ...(onlyRow ? [`--row=${onlyRow}`] : []),
                `--out=${artifact}`,
              ], { cwd: frameworkRoot, env: captureEnvironment });
              break;
            } catch (error) {
              if (attempt === 3) throw error;
              console.warn(`Capture host was not ready; retrying ${variant}/${strategy}/${journey} (${attempt}/3)`);
            }
          }
        }
      }
    }
  }
  if (rig.captureProfile === 'journeys') {
    for (const variant of rig.variants) {
      for (const strategy of rig.strategies.filter((value) => !onlyStrategy || value === onlyStrategy)) {
        for (const journey of rig.journeys.filter((value) => !onlyJourney || value === onlyJourney)) {
          await page.close();
          if (journeyBrowserContext) await journeyBrowserContext.close();
          await waitForCaptureAppsDisconnected();
          journeyBrowserContext = await browser.newContext();
          page = await journeyBrowserContext.newPage();
          observePage(page);
          const query = new URLSearchParams({
            adapters: 'keyboard,mouse',
            defaultSpringboardRig: rig.originalName,
            noAutoOpenLastScreen: 'true',
            cvContractJourney: journey,
            ...debuggerLaunchFields,
            ...(rig.launchStrategyArg ? { [rig.launchStrategyArg]: strategy } : {}),
          });
          const url = `${baseUrl}?${query}`;
          console.log(`\nCapturing ${rigId}/${variant}/${strategy}/${journey}`);
          for (let attempt = 1; attempt <= 3; attempt++) {
            await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
            await new Promise((resolveDelay) => setTimeout(resolveDelay, 2_000));
            try {
              await run('node', [
                resolve(captureRoot, 'capture-collection-view-rig-journey.mjs'),
                `--fixture=${rig.fixture}`,
                `--variant=${variant}`,
                `--strategy=${strategy}`,
                `--journey=${journey}`,
                `--collection-view-id=${rig.collectionViewId}`,
                `--entry-key-count=${rig.entryKeyCount ?? 0}`,
                ...(rig.captureArgs ?? []),
                ...(onlyRow !== undefined ? [`--row=${onlyRow}`] : []),
                `--out=${artifact}`,
              ], { cwd: frameworkRoot, env: captureEnvironment });
              break;
            } catch (error) {
              if (attempt === 3) throw error;
              console.warn(`Capture host was not ready; retrying ${variant}/${strategy}/${journey} (${attempt}/3)`);
              await page.close().catch(() => undefined);
              await journeyBrowserContext.close().catch(() => undefined);
              await waitForCaptureAppsDisconnected();
              journeyBrowserContext = await browser.newContext();
              page = await journeyBrowserContext.newPage();
              observePage(page);
            }
          }
        }
      }
    }
  }
  if (rig.captureProfile === 'configured-journeys') {
    const cases = rig.captureCases.filter((captureCase) =>
      (!onlyStrategy || captureCase.strategy === onlyStrategy) &&
      (!onlyJourney || captureCase.journey === onlyJourney) &&
      (!onlyTab || captureCase.tab === onlyTab) &&
      (!onlySecondary || captureCase.secondary === onlySecondary)
    );
    for (const captureCase of cases) {
      const query = new URLSearchParams({
        adapters: 'keyboard,mouse',
        defaultSpringboardRig: rig.originalName,
        noAutoOpenLastScreen: 'true',
        ...debuggerLaunchFields,
        ...captureCase.launchArgs,
      });
      const url = `${baseUrl}?${query}`;
      console.log(`\nCapturing ${rigId}/${captureCase.variant}/${captureCase.strategy}/${captureCase.journey}`);
      for (let attempt = 1; attempt <= 3; attempt++) {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 2_000));
        try {
          if (captureCase.prepareArgs?.length) {
            await run('node', [resolve(captureRoot, rig.prepareScript), ...captureCase.prepareArgs], {
              cwd: frameworkRoot,
              env: captureEnvironment,
            });
          }
          await run('node', [
            resolve(captureRoot, 'capture-collection-view-rig-journey.mjs'),
            `--fixture=${rig.fixture}`,
            `--variant=${captureCase.variant}`,
            `--strategy=${captureCase.strategy}`,
            `--journey=${captureCase.journey}`,
            `--collection-view-id=${rig.collectionViewId}`,
            `--entry-key-count=${rig.entryKeyCount ?? 0}`,
            ...(rig.captureArgs ?? []),
            ...(captureCase.captureArgs ?? []),
            ...(onlyRow !== undefined ? [`--row=${onlyRow}`] : []),
            `--out=${artifact}`,
          ], { cwd: frameworkRoot, env: captureEnvironment });
          break;
        } catch (error) {
          if (attempt === 3) throw error;
          console.warn(`Capture host was not ready; retrying ${captureCase.variant}/${captureCase.strategy}/${captureCase.journey} (${attempt}/3)`);
        }
      }
    }
  }

  for (const [strategy, scenario] of (rig.captureProfile ? [] : traversalOnly || horizontalOnly || tabsOnly || singleOnly || visibleOnly ? [] : rig.scenarios)
    .filter(([strategy, scenario]) => (!onlyStrategy || strategy === onlyStrategy) && (!onlyScenario || scenario === onlyScenario))) {
    const url = `${baseUrl}?${withDebuggerLaunchQuery(`adapters=keyboard,mouse&defaultSpringboardRig=${rig.originalName}&noAutoOpenLastScreen=true&${rig.launchStrategyArg}=${strategy}`)}`;
    console.log(`\nCapturing ${strategy}:${scenario}`);
    for (let attempt = 1; attempt <= 3; attempt++) {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 1_000));
      const originalArgv = process.argv;
      process.argv = [
        process.execPath,
        resolve(captureRoot, 'capture-collection-view-contract.mjs'),
        `--strategy=${strategy}`,
        `--scenario=${scenario}`,
        `--out=${artifact}`,
      ];
      const previousManagementPort = process.env.HOSANNA_MANAGEMENT_PORT;
      const previousExtensionPort = process.env.HOSANNA_EXTENSION_PORT;
      process.env.HOSANNA_MANAGEMENT_PORT = String(managementPort);
      process.env.HOSANNA_EXTENSION_PORT = String(extensionPort);
      try {
        const captureUrl = pathToFileURL(process.argv[1]);
        captureUrl.searchParams.set('run', `${strategy}-${scenario}-${attempt}-${Date.now()}`);
        await import(captureUrl.href);
        break;
      } catch (error) {
        if (!String(error).includes('collectionView not found') || attempt === 3) throw error;
        console.warn(`CollectionView was not ready; retrying ${strategy}:${scenario} (${attempt}/3)`);
      } finally {
        process.argv = originalArgv;
        if (previousManagementPort === undefined) delete process.env.HOSANNA_MANAGEMENT_PORT;
        else process.env.HOSANNA_MANAGEMENT_PORT = previousManagementPort;
        if (previousExtensionPort === undefined) delete process.env.HOSANNA_EXTENSION_PORT;
        else process.env.HOSANNA_EXTENSION_PORT = previousExtensionPort;
      }
    }
  }

  for (const strategy of rig.captureProfile || baseOnly ? [] : ['floating', 'fixed', 'hybrid'].filter((value) => !onlyStrategy || value === onlyStrategy)) {
    for (const tab of (visibleOnly ? [] : ['supplements', 'collections', 'categories', 'related']).filter((value) => !onlyTab || value === onlyTab)) {
      const url = `${baseUrl}?${withDebuggerLaunchQuery(`adapters=keyboard,mouse&defaultSpringboardRig=${rig.originalName}&noAutoOpenLastScreen=true&${rig.launchStrategyArg}=${strategy}`)}`;
      if (!horizontalOnly && !singleOnly) {
        console.log(`\nCapturing ${strategy}:tab-${tab}`);
        await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 2_000));
        await run('node', [
          resolve(captureRoot, 'capture-collection-view-tab-switch.mjs'),
          `--strategy=${strategy}`,
          `--tab=${tab}`,
          `--out=${artifact}`,
        ], { cwd: frameworkRoot, env: captureEnvironment });
      }

      if (!tabsOnly && !singleOnly && strategy === 'fixed') {
        console.log(`\nCapturing ${strategy}:${tab} horizontal traversal`);
        await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 2_000));
        await run('node', [
          resolve(captureRoot, 'capture-collection-view-horizontal-traversal.mjs'),
          `--strategy=${strategy}`,
          `--tab=${tab}`,
          `--out=${artifact}`,
        ], { cwd: frameworkRoot, env: captureEnvironment });
      }
    }

    if (!tabsOnly && !singleOnly && !onlyTab && strategy === 'fixed') {
      const horizontalUrl = `${baseUrl}?${withDebuggerLaunchQuery(`adapters=keyboard,mouse&defaultSpringboardRig=${rig.originalName}&noAutoOpenLastScreen=true&${rig.launchStrategyArg}=${strategy}`)}`;
      console.log(`\nCapturing ${strategy}:all visible rows horizontal traversal`);
      await page.goto(horizontalUrl, { waitUntil: 'networkidle', timeout: 60_000 });
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 2_000));
      await run('node', [
        resolve(captureRoot, 'capture-collection-view-horizontal-traversal.mjs'),
        `--strategy=${strategy}`,
        ...(onlyRow ? [`--row=${onlyRow}`] : []),
        `--out=${artifact}`,
      ], { cwd: frameworkRoot, env: captureEnvironment });
    }

    if (!horizontalOnly && !tabsOnly && !visibleOnly) {
      const url = `${baseUrl}?${withDebuggerLaunchQuery(`adapters=keyboard,mouse&defaultSpringboardRig=${rig.originalName}&noAutoOpenLastScreen=true&${rig.launchStrategyArg}=${strategy}`)}`;
      console.log(`\nCapturing ${strategy}:single traversal`);
      for (let attempt = 1; attempt <= 3; attempt++) {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 2_000));
        try {
          await run('node', [
            resolve(captureRoot, 'capture-collection-view-single-traversal.mjs'),
            `--strategy=${strategy}`,
            `--out=${artifact}`,
          ], { cwd: frameworkRoot, env: captureEnvironment });
          break;
        } catch (error) {
          if (!String(error).includes('failed (1)') || attempt === 3) throw error;
          console.warn(`Traversal capture was not ready; retrying ${strategy} (${attempt}/3)`);
        }
      }
    }
  }

  if (!captureOnly) {
    await run('npm', ['run', 'test:collection-view-contracts:capture'], {
      cwd: frameworkRoot,
      env: { ...process.env, HOSANNA_CV_CAPTURE_FILE: artifact },
    });
    console.log(`\nCollectionView runtime contracts passed. Artifact: ${artifact}`);
  } else {
    console.log(`\nCapture-only run complete. Candidate artifact: ${artifact}`);
  }
} catch (error) {
  captureError = error;
}

const cleanupErrors = await cleanup();
if (cleanupErrors.length === 0) {
  console.log(`Disposable contract rig runtime removed: ${executionRoot}`);
}
if (captureError && cleanupErrors.length > 0) {
  throw new AggregateError(
    [captureError, ...cleanupErrors],
    'CollectionView capture failed and cleanup reported errors',
  );
}
if (captureError) throw captureError;
if (cleanupErrors.length > 0) {
  throw new AggregateError(cleanupErrors, 'CollectionView capture cleanup failed');
}
