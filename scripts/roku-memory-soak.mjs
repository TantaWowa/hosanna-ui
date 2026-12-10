#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SOAK_THRESHOLDS,
  analyzeBsprofWithCli,
  collectDebuggerGcAndBscs,
  curlDigest,
  downloadBsprofLocal,
  ecpKeypress,
  ecpRequest,
  evaluateSoakAssertions,
  parseChanperfTelnet,
  parseChanperfXml,
  parseDeviceInfoXml,
  parseLoadedTexturesOutput,
  parseR2d2BitmapsOutput,
  parseSgNodesOutput,
  sendPort8080Command,
  sendPort8080Commands,
  summarizeSnapshots,
} from './roku-memory-telemetry.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
export const DEFAULT_APP_DIR = path.join(REPO_ROOT, 'rigs');

export const DEFAULT_SCENARIO = Object.freeze({
  name: 'default-navigation-soak',
  launchWaitSeconds: 12,
  startupSteps: [],
  cycleSteps: [
    { key: 'Down', waitMs: 500 },
    { key: 'Right', waitMs: 500 },
    { key: 'Select', waitMs: 1800 },
    { key: 'Down', waitMs: 500 },
    { key: 'Back', waitMs: 1500 },
    { key: 'Left', waitMs: 500 },
    { key: 'Up', waitMs: 500 },
  ],
});

function formatTimestamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function readGitRevision(dir) {
  if (!dir || !fs.existsSync(dir)) return null;
  const rev = spawnSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' });
  if (rev.status !== 0) return null;
  const branch = spawnSync('git', ['-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' });
  return {
    commit: rev.stdout.trim(),
    branch: branch.status === 0 ? branch.stdout.trim() : null,
  };
}

function parseNumberOption(raw, name, { min = 0, allowFloat = false } = {}) {
  const num = allowFloat ? Number.parseFloat(raw) : Number.parseInt(raw, 10);
  if (!Number.isFinite(num) || num < min) {
    throw new Error(`Invalid ${name}: ${raw}`);
  }
  return num;
}

export function printHelp() {
  console.log(`Usage: node scripts/roku-memory-soak.mjs [options]

Runs a repeatable Roku memory soak against any Hosanna Roku app (defaults to rigs/),
collects post-warmup snapshots (RAM, sgnodes roots/all, loaded_textures/r2d2_bitmaps,
debugger gc ORPHANED and bscs), and asserts ORPHANED === 0 plus flat node and texture trends.

Options:
  --host <ip>                       Roku IP address (default: ROKU_IP env var)
  --password <pw>                   Roku dev password (default: ROKU_DEVPASSWORD env var)
  --app <dir>                       Consumer Roku app directory (default: <repo>/rigs)
  --source-root <dir>               Staged Roku source root relative to --app (default: platforms/roku/src)
  --build-cmd <cmd>                 Optional shell command to build before deploy (e.g. "npm run build:roku")
  --skip-build                      Skip running --build-cmd
  --skip-deploy                     Skip sideloading; relaunch existing dev channel via ECP
  --target <name>                   Optional SceneGraph target name for port 8080 loaded_textures
  --scenario <path>                 Optional JSON file defining startupSteps and cycleSteps
  --warmup-cycles <n>               Warmup cycles before baseline snapshot (default: 1)
  --iterations <n>                  Measured soak iterations after warmup (default: 3)
  --launch-wait-seconds <n>         Seconds to wait after launch before warmup (default: 12)
  --settle-seconds <n>              Seconds to wait before each telemetry snapshot (default: 3)
  --max-orphaned <n>                Max allowed GC ORPHANED BSCs (default: ${DEFAULT_SOAK_THRESHOLDS.maxOrphaned})
  --max-sg-roots-delta <n>          Max allowed sgnodes roots growth after warmup (default: ${DEFAULT_SOAK_THRESHOLDS.maxSgNodesRootsDelta})
  --max-sg-all-delta <n>            Max allowed sgnodes all growth after warmup (default: ${DEFAULT_SOAK_THRESHOLDS.maxSgNodesAllDelta})
  --max-texture-count-delta <n>     Max allowed texture count growth after warmup (default: ${DEFAULT_SOAK_THRESHOLDS.maxTextureCountDelta})
  --max-texture-bytes-delta-mib <n> Max allowed texture bytes growth in MiB (default: ${DEFAULT_SOAK_THRESHOLDS.maxTextureBytesDeltaMiB})
  --max-ram-delta-mib <n>           Optional max allowed RAM growth in MiB after warmup
  --no-assert                       Record metrics and print verdict without failing exit code
  --bsprof                          Inject bsprof_enable=1/bsprof_enable_mem=1 on sideload and collect .bsprof
  --bsprof-file <path>              Destination path for downloaded .bsprof file
  --bsprof-top <n>                  Top N allocations for bsprof-cli analysis (default: 20)
  --output <path>                   JSON report path (default: artifacts/roku-memory-soak/soak-<ts>.json)
  -h, --help                        Show help
`);
}

export function parseSoakArgs(argv, env = process.env) {
  const options = {
    host: env.ROKU_IP || env.ROKU_DEV_TARGET || env.ROKU_DEVICE || '',
    password: env.ROKU_DEVPASSWORD || env.ROKU_DEVICE_PASSWORD || '',
    appDir: DEFAULT_APP_DIR,
    sourceRoot: 'platforms/roku/src',
    buildCmd: '',
    skipBuild: false,
    skipDeploy: false,
    target: '',
    scenarioPath: '',
    warmupCycles: 1,
    iterations: 3,
    launchWaitSeconds: null,
    settleSeconds: 3,
    bsprof: false,
    bsprofFile: '',
    bsprofTop: 20,
    outputPath: '',
    assertGate: true,
    thresholds: { ...DEFAULT_SOAK_THRESHOLDS },
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return argv[i];
    };

    switch (arg) {
      case '--host':
        options.host = next();
        break;
      case '--password':
        options.password = next();
        break;
      case '--app':
      case '--project-dir':
        options.appDir = path.resolve(next());
        break;
      case '--source-root':
        options.sourceRoot = next();
        break;
      case '--build-cmd':
        options.buildCmd = next();
        break;
      case '--skip-build':
        options.skipBuild = true;
        break;
      case '--skip-deploy':
        options.skipDeploy = true;
        break;
      case '--target':
        options.target = next();
        break;
      case '--scenario':
        options.scenarioPath = path.resolve(next());
        break;
      case '--warmup-cycles':
        options.warmupCycles = parseNumberOption(next(), '--warmup-cycles', { min: 0 });
        break;
      case '--iterations':
        options.iterations = parseNumberOption(next(), '--iterations', { min: 1 });
        break;
      case '--launch-wait-seconds':
        options.launchWaitSeconds = parseNumberOption(next(), '--launch-wait-seconds', { min: 0 });
        break;
      case '--settle-seconds':
        options.settleSeconds = parseNumberOption(next(), '--settle-seconds', { min: 0 });
        break;
      case '--max-orphaned':
        options.thresholds.maxOrphaned = parseNumberOption(next(), '--max-orphaned', { min: 0 });
        break;
      case '--max-sg-roots-delta':
        options.thresholds.maxSgNodesRootsDelta = parseNumberOption(next(), '--max-sg-roots-delta', { min: 0 });
        break;
      case '--max-sg-all-delta':
        options.thresholds.maxSgNodesAllDelta = parseNumberOption(next(), '--max-sg-all-delta', { min: 0 });
        break;
      case '--max-texture-count-delta':
        options.thresholds.maxTextureCountDelta = parseNumberOption(next(), '--max-texture-count-delta', { min: 0 });
        break;
      case '--max-texture-bytes-delta-mib':
        options.thresholds.maxTextureBytesDeltaMiB = parseNumberOption(next(), '--max-texture-bytes-delta-mib', {
          min: 0,
          allowFloat: true,
        });
        break;
      case '--max-ram-delta-mib':
        options.thresholds.maxRamDeltaMiB = parseNumberOption(next(), '--max-ram-delta-mib', {
          min: 0,
          allowFloat: true,
        });
        break;
      case '--no-assert':
        options.assertGate = false;
        break;
      case '--bsprof':
        options.bsprof = true;
        break;
      case '--bsprof-file':
        options.bsprofFile = path.resolve(next());
        break;
      case '--bsprof-top':
        options.bsprofTop = parseNumberOption(next(), '--bsprof-top', { min: 1 });
        break;
      case '--output':
        options.outputPath = path.resolve(next());
        break;
      case '-h':
      case '--help':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

export function loadScenario(scenarioPath) {
  if (!scenarioPath) {
    return DEFAULT_SCENARIO;
  }
  const parsed = JSON.parse(fs.readFileSync(scenarioPath, 'utf8'));
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.cycleSteps)) {
    throw new Error(`Invalid scenario file ${scenarioPath}: expected JSON object with a "cycleSteps" array.`);
  }
  return {
    name: parsed.name || path.basename(scenarioPath, path.extname(scenarioPath)),
    launchWaitSeconds: typeof parsed.launchWaitSeconds === 'number' ? parsed.launchWaitSeconds : DEFAULT_SCENARIO.launchWaitSeconds,
    startupSteps: Array.isArray(parsed.startupSteps) ? parsed.startupSteps : [],
    cycleSteps: parsed.cycleSteps,
    target: typeof parsed.target === 'string' ? parsed.target : '',
  };
}

function runBuildCommand(appDir, buildCmd) {
  if (!buildCmd) return;
  console.log(`[soak] Running build in ${appDir}: ${buildCmd}`);
  const res = spawnSync(buildCmd, {
    cwd: appDir,
    shell: true,
    stdio: 'inherit',
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`Build command failed with exit code ${res.status}: ${buildCmd}`);
  }
}

function injectBsprofIntoManifest(manifestPath) {
  const original = fs.readFileSync(manifestPath, 'utf8');
  const filtered = original
    .split(/\r?\n/)
    .filter((line) => !/^\s*bsprof_(?:enable|enable_mem|data_dest)\s*=/i.test(line))
    .join('\n')
    .trimEnd();
  return `${filtered}\nbsprof_enable=1\nbsprof_enable_mem=1\nbsprof_data_dest=local\n`;
}

async function sideloadChannel({ host, password, sourceDir, bsprof }) {
  if (!fs.existsSync(path.join(sourceDir, 'manifest'))) {
    throw new Error(`Staged Roku source root does not contain a manifest: ${sourceDir}`);
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-roku-soak-'));
  const stageDir = path.join(tmpDir, 'pkg');
  const zipPath = path.join(tmpDir, 'channel.zip');

  try {
    fs.cpSync(sourceDir, stageDir, { recursive: true });
    if (bsprof) {
      const manifestPath = path.join(stageDir, 'manifest');
      fs.writeFileSync(manifestPath, injectBsprofIntoManifest(manifestPath), 'utf8');
    }

    const zipRes = spawnSync('zip', ['-qr', zipPath, '.'], { cwd: stageDir, encoding: 'utf8' });
    if (zipRes.error) throw zipRes.error;
    if (zipRes.status !== 0) {
      throw new Error(`Failed to create sideload zip: ${zipRes.stderr || zipRes.stdout}`);
    }

    await ecpRequest(host, 'POST', '/keypress/Home').catch(() => {});
    await delay(1000);

    console.log(`[soak] Sideloading ${sourceDir} to ${host}${bsprof ? ' (with bsprof)' : ''}...`);
    const body = curlDigest(`http://${host}/plugin_install`, password, [
      '-F', 'mysubmit=Replace',
      '-F', `archive=@${zipPath}`,
    ]).toString('utf8');

    if (/Install Failure/i.test(body)) {
      const msgMatch = body.match(/Install Failure[^<\n]*/i);
      throw new Error(`Roku sideload failed: ${msgMatch ? msgMatch[0] : body.slice(0, 300)}`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function assertDevChannelActive(host) {
  const active = await ecpRequest(host, 'GET', '/query/active-app');
  if (!/<app\b[^>]*\bid="dev"/i.test(active.body)) {
    throw new Error(`Dev channel is no longer active on Roku (active-app: ${active.body.trim()})`);
  }
}

async function executeSteps(host, steps) {
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    if (typeof step.sleepMs === 'number' && step.sleepMs > 0) {
      await delay(step.sleepMs);
      continue;
    }
    if (typeof step.key === 'string' && step.key.length > 0) {
      const count = typeof step.repeat === 'number' && step.repeat > 0 ? step.repeat : 1;
      const waitMs = typeof step.waitMs === 'number' ? step.waitMs : 400;
      for (let i = 0; i < count; i += 1) {
        await ecpKeypress(host, step.key, waitMs);
      }
    }
  }
}

async function captureSnapshot({ host, label, settleSeconds, target }) {
  if (settleSeconds > 0) {
    await delay(settleSeconds * 1000);
  }
  await assertDevChannelActive(host);

  const snapshot = {
    label,
    capturedAt: new Date().toISOString(),
    deviceInfo: null,
    ram: null,
    chanperfXml: null,
    chanperfTelnet: null,
    sgNodesRoots: null,
    sgNodesAll: null,
    loadedTextures: null,
    gc: null,
    bscs: null,
    errors: [],
  };

  try {
    const devRes = await ecpRequest(host, 'GET', '/query/device-info');
    snapshot.deviceInfo = parseDeviceInfoXml(devRes.body);
  } catch (err) {
    snapshot.errors.push(`device-info: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const perfRes = await ecpRequest(host, 'GET', '/query/chanperf?duration-seconds=1');
    snapshot.chanperfXml = parseChanperfXml(perfRes.body);
  } catch (err) {
    snapshot.errors.push(`ecp-chanperf: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const telnetPerf = await sendPort8080Command(host, 'chanperf');
    snapshot.chanperfTelnet = parseChanperfTelnet(telnetPerf);
  } catch (err) {
    snapshot.errors.push(`telnet-chanperf: ${err instanceof Error ? err.message : String(err)}`);
  }

  snapshot.ram = snapshot.chanperfXml?.residentKiB != null
    ? {
        source: 'ecp-chanperf',
        residentKiB: snapshot.chanperfXml.residentKiB,
        residentMiB: snapshot.chanperfXml.residentMiB,
        residentBytes: snapshot.chanperfXml.residentBytes,
        anonBytes: snapshot.chanperfXml.anonBytes,
        fileBytes: snapshot.chanperfXml.fileBytes,
        sharedBytes: snapshot.chanperfXml.sharedBytes,
        swapBytes: snapshot.chanperfXml.swapBytes,
      }
    : (snapshot.chanperfTelnet?.residentKiB != null
        ? {
            source: 'telnet-chanperf',
            residentKiB: snapshot.chanperfTelnet.residentKiB,
            residentMiB: snapshot.chanperfTelnet.residentMiB,
            residentBytes: snapshot.chanperfTelnet.residentBytes,
            anonBytes: snapshot.chanperfTelnet.anonBytes,
            fileBytes: snapshot.chanperfTelnet.fileBytes,
            sharedBytes: snapshot.chanperfTelnet.sharedBytes,
            swapBytes: snapshot.chanperfTelnet.swapBytes,
          }
        : null);

  try {
    const rootsRaw = await sendPort8080Command(host, 'sgnodes roots');
    snapshot.sgNodesRoots = parseSgNodesOutput(rootsRaw);
  } catch (err) {
    snapshot.errors.push(`sgnodes-roots: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const allRaw = await sendPort8080Command(host, 'sgnodes all', { timeoutMs: 15_000 });
    snapshot.sgNodesAll = parseSgNodesOutput(allRaw);
  } catch (err) {
    snapshot.errors.push(`sgnodes-all: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    let parsedTex;
    if (target) {
      const outputs = await sendPort8080Commands(host, [`target ${target}`, 'loaded_textures'], { timeoutMs: 12_000 });
      parsedTex = parseLoadedTexturesOutput(outputs[outputs.length - 1]);
    } else {
      const raw = await sendPort8080Command(host, 'loaded_textures', { timeoutMs: 12_000 });
      parsedTex = parseLoadedTexturesOutput(raw);
    }

    if (parsedTex.notImplemented || !parsedTex.recognized || (parsedTex.count === 0 && parsedTex.usedBytes === 0)) {
      const r2d2Raw = await sendPort8080Command(host, 'r2d2_bitmaps', { timeoutMs: 12_000 });
      const parsedR2d2 = parseR2d2BitmapsOutput(r2d2Raw);
      snapshot.loadedTextures = {
        ...parsedR2d2,
        source: 'r2d2_bitmaps',
        fontGlyphCount: parsedTex.fontGlyphCount,
      };
    } else {
      snapshot.loadedTextures = {
        ...parsedTex,
        source: 'loaded_textures',
      };
    }
  } catch (err) {
    snapshot.errors.push(`loaded_textures: ${err instanceof Error ? err.message : String(err)}`);
  }

  const debuggerData = await collectDebuggerGcAndBscs(host);
  if (debuggerData.error) {
    snapshot.errors.push(`debugger: ${debuggerData.error}`);
  }
  snapshot.gc = debuggerData.gc;
  snapshot.bscs = debuggerData.bscs;

  console.log(
    `[soak] Snapshot "${label}": RAM=${snapshot.ram?.residentMiB ?? 'n/a'} MiB, ` +
    `ORPHANED=${snapshot.gc?.totalOrphaned ?? 'n/a'} (render=${snapshot.gc?.renderOrphaned ?? 'n/a'}, task=${snapshot.gc?.taskOrphaned ?? 'n/a'}), ` +
    `sgRoots=${snapshot.sgNodesRoots?.count ?? 'n/a'}, sgAll=${snapshot.sgNodesAll?.count ?? 'n/a'}, ` +
    `textures=${snapshot.loadedTextures?.count ?? 'n/a'} (${snapshot.loadedTextures?.usedMiB ?? 'n/a'} MiB)`,
  );

  return snapshot;
}

export async function runSoak(options) {
  if (!options.host) {
    throw new Error('Roku host is required. Pass --host <ip> or set ROKU_IP.');
  }
  if ((!options.skipDeploy || options.bsprof) && !options.password) {
    throw new Error('Roku dev password is required for deploy or --bsprof. Pass --password <pw> or set ROKU_DEVPASSWORD.');
  }

  const scenario = loadScenario(options.scenarioPath);
  const launchWaitSeconds = options.launchWaitSeconds ?? scenario.launchWaitSeconds;
  const target = options.target || scenario.target || '';
  const sourceDir = path.isAbsolute(options.sourceRoot)
    ? options.sourceRoot
    : path.join(options.appDir, options.sourceRoot);

  if (!options.skipBuild && options.buildCmd) {
    runBuildCommand(options.appDir, options.buildCmd);
  }

  if (!options.skipDeploy) {
    await sideloadChannel({
      host: options.host,
      password: options.password,
      sourceDir,
      bsprof: options.bsprof,
    });
  } else {
    console.log(`[soak] Relaunching existing dev channel on ${options.host}...`);
    await ecpRequest(options.host, 'POST', '/keypress/Home').catch(() => {});
    await delay(1000);
    await ecpRequest(options.host, 'POST', '/launch/dev');
  }

  if (launchWaitSeconds > 0) {
    console.log(`[soak] Waiting ${launchWaitSeconds}s for app launch...`);
    await delay(launchWaitSeconds * 1000);
  }
  await assertDevChannelActive(options.host);

  if (scenario.startupSteps.length > 0) {
    console.log(`[soak] Running ${scenario.startupSteps.length} startup step(s)...`);
    await executeSteps(options.host, scenario.startupSteps);
  }

  const cycleTimings = [];
  for (let w = 1; w <= options.warmupCycles; w += 1) {
    const startedAt = Date.now();
    console.log(`[soak] Warmup cycle ${w}/${options.warmupCycles} (${scenario.name})...`);
    await executeSteps(options.host, scenario.cycleSteps);
    cycleTimings.push({ label: `warmup-${w}`, durationMs: Date.now() - startedAt });
  }

  const postWarmup = await captureSnapshot({
    host: options.host,
    label: 'post-warmup',
    settleSeconds: options.settleSeconds,
    target,
  });

  const iterations = [];
  for (let i = 1; i <= options.iterations; i += 1) {
    const startedAt = Date.now();
    console.log(`[soak] Iteration ${i}/${options.iterations} (${scenario.name})...`);
    await executeSteps(options.host, scenario.cycleSteps);
    cycleTimings.push({ label: `iteration-${i}`, durationMs: Date.now() - startedAt });
    iterations.push(
      await captureSnapshot({
        host: options.host,
        label: `iteration-${i}`,
        settleSeconds: options.settleSeconds,
        target,
      }),
    );
  }

  let bsprofResult = null;
  if (options.bsprof) {
    console.log('[soak] Exiting dev channel to finalize .bsprof...');
    await ecpRequest(options.host, 'POST', '/keypress/Home');
    await delay(3000);
    const outDir = options.outputPath
      ? path.dirname(options.outputPath)
      : path.join(REPO_ROOT, 'artifacts', 'roku-memory-soak');
    fs.mkdirSync(outDir, { recursive: true });
    const dest = options.bsprofFile || path.join(outDir, `soak-${formatTimestamp()}.bsprof`);
    const downloaded = await downloadBsprofLocal(options.host, options.password, dest);
    let analysis = null;
    let analysisError = null;
    try {
      analysis = analyzeBsprofWithCli(dest, { top: options.bsprofTop });
    } catch (err) {
      analysisError = err instanceof Error ? err.message : String(err);
    }
    bsprofResult = { ...downloaded, analysis, analysisError };
  }

  const summary = summarizeSnapshots(postWarmup, iterations);
  const verdict = evaluateSoakAssertions(summary, options.thresholds);

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    config: {
      scenario: scenario.name,
      warmupCycles: options.warmupCycles,
      iterations: options.iterations,
      launchWaitSeconds,
      settleSeconds: options.settleSeconds,
      thresholds: options.thresholds,
      bsprof: options.bsprof,
    },
    revisions: {
      hosannaUi: readGitRevision(REPO_ROOT),
      app: readGitRevision(options.appDir),
    },
    device: postWarmup.deviceInfo,
    cycleTimings,
    summary,
    verdict,
    snapshots: {
      postWarmup,
      iterations,
    },
    bsprof: bsprofResult,
  };

  if (options.outputPath) {
    fs.mkdirSync(path.dirname(options.outputPath), { recursive: true });
    fs.writeFileSync(options.outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(`[soak] Report written to ${options.outputPath}`);
  }

  console.log('\n=== Roku Memory Soak Verdict ===');
  for (const check of verdict.checks) {
    console.log(`  [${check.passed ? 'PASS' : 'FAIL'}] ${check.name}: ${check.detail}`);
  }
  console.log(`Overall: ${verdict.passed ? 'PASS' : 'FAIL'}`);

  return report;
}

async function main() {
  const options = parseSoakArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }
  const report = await runSoak(options);
  if (options.assertGate && !report.verdict.passed) {
    process.exitCode = 1;
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error(`[soak] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
