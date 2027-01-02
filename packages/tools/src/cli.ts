#!/usr/bin/env node

// hs:exclude-from-platform roku
import * as path from 'path';
import * as fs from 'fs';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { generateAll, watchGeneration, cleanGeneratedFolder } from './generation/generation-utils.js';
import { GenerationMode } from './generation/struct-generator.js';
import { prepareGitIgnore, installSdk, migrateSdk, createTemplateApp } from './updater/sdk-manager.js';

function parseGenerationMode(mode: string): GenerationMode {
  switch (mode) {
    case 'runtime': return GenerationMode.Runtime;
    case 'types': return GenerationMode.Types;
    case 'both': return GenerationMode.Both;
    default: throw new Error(`Invalid mode: ${mode}`);
  }
}
import {
  formatCompilerListEntry,
  getCompilerStatus,
  installCompiler,
  listCompilerVersionsWithCatalog,
} from './updater/compiler-installer.js';
import { generateStructsForFiles } from './generation/generation-utils.js';
import { collectEnvInfo, formatEnvReportWithChecks, allEnvChecksPass } from './lib/env-info.js';
import { findAllTSFiles } from './lib/hosanna-tools-utils.js';
import { runAppConfigResolveCommand } from './lib/cli.app-config-resolve.js';
import { runAppConfigCleanCommand, runAppConfigCompileCommand } from './lib/cli.app-config-compile.js';
import {
  runHosannaConfig,
  type HosannaConfigAction,
  type HosannaConfigUpdates,
} from './lib/hosanna-config.js';
import type { RunPlan, RunPlanFlags, RunPlanFormat } from './run/planner.js';
import type { VideoCapturePlatform, VideoCaptureRect, VideoCaptureSource } from './capture/video-capture.js';

function formatRunPlanText(plan: RunPlan, explain: boolean, command = 'run'): string {
  const lines = [
    `hst ${command} plan: ${plan.resolved.platform} ${plan.resolved.env} ${plan.resolved.target}`,
    '',
    ...plan.shellPreview.map(line => `  ${line}`),
  ];
  if (explain) {
    lines.push('', 'Resolution sources:');
    for (const [key, value] of Object.entries(plan.sources)) {
      lines.push(`  ${key}: ${value}${explainResolvedValue(plan, key)}`);
    }
  }
  return lines.join('\n');
}

function explainResolvedValue(plan: RunPlan, key: string): string {
  if (key === 'hsconfig' && plan.resolved.hsconfig) {
    return ` (${plan.resolved.hsconfig})`;
  }
  if (key === 'hscProject' && plan.resolved.hscProject) {
    return ` (${plan.resolved.hscProject})`;
  }
  return '';
}

function rawCommandPositionals(command: string): string[] {
  const raw = hideBin(process.argv);
  const index = raw.indexOf(command);
  if (index === -1) return [];
  const result: string[] = [];
  for (const token of raw.slice(index + 1)) {
    if (token === '--' || token.startsWith('-')) break;
    result.push(token);
  }
  return result;
}

function rawHasFlag(name: string): boolean {
  const dashName = `--${name}`;
  return hideBin(process.argv).some(token => token === dashName || token.startsWith(`${dashName}=`));
}

function runPlanFlagsFromCliArgs(args: Record<string, unknown>, format: RunPlanFormat): RunPlanFlags {
  return {
    platform: rawHasFlag('platform') ? args.platform as string | undefined : undefined,
    env: rawHasFlag('env') ? args.env as string | undefined : undefined,
    app: rawHasFlag('app') ? args.app as string | undefined : undefined,
    target: rawHasFlag('target') ? args.target as string | undefined : undefined,
    device: rawHasFlag('device') ? args.device as string | undefined : undefined,
    profile: rawHasFlag('profile') ? args.profile as string | undefined : undefined,
    appConfig: rawHasFlag('app-config') ? args['app-config'] as string | undefined : undefined,
    noBuild: rawHasFlag('no-build') ? Boolean(args['no-build']) : undefined,
    buildOnly: rawHasFlag('build-only') ? Boolean(args['build-only']) : undefined,
    noLogs: rawHasFlag('no-logs') ? Boolean(args['no-logs']) : undefined,
    logs: rawHasFlag('logs') ? Boolean(args.logs) : undefined,
    sourceRoot: rawHasFlag('source-root') ? args['source-root'] as string | undefined : undefined,
    outputRoot: rawHasFlag('output-root') ? args['output-root'] as string | undefined : undefined,
    appPackage: rawHasFlag('app-package') ? args['app-package'] as string | undefined : undefined,
    files: rawHasFlag('files') ? (args.files as string[] | undefined) : undefined,
    deployTimeoutMs: rawHasFlag('deploy-timeout-ms') ? args['deploy-timeout-ms'] as number | undefined : undefined,
    hsconfig: rawHasFlag('hsconfig') ? args.hsconfig as string | undefined : undefined,
    config: rawHasFlag('config') ? args.config as string | undefined : undefined,
    hscProject: rawHasFlag('hsc-project') ? args.hscProject as string | undefined : undefined,
    vitePort: rawHasFlag('vitePort') ? args.vitePort as number | undefined : undefined,
    webAppPort: rawHasFlag('webAppPort') ? args.webAppPort as number | undefined : undefined,
    deviceAppPort: rawHasFlag('deviceAppPort') ? args.deviceAppPort as number | undefined : undefined,
    extensionPort: rawHasFlag('extensionPort') ? args.extensionPort as number | undefined : undefined,
    managementPort: rawHasFlag('managementPort') ? args.managementPort as number | undefined : undefined,
    appName: rawHasFlag('appName') ? args.appName as string | undefined : undefined,
    replace: rawHasFlag('replace') ? Boolean(args.replace) : undefined,
    nonInteractive: rawHasFlag('non-interactive') ? Boolean(args['non-interactive']) : undefined,
    dryRun: Boolean(args['dry-run']),
    format,
    explain: rawHasFlag('explain') ? Boolean(args.explain) : undefined,
    allowProfileInProd: rawHasFlag('allow-profile-in-prod') ? Boolean(args['allow-profile-in-prod']) : undefined,
    shapeDelivery: rawHasFlag('shape-delivery') ? args['shape-delivery'] as RunPlanFlags['shapeDelivery'] : undefined,
    fontDelivery: rawHasFlag('font-delivery') ? args['font-delivery'] as RunPlanFlags['fontDelivery'] : undefined,
    bundleRevision: rawHasFlag('bundle-revision') ? args['bundle-revision'] as string | undefined : undefined,
    rebuildAppConfig: rawHasFlag('rebuild-app-config') ? Boolean(args['rebuild-app-config']) : undefined,
    buildCmd: rawHasFlag('build-cmd') ? args['build-cmd'] as string | undefined : undefined,
    viteConfig: rawHasFlag('vite-config') ? args['vite-config'] as string | undefined : undefined,
    appId: rawHasFlag('app-id') ? args['app-id'] as string | undefined : undefined,
    passthroughArgs: args['--'] as string[] | undefined,
  };
}

async function runRunPlanCommand(command: 'run' | 'build', args: Record<string, unknown>): Promise<void> {
  try {
    const planner = await import('./run/planner.js');
    const executor = await import('./run/executor.js');
    const positionalArgv = rawCommandPositionals(command);
    const format: RunPlanFormat = (args.json || args.format === 'json') ? 'json' : 'text';
    let flags = runPlanFlagsFromCliArgs(args, format);
    let chosenDestination: import('./run/run-config.js').RunDestination | undefined;
    const hasExplicitDestination = positionalArgv.length > 0 ||
      rawHasFlag('platform') || rawHasFlag('target') || rawHasFlag('device');

    if (command === 'run' && args.last) {
      if (hasExplicitDestination) {
        throw new Error('--last cannot be combined with an explicit platform, target, or device.');
      }
      const picker = await import('./run/destination-picker.js');
      chosenDestination = picker.requireLastRunDestination(process.cwd());
      flags = { ...flags, ...runDestinationFlags(chosenDestination) };
    } else if (
      command === 'run' &&
      !hasExplicitDestination &&
      !flags.nonInteractive &&
      !args['dry-run'] &&
      format === 'text' &&
      process.stdin.isTTY &&
      process.stdout.isTTY
    ) {
      const picker = await import('./run/destination-picker.js');
      chosenDestination = await picker.chooseRunDestination({ cwd: process.cwd(), env: process.env });
      flags = { ...flags, ...runDestinationFlags(chosenDestination) };
    }

    const planInput = {
      cwd: process.cwd(),
      argv: positionalArgv,
      flags,
      env: process.env,
    };
    const plan = command === 'build'
      ? planner.createBuildPlan(planInput)
      : planner.createRunPlan(planInput);

    if (args['dry-run']) {
      if (format === 'json') {
        console.info(JSON.stringify(plan, null, 2));
      } else {
        console.info(formatRunPlanText(plan, Boolean(args.explain), command));
      }
      process.exit(0);
    }

    if (command === 'run' && !flags.nonInteractive && process.stdin.isTTY) {
      const destination = chosenDestination ?? rememberedExplicitDestination(plan, hasExplicitDestination);
      if (destination) {
        try {
          const config = await import('./run/run-config.js');
          config.saveLastRunDestination({ cwd: process.cwd(), destination });
        } catch (err) {
          console.warn(`Unable to remember the run destination: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }

    const result = await executor.executeRunPlan(plan);
    if (format === 'json') {
      console.info(JSON.stringify(result, null, 2));
    } else if (result.status === 'reused') {
      console.info(`hst ${command}: reusing ${result.appName ?? 'app'} at ${result.url ?? '(unknown URL)'}`);
    } else if (result.url) {
      console.info(`hst ${command}: ${result.appName ?? 'app'} available at ${result.url}`);
    } else if (result.artifactPath) {
      console.info(`hst ${command}: package created at ${path.resolve(result.artifactPath)}`);
    }
  } catch (err) {
    console.error(`❌ ${command} failed`);
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

function runDestinationFlags(destination: import('./run/run-config.js').RunDestination): RunPlanFlags {
  return {
    platform: destination.platform,
    target: destination.target,
    device: destination.device,
  };
}

function rememberedExplicitDestination(
  plan: RunPlan,
  hasExplicitDestination: boolean,
): import('./run/run-config.js').RunDestination | undefined {
  if (!hasExplicitDestination) return undefined;
  const target = plan.resolved.target === 'emulator' ? 'web' : plan.resolved.target;
  if (target !== 'web' && !plan.resolved.deviceSelector) return undefined;
  return {
    platform: plan.resolved.platform,
    target,
    ...(plan.resolved.deviceSelector ? { device: plan.resolved.deviceSelector } : {}),
  };
}
const RUN_PLATFORM_CHOICES = ['browser', 'web', 'roku'] as const;

function stringArg(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function parseVideoCaptureRect(value: unknown): VideoCaptureRect | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new Error('Capture rect must use x,y,width,height.');
  const parts = value.split(',').map(part => Number(part.trim()));
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part))) {
    throw new Error('Capture rect must use integer x,y,width,height values.');
  }
  const [x, y, width, height] = parts;
  if (width <= 0 || height <= 0) throw new Error('Capture rect width and height must be positive.');
  return { x, y, width, height };
}

async function runVideoCaptureCommand(args: Record<string, unknown>): Promise<void> {
  try {
    const platform = (args.platform ?? args.platformArg) as VideoCapturePlatform | undefined;
    if (!platform) throw new Error('Capture platform is required. Use roku or web.');
    const mod = await import('./capture/video-capture.js');
    const session = await mod.startVideoCapture({
      platform,
      source: args.source as VideoCaptureSource | undefined,
      cwd: process.cwd(),
      outputPath: stringArg(args.output),
      timeoutSeconds: args['timeout-seconds'] as number | undefined,
      videoDevice: stringArg(args['video-device']),
      audioDevice: stringArg(args['audio-device']),
      frameRate: args['frame-rate'] as number | undefined,
      videoBitrate: stringArg(args['video-bitrate']),
      display: args.display as number | undefined,
      windowId: args['window-id'] as number | undefined,
      application: stringArg(args.application),
      windowTitle: stringArg(args['window-title']),
      rect: parseVideoCaptureRect(args.rect),
      showCursor: Boolean(args['show-cursor']),
      showClicks: Boolean(args['show-clicks']),
    });

    const json = args.format === 'json';
    if (!json) {
      const status = session.status();
      console.info(`Recording ${status.platform} via ${status.source}`);
      console.info(`Video: ${status.outputPath}`);
      console.info(`Timeout: ${status.timeoutSeconds}s (press Ctrl+C to stop sooner)`);
    }

    let stopping = false;
    const stopOnSignal = (): void => {
      if (stopping) return;
      stopping = true;
      void session.stop('signal');
    };
    process.once('SIGINT', stopOnSignal);
    process.once('SIGTERM', stopOnSignal);
    const result = await session.completed;
    process.off('SIGINT', stopOnSignal);
    process.off('SIGTERM', stopOnSignal);

    if (json) {
      console.info(JSON.stringify(result, null, 2));
    } else if (result.state === 'completed') {
      console.info(`Recording finalized: ${result.outputPath}`);
      console.info(`Manifest: ${result.manifestPath}`);
    } else {
      console.error(`Capture failed: ${result.error ?? 'unknown error'}`);
    }
    process.exitCode = result.state === 'completed' ? 0 : 1;
  } catch (error) {
    console.error(`Capture failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

// Read build date, version, and git hash embedded at build time
let buildDate = 'unknown';
let buildVersion = 'unknown';
let buildGitHash = 'unknown';
try {
  const packageJsonPath = path.resolve(__dirname, '../package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
  buildVersion = packageJson.version || 'unknown';
  // Try to read build-info.json which is created by scripts/generateBuildInfo.js during build
  const buildInfoPath = path.resolve(__dirname, './build-info.json');
  if (fs.existsSync(buildInfoPath)) {
    const buildInfo = JSON.parse(fs.readFileSync(buildInfoPath, 'utf-8'));
    buildDate = buildInfo.buildDate || buildDate;
    buildGitHash = buildInfo.gitHash || buildGitHash;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars, unused-imports/no-unused-vars
} catch (err: unknown) {
  console.warn('Failed to read version from package.json.');
}

/*******************************************************************
 * CLI Handling
 *******************************************************************/

async function runEnvironmentCommand(action: 'check' | 'fix', verbose: boolean): Promise<void> {
  if (verbose) {
    process.env.HOSANNA_VERBOSE = '1';
    process.env.HOSANNA_UPDATER_VERBOSE = '1';
  }

  const info = collectEnvInfo(process.cwd());
  console.info(formatEnvReportWithChecks(info));

  const ok = allEnvChecksPass(info);
  if (action === 'check') {
    if (!process.env.VITEST) process.exit(ok ? 0 : 1);
    return;
  }

  if (ok) {
    console.info('\n✅ All environment checks passed - no fixes needed.');
    if (!process.env.VITEST) process.exit(0);
    return;
  }

  const { fixAllEnvironmentIssues } = await import('./lib/env-info.js');
  console.info('');
  const fixResult = await fixAllEnvironmentIssues(process.cwd());
  console.info(`\n${fixResult.message}`);

  if (fixResult.remainingIssues.length > 0) {
    console.info('\n❌ Remaining issues:');
    for (const issue of fixResult.remainingIssues) {
      console.info(`   • ${issue}`);
    }
  }

  if (fixResult.success && fixResult.remainingIssues.length === 0) {
    if (!process.env.VITEST) process.exit(0);
    return;
  }

  const updatedInfo = collectEnvInfo(process.cwd());
  const updatedOk = allEnvChecksPass(updatedInfo);
  if (!process.env.VITEST) process.exit(updatedOk ? 0 : 1);
}

// Let yargs handle all commands including env
yargs(hideBin(process.argv))
  .version(`${buildVersion}\n  git: ${buildGitHash}\n  built: ${buildDate}`)
  .usage(
    `Hosanna Tools CLI\nVersion: ${buildVersion}\nBuild Date: ${buildDate}\n\nCommand Groups:\n  compiler:*    Compiler lifecycle (install, status, list)\n  config        Version information and optional legacy configuration\n  doctor        Friendly environment/package check (use --fix to repair)\n  env           Environment checks and repair (check, fix, prepare-gitignore)\n  dev:*         Local development execution\n  debugger:*    Command debugger control\n  mcp:*         Hosanna MCP server control\n  build         Roku and Roku browser emulator builds\n  run           Roku and Roku browser emulator launches\n  capture       Standalone scenario video capture\n  target:*      Run target discovery and inventory\n  roku:*        Roku deployment, commands & packaging (run, command, package, map-stack)\n  device:*      Device discovery and run workflows\n  generate:*    Code and asset generation\n  sdk:*         Hosanna SDK/framework installation\n  build-config:* Build/runtime configuration resolution\n  ci:*          Continuous integration helpers\n  license:*     Legacy compiler licensing (not needed for npm releases)\n  secrets:*     Portable .secrets files\n  rasp:*        RASP cert scripts`
  )
  .option('verbose', {
    type: 'boolean',
    default: false,
    describe: 'Enable verbose logging for all operations',
    global: true
  })
  .command(
    'preview [input]',
    'Preview a trusted Roku or BrighterScript project, generated Hosanna channel, ZIP, BRS file or JavaScript module',
    yargs => yargs
      .positional('input', { type: 'string', default: '.', describe: 'Project folder, bsconfig.json, rokudeploy.json, hsconfig-roku.json, staged channel, manifest or file' })
      .option('debug', { type: 'boolean', default: false, describe: 'Expose original BrightScript scopes and skip generated code when stepping in Edge' })
      .option('timing', {
        choices: ['fast', 'native'] as const,
        default: 'fast' as const,
        describe: 'Use native to honor the channel manifest splash minimum. Standalone scripts always start immediately.'
      })
      .option('resources', { type: 'string', describe: 'Offline response ZIP with http/host/path or https/host/path entries' })
      .option('fixtures', { type: 'string', describe: 'Local service fixtures JSON file (explicit fixtures, redacted recordings, opt-in loopback dev endpoints)' })
      .option('recordings', { type: 'array', string: true, describe: 'Redacted HTTP recording JSON file(s) to replay offline' })
      .option('dev-endpoint', { type: 'array', string: true, describe: 'Opt-in loopback development endpoint URL prefix (127.0.0.1, localhost, or ::1 only; credentials stripped)' })
      .option('preset', { type: 'string', describe: 'Built-in device preset (ultra, streaming-stick, express-hd, sd-tv) or JSON preset file (path or path#name)' })
      .option('session', { type: 'string', describe: 'Explicit preview session ID for isolation or reuse' })
      .option('reuse-session', { type: 'boolean', default: false, describe: 'Explicitly reuse persisted session state for --session in --state-dir' })
      .option('state-dir', { type: 'string', describe: 'Isolated directory for explicit --reuse-session state persistence' })
      .option('reset-session', { type: 'boolean', default: false, describe: 'Reset persisted session state for --session before starting' })
      .option('port', { type: 'number', default: 0, describe: 'Loopback port (0 selects a free port)' }),
    async args => {
      const { servePreview } = await import('./preview/server.js');
      const { PreviewCompileError } = await import('./preview/diagnostics.js');
      const { PreviewInputError } = await import('./preview/input.js');
      const sessionOptions = {
        fixtures: args.fixtures,
        recordings: args.recordings as string[] | undefined,
        devEndpoints: args['dev-endpoint'] as string[] | undefined,
        preset: args.preset,
        sessionId: args.session,
        reuseSession: args['reuse-session'],
        stateDir: args['state-dir'],
        resetSession: args['reset-session'],
      };
      try {
        await servePreview(args.input, args.port, args.resources, args.debug, args.timing, sessionOptions);
      } catch (error) {
        if (args.verbose || !(error instanceof PreviewCompileError || error instanceof PreviewInputError)) throw error;
        console.error(error.message);
        process.exitCode = 1;
      }
    }
  )
  .command(
    'capture [platformArg]',
    'Record Roku through a capture card or its web simulator through a host screen/window',
    yargs => yargs
      .positional('platformArg', {
        type: 'string',
        choices: ['roku', 'web'] as const,
        describe: 'Platform being recorded',
      })
      .option('platform', {
        type: 'string',
        choices: ['roku', 'web'] as const,
        describe: 'Platform being recorded (alternative to the positional argument)',
      })
      .option('source', {
        type: 'string',
        choices: ['avfoundation', 'macos-screen', 'macos-window'] as const,
        describe: 'Capture source; defaults from platform and window/screen options',
      })
      .option('output', { alias: 'o', type: 'string', describe: 'Output video path (default: recordings/<platform>-<timestamp>.<ext>)' })
      .option('timeout-seconds', {
        alias: 'timeout',
        type: 'number',
        default: 180,
        describe: 'Automatically stop and finalize after this many seconds',
      })
      .option('video-device', { type: 'string', describe: 'AVFoundation video device name or index' })
      .option('audio-device', { type: 'string', describe: 'Optional AVFoundation audio device name or index' })
      .option('frame-rate', { type: 'number', default: 30, describe: 'AVFoundation capture frame rate' })
      .option('video-bitrate', { type: 'string', default: '12M', describe: 'AVFoundation ffmpeg video bitrate' })
      .option('display', { type: 'number', describe: 'macOS display number (default: 1)' })
      .option('window-id', { type: 'number', describe: 'macOS CoreGraphics window ID' })
      .option('application', { type: 'string', describe: 'Resolve a macOS window by application name, e.g. QuickTime Player' })
      .option('window-title', { type: 'string', describe: 'Optional title substring for macOS window selection' })
      .option('rect', { type: 'string', describe: 'Optional macOS capture rectangle as x,y,width,height' })
      .option('show-cursor', { type: 'boolean', default: false, describe: 'Include the pointer in macOS capture' })
      .option('show-clicks', { type: 'boolean', default: false, describe: 'Show clicks in macOS capture' })
      .option('format', { type: 'string', choices: ['text', 'json'] as const, default: 'text', describe: 'Completion output format' })
      .example('$0 capture roku --video-device "USB Video" --audio-device "USB Digital Audio" --timeout 300', 'Record a Roku capture card for five minutes')
      .example('$0 capture roku --source macos-window --application "QuickTime Player"', 'Record a QuickTime capture window'),
    async args => runVideoCaptureCommand(args as Record<string, unknown>),
  )
  .command(
    'game:prep-level <input>',
    'Normalize a Tiled JSON map into the Hs2d canonical runtime subset',
    yargs => yargs
      .positional('input', { type: 'string', demandOption: true, describe: 'Path to a Tiled .json/.tmj map export' })
      .option('out', { alias: 'o', type: 'string', describe: 'Output path (defaults to overwriting the input file)' })
      .option('pretty', { type: 'boolean', default: false, describe: 'Pretty-print the output JSON (device payloads default to compact)' })
      .example('$0 game:prep-level levels/level-1.json -o asset-bundles/my-game/levels/level-1.json', 'Decode/normalize a Tiled export into an asset bundle')
      .epilog([
        'Converts what Tiled produces into what the Hs2d device parser reads:',
        '  - decodes base64 (+zlib/gzip) tile data into plain arrays',
        '  - inlines external JSON tilesets and drops unused ones',
        '  - strips editor-only fields',
        'Fails with guidance on infinite maps, flip flags, TSX tilesets,',
        'zstd compression, and maps that use more than one tileset.',
      ].join('\n')),
    async args => {
      try {
        const fsMod = await import('fs');
        const mod = await import('./support-tools/tiled-prep.js');
        const inputPath = args.input as string;
        const outPath = (args.out as string | undefined) ?? inputPath;
        const result = mod.prepTiledMapFile(inputPath);
        const json = args.pretty ? JSON.stringify(result.map, null, 2) : JSON.stringify(result.map);
        fsMod.writeFileSync(outPath, json);
        for (const warning of result.warnings) {
          console.info(`  - ${warning}`);
        }
        console.info(`✅ Prepped Tiled map ${inputPath} -> ${outPath} (${json.length} bytes)`);
        process.exit(0);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`❌ prep-level failed: ${message}`);
        process.exit(1);
      }
    }
  )
  .command(
    'build-config:resolve',
    'Resolve Hosanna build config overlays into the canonical runtime build-config.json',
    yargs => yargs
      .option('env', { type: 'string', describe: 'Environment, e.g. dev, qa, or prod (or HS_ENV / HOSANNA_BUILD_ENV)' })
      .option('platform', { type: 'string', describe: 'Platform: roku or web (or HS_PLATFORM / HOSANNA_BUILD_PLATFORM)' })
      .option('profile', { type: 'string', describe: 'Optional explicit local developer profile (or HS_BUILD_PROFILE)' })
      .option('format', { type: 'string', choices: ['json'] as const, describe: 'Print resolved config to stdout as JSON' })
      .option('out', { type: 'string', describe: 'Write resolved config to this file' })
      .option('manifest-out', { type: 'string', describe: 'Write a sanitized source manifest to this file' })
      .option('explain', { type: 'boolean', default: false, describe: 'Print source summary without secret values' })
      .option('allow-profile-in-prod', { type: 'boolean', default: false, describe: 'Allow applying --profile with --env prod (or HS_ALLOW_PROFILE_IN_PROD=true)' })
      .example('$0 build-config:resolve --env dev --platform web --format json', 'Resolve dev web config to stdout')
      .example('HS_ENV=dev HS_PLATFORM=roku $0 build-config:resolve --out assets/meta/build-config.json', 'Resolve config from env-prefixed shell arguments')
      .example('$0 build-config:resolve --env prod --platform roku --out assets/meta/build-config.json', 'Resolve prod Roku config to a runtime file')
      .epilog([
        'Environment fallbacks:',
        '  --env: HS_ENV or HOSANNA_BUILD_ENV',
        '  --platform: HS_PLATFORM or HOSANNA_BUILD_PLATFORM',
        '  --profile: HS_BUILD_PROFILE',
        '  --allow-profile-in-prod: HS_ALLOW_PROFILE_IN_PROD=true',
      ].join('\n')),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      try {
        const mod = await import('./support-tools/build-config-resolver.js');
        const options = mod.resolveBuildConfigCommandArgs({
          env: args.env as string | undefined,
          platform: args.platform as string | undefined,
          profile: args.profile as string | undefined,
          allowProfileInProd: Boolean(args['allow-profile-in-prod']),
        });
        const result = args.out
          ? mod.writeResolvedBuildConfig({
            ...options,
            out: args.out as string,
            manifestOut: args['manifest-out'] as string | undefined,
          })
          : mod.resolveBuildConfig(options);

        if (args.format === 'json') {
          console.log(JSON.stringify(result.config, null, 2));
        }
        if (args.explain || (!args.format && !args.out)) {
          console.info(mod.explainBuildConfig(result));
        }
        if (args.out && !args.format && !args.explain) {
          console.info(`✅ Resolved build config to ${args.out}`);
          console.info(mod.explainBuildConfig(result));
        }
        process.exit(0);
      } catch (err) {
        console.error('❌ Failed to resolve build config:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'build-config:restore-secrets',
    'Restore ignored build config secret overlays from BUILD_CONFIG_SECRETS_*_BASE64 environment variables',
    yargs => yargs
      .option('out-dir', { type: 'string', describe: 'Output directory for secret overlays (default: secrets)' })
      .option('env', { type: 'string', describe: 'Restore only one environment overlay, e.g. dev or prod' })
      .option('profile', { type: 'string', describe: 'Restore only one profile overlay, e.g. studio' })
      .option('quiet', { type: 'boolean', default: false, describe: 'Reduce output' })
      .example('$0 build-config:restore-secrets', 'Restore all build config secret overlays from the environment')
      .example('$0 build-config:restore-secrets --env prod', 'Restore only BUILD_CONFIG_SECRETS_PROD_BASE64')
      .epilog([
        'Environment variables:',
        '  BUILD_CONFIG_SECRETS_<ENV>_BASE64 -> secrets/<env>.json',
        '  BUILD_CONFIG_PROFILE_SECRETS_<PROFILE>_BASE64 -> secrets/profiles/<profile>.json',
        'Values must be base64-encoded JSON objects. Secret values are never printed.',
      ].join('\n')),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      try {
        const mod = await import('./support-tools/build-config-secrets.js');
        mod.restoreBuildConfigSecrets({
          outDir: args['out-dir'] as string | undefined,
          env: args.env as string | undefined,
          profile: args.profile as string | undefined,
          quiet: Boolean(args.quiet),
        });
        process.exit(0);
      } catch (err) {
        console.error('❌ Failed to restore build config secret overlays:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'version',
    'Print the version number',
    yargs => yargs,
    () => {
      console.log(buildVersion);
      console.log(`  git: ${buildGitHash}`);
      console.log(`  built: ${buildDate}`);
      process.exit(0);
    }
  )
  .command(
    'app-config:resolve',
    'Resolve a Hosanna app config file, including root-level $extendFile inheritance',
    yargs => yargs
      .option('input', { type: 'string', describe: 'Input path, app.config.<name>.json filename, or short selector such as tv' })
      .option('cwd', { type: 'string', describe: 'Project root (default: current working directory)' })
      .option('expression', { type: 'string', describe: 'Expression selector used when --input is omitted, such as tv' })
      .option('platform', { type: 'string', describe: 'Platform selector used when --input is omitted, roku or web' })
      .option('out', { type: 'string', describe: 'Write resolved JSON to this file instead of stdout' }),
    args => {
      try {
        runAppConfigResolveCommand({
          cwd: args.cwd as string | undefined,
          input: args.input as string | undefined,
          expression: args.expression as string | undefined,
          platform: args.platform as string | undefined,
          out: args.out as string | undefined,
        });
        process.exit(0);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`Failed to resolve app config: ${message}`);
        process.exit(1);
      }
    }
  )
  .command(
    'app-config:compile',
    'Resolve AppConfig and materialize precompiled theme shapes, bundled fonts, and static asset bundles',
    yargs => yargs
      .option('input', { type: 'string', describe: 'Input path, app.config.<name>.json filename, or short selector' })
      .option('cwd', { type: 'string', describe: 'Project root (default: current working directory)' })
      .option('expression', { type: 'string', describe: 'Expression selector such as tv' })
      .option('platform', { type: 'string', default: 'roku', describe: 'Compilation platform' })
      .option('out', { type: 'string', describe: 'Final resolved AppConfig output path' })
      .option('generated-dir', { type: 'string', describe: 'Generated target root (contains package/)' })
      .option('shape-delivery', { type: 'string', choices: ['runtime', 'embedded', 'bundled'] as const, default: 'runtime', describe: 'Default delivery for shapes without an entry-level override' })
      .option('font-delivery', { type: 'string', choices: ['embedded', 'bundled'] as const, default: 'embedded', describe: 'Default delivery for font objects without an entry-level override' })
      .option('bundle-id', { type: 'string', describe: 'Asset bundle id used in cachefs URIs' })
      .option('bundle-revision', { type: 'string', describe: 'Manual bundle version revision used to invalidate device caches' })
      .option('bundle-config-key', { type: 'string', default: 'compiledTheme', describe: 'Key written beneath AppConfig assetBundles' })
      .option('bundle-output-dir', { type: 'string', default: 'public/asset-bundles', describe: 'Publishable asset-bundle output root' })
      .option('bundle-output-format', { type: 'string', choices: ['files', 'compLib'] as const, default: 'files', describe: 'Asset bundle delivery artifact format' })
      .option('asset-url-root', { type: 'string', default: '/asset-bundles', describe: 'HTTP URL root written into bundle asset descriptors' })
      .option('static-bundle-manifest', { type: 'string', describe: 'Static asset-bundle input manifest compiled alongside AppConfig assets' })
      .option('watch', { type: 'boolean', default: false, describe: 'Watch AppConfig inheritance and local bundled files' })
      .option('rebuild', { type: 'boolean', default: false, describe: 'Re-render compiler assets instead of reusing the incremental cache' })
      .option('force', { type: 'boolean', default: false, describe: 'Rewrite unchanged compiler-owned files' }),
    async args => {
      try {
        await runAppConfigCompileCommand({
          cwd: args.cwd as string | undefined,
          input: args.input as string | undefined,
          expression: args.expression as string | undefined,
          platform: args.platform as string | undefined,
          out: args.out as string | undefined,
          generatedDir: args.generatedDir as string | undefined,
          shapeDelivery: args.shapeDelivery as 'runtime' | 'embedded' | 'bundled',
          fontDelivery: args.fontDelivery as 'embedded' | 'bundled',
          bundleId: args.bundleId as string | undefined,
          bundleRevision: args.bundleRevision as string | undefined,
          bundleConfigKey: args.bundleConfigKey as string | undefined,
          bundleOutputDir: args.bundleOutputDir as string | undefined,
          bundleOutputFormat: args.bundleOutputFormat as 'files' | 'compLib' | undefined,
          assetUrlRoot: args.assetUrlRoot as string | undefined,
          staticBundleManifest: args.staticBundleManifest as string | undefined,
          watch: Boolean(args.watch),
          rebuild: Boolean(args.rebuild),
          force: Boolean(args.force),
        });
        if (!args.watch) process.exit(0);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`Failed to compile app config: ${message}`);
        process.exit(1);
      }
    }
  )
  .command(
    'app-config:clean',
    'Remove compiler-owned AppConfig package, asset bundle, and incremental caches for one target',
    yargs => yargs
      .option('input', { type: 'string', describe: 'Input path, app.config.<name>.json filename, or short selector used to infer the target' })
      .option('cwd', { type: 'string', describe: 'Project root (default: current working directory)' })
      .option('expression', { type: 'string', describe: 'Expression selector such as tv' })
      .option('platform', { type: 'string', default: 'roku', describe: 'Compilation platform' })
      .option('generated-dir', { type: 'string', describe: 'Generated target root (contains package/)' })
      .option('bundle-id', { type: 'string', describe: 'Asset bundle id to remove' })
      .option('bundle-output-dir', { type: 'string', default: 'public/asset-bundles', describe: 'Asset-bundle output root' })
      .option('static-bundle-manifest', { type: 'string', describe: 'Static asset-bundle input manifest whose compiler-owned outputs should be removed' }),
    args => {
      try {
        runAppConfigCleanCommand({
          cwd: args.cwd as string | undefined,
          input: args.input as string | undefined,
          expression: args.expression as string | undefined,
          platform: args.platform as string | undefined,
          generatedDir: args.generatedDir as string | undefined,
          bundleId: args.bundleId as string | undefined,
          bundleOutputDir: args.bundleOutputDir as string | undefined,
          staticBundleManifest: args.staticBundleManifest as string | undefined,
        });
        process.exit(0);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`Failed to clean app config: ${message}`);
        process.exit(1);
      }
    }
  )
  .command(
    'roku:package',
    'Package and sign a Roku channel using roku-deploy. Flags fall back to env vars.',
    yargs => yargs
      .option('ip', { type: 'string', describe: 'Roku device IP (env: ROKU_IP)' })
      .option('installer-password', { type: 'string', describe: 'Dev Application Installer password (env: ROKU_DEVPASSWORD)' })
      .option('dev-id', { type: 'string', describe: 'Signing Developer ID (env: ROKU_DEV_ID)' })
      .option('signing-password', { type: 'string', describe: 'Signing password (env: ROKU_DEV_PASSWORD)' })
      .option('key-pkg', { type: 'string', describe: 'Path or filename of the signed key package (.pkg) (env: ROKU_PKG_NAME)' })
      .option('key-pkg-base64', { type: 'string', describe: 'Base64-encoded signed key package (.pkg) (env: ROKU_PKG_KEY_BASE64)' })
      .option('env', { type: 'string', default: 'prod', describe: 'Safe environment name used only in output naming; does not modify project config' })
      .option('rootDir', { type: 'string', describe: 'Roku project root (default: ./platforms/roku/src)' })
      .option('outDir', { type: 'string', describe: 'Output directory (default: ./build)' })
      .option('prebuild', { type: 'string', describe: 'Shell command to run before packaging (e.g. "npm run transpile:prod")' })
      .option('max-pkg-size-mb', { alias: 'maxPkgSizeMb', type: 'number', default: 4, describe: 'Maximum signed Roku .pkg size in MiB (default: Roku 4 MiB certification limit)' })
      .option('ignore-pkg-too-big', { alias: 'ignorePkgTooBig', type: 'boolean', default: false, describe: 'Warn instead of failing when the signed .pkg exceeds the size limit' })
      .option('quiet', { type: 'boolean', default: false, describe: 'Reduce output; print only errors and success' })
      .example('$0 roku:package --ip 192.0.2.10 --installer-password secret --dev-id ABC --signing-password sss --key-pkg mykey.pkg', 'Package and sign with explicit args')
      .example('$0 roku:package --key-pkg-base64 <base64-string>', 'Package using base64-encoded key package')
      .example('$0 roku:package --env staging', 'Use a custom environment name with env vars including ROKU_PKG_KEY_BASE64'),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      try {
        const mod = await import('./support-tools/publish-roku.js');
        const res = await mod.publishRoku({
          ip: args.ip as string | undefined,
          installerPassword: args['installer-password'] as string | undefined,
          devId: args['dev-id'] as string | undefined,
          signingPassword: args['signing-password'] as string | undefined,
          keyPkg: args['key-pkg'] as string | undefined,
          keyPkgBase64: args['key-pkg-base64'] as string | undefined,
          env: args.env as string | undefined,
          rootDir: args.rootDir as string | undefined,
          outDir: args.outDir as string | undefined,
          prebuild: args.prebuild as string | undefined,
          maxPkgSizeMb: args['max-pkg-size-mb'] as number | undefined,
          ignorePkgTooBig: Boolean(args['ignore-pkg-too-big']),
          quiet: Boolean(args.quiet),
          dotenv: true,
        });
        if (!args.quiet) console.info(`✅ Success: ${res.outPath}`);
        process.exit(0);
      } catch (err) {
        console.error('❌ Failed to publish Roku package:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'roku:command <command>',
    'Send a Hosanna command to an installed Roku channel through ECP',
    yargs => yargs
      .positional('command', { type: 'string', demandOption: true, describe: 'Hosanna command name, e.g. clearRegistry' })
      .option('device', { alias: 'ip', type: 'string', describe: 'Roku IP or configured device name (env: ROKU_IP)' })
      .option('app-id', { type: 'string', default: 'dev', describe: 'Installed Roku channel ID (default: dev)' })
      .option('timeout-ms', { type: 'number', default: 10000, describe: 'ECP request timeout in milliseconds' })
      .option('yes', { alias: 'y', type: 'boolean', default: false, describe: 'Confirm destructive commands without prompting' })
      .option('dry-run', { type: 'boolean', default: false, describe: 'Resolve the device and print the ECP request without sending it' })
      .option('non-interactive', { type: 'boolean', default: false, describe: 'Fail instead of prompting for destructive command confirmation' })
      .example('$0 roku:command clearRegistry --device 192.0.2.50', 'Clear the sideloaded dev channel registry after confirmation')
      .example('$0 roku:command clearRegistry --device "living room" --yes', 'Clear the configured Roku registry non-interactively')
      .example('$0 roku:command clearRegistry --app-id 8518 --dry-run', 'Preview a command for an installed production channel'),
    async args => {
      try {
        const mod = await import('./support-tools/roku-command.js');
        const result = await mod.runRokuCommand({
          command: args.command as string,
          cwd: process.cwd(),
          device: args.device as string | undefined,
          appId: args['app-id'] as string,
          timeoutMs: args['timeout-ms'] as number,
          yes: Boolean(args.yes),
          dryRun: Boolean(args['dry-run']),
          nonInteractive: Boolean(args['non-interactive']),
          env: process.env,
        });
        if (result.dryRun) {
          console.info(`Dry run: POST ${result.url}`);
        } else {
          console.info(`✅ Sent Hosanna command "${result.command}" to Roku ${result.deviceIp} (app ${result.appId}).`);
        }
        process.exit(0);
      } catch (err) {
        console.error('❌ roku:command failed');
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    }
  )
  .command(
    'roku:map-stack',
    'Resolve Roku BrightScript stack traces or compile errors to original TypeScript locations using .brs.map files',
    yargs => yargs
      .option('source-map-root', {
        type: 'string',
        default: 'platforms/roku/src',
        describe: 'Path to packaged Roku source root containing .brs.map files, e.g. platforms/roku/src'
      })
      .option('file', {
        type: 'string',
        describe: 'Read stack trace text from a file instead of stdin'
      })
      .option('text', {
        type: 'string',
        describe: 'Resolve this stack trace text directly instead of stdin'
      })
      .example('pbpaste | $0 roku:map-stack --source-map-root platforms/roku/src', 'Resolve a pasted Roku crash or compiler log')
      .example('$0 roku:map-stack --file crash.txt --source-map-root platforms/roku/src', 'Resolve stack trace text from a file')
      .example('$0 roku:map-stack --text "file/line: pkg:/components/source_0.brs(7475)"', 'Resolve a single Roku backtrace line'),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
      }
      try {
        const mod = await import('./support-tools/roku-map-stack.js');
        await mod.runRokuMapStackCommand({
          sourceMapRoot: args['source-map-root'] as string | undefined,
          file: args.file as string | undefined,
          text: args.text as string | undefined,
        });
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`❌ Failed to map Roku stack trace: ${msg}`);
        process.exit(1);
      }
    }
  )
  .command(
    'ci:project-actions',
    'Select config-driven project actions for files changed between two Git revisions',
    yargs => yargs
      .option('base', { type: 'string', demandOption: true, describe: 'Base Git revision' })
      .option('head', { type: 'string', default: 'HEAD', describe: 'Candidate Git revision' })
      .option('section', { type: 'string', default: 'prScopeRules', describe: 'hst.json rule-array property to evaluate' })
      .option('run', { type: 'boolean', default: false, describe: 'Run selected npm actions sequentially' })
      .option('format', { type: 'string', choices: ['text', 'json'] as const, default: 'text', describe: 'Output format' })
      .example('$0 ci:project-actions --base origin/main --head HEAD', 'Show PR-scoped actions from hst.json')
      .example('$0 ci:project-actions --base origin/main --run', 'Run matched npm actions'),
    async args => {
      try {
        const mod = await import('./support-tools/project-actions.js');
        const cwd = process.cwd();
        const selection = mod.selectProjectActions(
          mod.loadProjectActionConfig(cwd),
          args.section as string,
          mod.changedProjectFiles(args.base as string, args.head as string, cwd),
        );
        mod.writeProjectActionGitHubOutputs(process.env.GITHUB_OUTPUT, selection);
        if (args.format === 'json') {
          console.info(JSON.stringify(selection, null, 2));
        } else {
          console.info(`Changed files (${selection.changedFiles.length}):`);
          for (const file of selection.changedFiles) console.info(`  ${file}`);
          console.info(`Matched ${args.section} rules: ${selection.matchedRules.map(rule => rule.name).join(', ') || '(none)'}`);
          console.info(`Selected actions: ${selection.actions.map(action => `npm run ${action.command}`).join(', ') || '(none)'}`);
        }
        if (args.run) mod.runSelectedNpmActions(selection, cwd);
        process.exit(0);
      } catch (err) {
        console.error('❌ ci:project-actions failed:', err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    },
  )
  .command(
    'ci:extract-pkg-key <input-pkg>',
    'Extract signing key from an existing signed Roku package as base64 for CI use',
    yargs => yargs
      .positional('input-pkg', { type: 'string', describe: 'Path to existing signed Roku package (.pkg) file to extract key from' })
      .option('output-dir', { type: 'string', describe: 'Output directory for the CI package (default: current directory)' })
      .option('ip', { type: 'string', describe: 'Roku device IP (env: ROKU_IP)' })
      .option('installer-password', { type: 'string', describe: 'Dev Application Installer password (env: ROKU_DEVPASSWORD)' })
      .option('dev-id', { type: 'string', describe: 'Signing Developer ID (env: ROKU_DEV_ID)' })
      .option('signing-password', { type: 'string', describe: 'Signing password (env: ROKU_DEV_PASSWORD)' })
      .option('quiet', { type: 'boolean', default: false, describe: 'Reduce output; print only errors and success' })
      .option('base64-only', { type: 'boolean', default: false, describe: 'Only output base64 string, do not keep .pkg file on disk' })
      .example('$0 ci:extract-pkg-key myapp.pkg --ip 192.0.2.10 --installer-password secret --dev-id ABC --signing-password sss', 'Extract package key using explicit args')
      .example('$0 ci:extract-pkg-key myapp.pkg --output-dir ./ci-builds', 'Extract package key to specific output directory'),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      if (!args.quiet) {
        console.info(`hosanna-tools: Version: ${buildVersion} (build date: ${buildDate})`);
      }
      try {
        const mod = await import('./support-tools/create-ci-pkg.js');
        const res = await mod.createCiPkg({
          inputPkg: args['input-pkg'] as string,
          outputDir: args['output-dir'] as string | undefined,
          ip: args.ip as string | undefined,
          installerPassword: args['installer-password'] as string | undefined,
          devId: args['dev-id'] as string | undefined,
          signingPassword: args['signing-password'] as string | undefined,
          quiet: Boolean(args.quiet),
          dotenv: true,
          base64Only: Boolean(args['base64-only']),
        });
        if (!args.quiet) {
          if (res.pkgPath) {
            console.info(`✅ CI package created: ${res.pkgPath}`);
          }
          console.info(`✅ Base64 length: ${res.base64.length} characters`);
          console.log(res.base64);
        } else {
          // Always output base64 for CI usage, even in quiet mode
          console.log(res.base64);
        }
        process.exit(0);
      } catch (err) {
        console.error('❌ Failed to create CI package:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'secrets:list',
    'Print secret key names from .secrets (values hidden). Use --template for .secrets.example',
    yargs => yargs
      .option('file', { type: 'string', describe: 'Path to .secrets (default: .secrets in cwd or git root)' })
      .option('template', {
        type: 'string',
        describe: 'List keys from template file (path, or omit value for default .secrets.example search)',
      })
      .option('format', { type: 'string', choices: ['text', 'json'] as const, default: 'text', describe: 'Output format' }),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      try {
        const mod = await import('./support-tools/secrets.js');
        const templateOpt = args.template as string | undefined;
        const template = mod.argvIncludesSecretsTemplateFlag(process.argv)
          ? (templateOpt ?? '')
          : undefined;
        mod.secretsList({
          cwd: process.cwd(),
          file: args.file as string | undefined,
          template,
          format: args.format as 'text' | 'json',
        });
        process.exit(0);
      } catch (err) {
        console.error('❌ secrets:list failed:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'secrets:check',
    'Compare .secrets against .secrets.example (missing, empty, extra keys)',
    yargs => yargs
      .option('file', { type: 'string', describe: 'Path to .secrets (default: search cwd then git root)' })
      .option('template', { type: 'string', describe: 'Path to secrets template (default: .secrets.example)' })
      .option('strict', { type: 'boolean', default: false, describe: 'Fail when .secrets has keys not in the template' })
      .option('format', { type: 'string', choices: ['text', 'json'] as const, default: 'text', describe: 'Output format' }),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      try {
        const mod = await import('./support-tools/secrets.js');
        const res = mod.secretsCheck({
          cwd: process.cwd(),
          file: args.file as string | undefined,
          template: args.template as string | undefined,
          strict: Boolean(args.strict),
          format: args.format as 'text' | 'json',
        });
        process.exit(res.ok ? 0 : 1);
      } catch (err) {
        console.error('❌ secrets:check failed:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'secrets:exec',
    'Load .secrets into the environment and run a command (use -- before the command)',
    yargs => yargs
      .option('file', { type: 'string', describe: 'Path to .secrets (default: search cwd then git root)' })
      .example('$0 secrets:exec -- npm run build', 'Run npm with secrets from .secrets'),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      const raw = process.argv;
      const sep = raw.indexOf('--');
      if (sep === -1 || sep >= raw.length - 1) {
        console.error('Usage: hst secrets:exec [--file <path>] -- <command> [args...]');
        process.exit(1);
      }
      const execArgv = raw.slice(sep + 1);
      try {
        const mod = await import('./support-tools/secrets.js');
        const code = mod.secretsExec({
          cwd: process.cwd(),
          file: args.file as string | undefined,
          argv: execArgv,
        });
        process.exit(code);
      } catch (err) {
        console.error('❌ secrets:exec failed:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'secrets:init',
    'Copy .secrets.example to .secrets if it does not exist',
    yargs => yargs
      .option('template', { type: 'string', describe: 'Path to template (default: .secrets.example in cwd or git root)' }),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      try {
        const mod = await import('./support-tools/secrets.js');
        mod.secretsInit({
          cwd: process.cwd(),
          template: args.template as string | undefined,
        });
        process.exit(0);
      } catch (err) {
        console.error('❌ secrets:init failed:', err);
        process.exit(1);
      }
    }
  )
  // remove old --env flag; env is now a subcommand
  .command(
    'config [action]',
    'Show npm versions or manage optional legacy hosanna.json configuration',
    yargs => yargs
      .positional('action', {
        type: 'string',
        choices: ['show', 'set', 'wizard'] as const,
        describe: 'show prints npm/legacy compiler config; set and wizard support legacy-only projects',
      })
      .option('transpiler-version', { type: 'string', describe: 'Set hosanna.json transpiler-version' })
      .option('config-catalog-url', { type: 'string', describe: 'Persist a remote catalog URL into hosanna.json' })
      .option('catalog-url', { type: 'string', describe: 'Use a remote catalog URL for this run without writing it' })
      .option('fix', { type: 'boolean', default: false, describe: 'Run hst env fix after updating config' }),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }

      const actionArg = typeof args.action === 'string' ? args.action : undefined;
      const action: HosannaConfigAction = actionArg === 'show' || actionArg === 'set' ? actionArg : 'wizard';
      const updates: HosannaConfigUpdates = {};
      if (typeof args.transpilerVersion === 'string') updates['transpiler-version'] = args.transpilerVersion;
      if (typeof args.configCatalogUrl === 'string') updates['config-catalog-url'] = args.configCatalogUrl;

      try {
        const result = await runHosannaConfig({
          action,
          cwd: process.cwd(),
          catalogUrl: typeof args.catalogUrl === 'string' ? args.catalogUrl : undefined,
          updates,
          writeStdout: text => console.info(text),
        });

        if ((args.fix || result.runFix) && action !== 'show') {
          const { fixAllEnvironmentIssues } = await import('./lib/env-info.js');
          const fixResult = await fixAllEnvironmentIssues(process.cwd());
          console.info(`\n${fixResult.message}`);
          if (fixResult.remainingIssues.length > 0) {
            console.info('\n❌ Remaining issues:');
            for (const issue of fixResult.remainingIssues) {
              console.info(`   • ${issue}`);
            }
          }
          if (!process.env.VITEST) process.exit(fixResult.success ? 0 : 1);
          return;
        }

        if (!process.env.VITEST) process.exit(0);
      } catch (err) {
        console.error('❌ Failed to configure hosanna.json:', err instanceof Error ? err.message : err);
        if (!process.env.VITEST) process.exit(1);
      }
    }
  )
  .command(
    'env <action>',
    'Check or repair the local Hosanna environment',
    yargs => yargs
      .positional('action', {
        type: 'string',
        choices: ['check', 'fix', 'prepare-gitignore'] as const,
        describe: 'check prints environment status, fix repairs version mismatches, prepare-gitignore updates .gitignore',
      }),
    async args => {
      if (args.action === 'prepare-gitignore') {
        if (args.verbose) {
          process.env.HOSANNA_VERBOSE = '1';
          process.env.HOSANNA_UPDATER_VERBOSE = '1';
        }
        console.info('Preparing .gitignore...');
        prepareGitIgnore();
        console.info('.gitignore preparation completed.');
        return;
      }
      await runEnvironmentCommand(args.action as 'check' | 'fix', Boolean(args.verbose));
    }
  )
  .command(
    'doctor',
    'Check the local Hosanna environment and required consumer packages',
    yargs => yargs.option('fix', {
      type: 'boolean',
      default: false,
      describe: 'Repair environment issues and install missing consumer packages',
    }),
    async args => {
      await runEnvironmentCommand(args.fix ? 'fix' : 'check', Boolean(args.verbose));
    },
  )
  .command(
    'debugger:start',
    'Start the command debugger WebSocket proxy',
    yargs => yargs
      .option('webAppPort', { type: 'number', description: 'Port for web app client', default: 59151 })
      .option('deviceAppPort', { type: 'number', description: 'Port for device app client', default: 59152 })
      .option('extensionPort', { type: 'number', description: 'Port for extension client', default: 59153 })
      .option('defaultClientType', { type: 'string', choices: ['web', 'device'] as const, default: 'web', description: 'Default target client for extension messages' })
      .option('appName', { type: 'string', description: 'Display name for default debugger instance (e.g. fanduel-hosanna)' }),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }

      const webAppPort = args.webAppPort as number;
      const deviceAppPort = args.deviceAppPort as number;
      const extensionPort = args.extensionPort as number;
      const managementPort = 59150; // Fixed management port (matches command-debugger default)

      // Multi-app: probe management API first — if a debugger is already running, use it
      const { checkExistingDebugger } = await import('./lib/debugger-probe.js');
      const { checkPortInUse } = await import('./lib/port-utils.js');
      if (await checkExistingDebugger(managementPort)) {
        console.log('[debugger:start] Command debugger is already running at http://localhost:' + managementPort);
        console.log('[debugger:start] Your apps can connect via the management API (/assign-port). No need to start another debugger.');
        process.exit(0);
      }
      // TCP fallback: if management port is in use (e.g. debugger still starting, HTTP not ready), assume debugger is running
      if (await checkPortInUse(managementPort)) {
        console.log('[debugger:start] Debugger port ' + managementPort + ' is in use — a debugger is already running.');
        console.log('[debugger:start] Not starting a debugger server. Your apps can connect via the management API (/assign-port).');
        process.exit(0);
      }

      // Check if any required ports are already in use (e.g. another process on our ports)
      const portsToCheck: Array<{ port: number; name: string }> = [
        { port: managementPort, name: 'Command debugger (Management API)' },
        { port: webAppPort, name: 'Command debugger (Web - base)' },
        { port: deviceAppPort, name: 'Command debugger (Device - base)' },
        { port: extensionPort, name: 'Command debugger (Extension)' },
      ];

      const portsInUse: Array<{ port: number; name: string }> = [];
      for (const { port, name } of portsToCheck) {
        if (await checkPortInUse(port)) {
          portsInUse.push({ port, name });
        }
      }

      if (portsInUse.length > 0) {
        console.error('[debugger:start] ❌ Error: One or more ports are already in use:');
        for (const { port, name } of portsInUse) {
          console.error(`[debugger:start]    • Port ${port} (${name})`);
        }
        console.error('[debugger:start] Please free these ports or use different ports (e.g. --deviceAppPort 59156) and try again.');
        process.exit(1);
      }

      const { startCommandDebugger } = await import('./support-tools/command-debugger.js');
      startCommandDebugger({
        webAppPort,
        deviceAppPort,
        extensionPort,
        defaultClientType: (args.defaultClientType as 'web' | 'device') || 'web',
        defaultAppName: typeof args.appName === 'string' && args.appName.trim() !== '' ? args.appName.trim() : undefined,
      });
    }
  )
  .command(
    'compiler:install [compilerVersion]',
    'Install or repair the app npm compiler. An explicit version updates package.json and the lockfile; otherwise uses the declared npm version (legacy hosanna.json pins remain supported).',
    yargs => yargs
      .positional('compilerVersion', { type: 'string', describe: 'Exact hsc npm version to save in package.json and the lockfile.' })
      .option('force', { type: 'boolean', default: false, describe: 'Ask npm to reinstall; replace an explicit local developer wrapper' })
      .option('sudo', { type: 'boolean', default: false, describe: 'If needed, use sudo for file operations (legacy option, rarely needed)' }),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      let version: string | undefined;
      const provided = (args as Record<string, unknown>).compilerVersion;
      if (typeof provided === 'string') {
        const trimmed = provided.trim().replace(/^v(?=\d+\.\d+\.\d+)/, '');
        version = trimmed.length > 0 ? trimmed : undefined;
      }
      try {
        const result = await installCompiler(version, { force: Boolean(args.force), sudo: Boolean(args.sudo) });
        console.info(result.message);
        if (result.status === 'up_to_date' || result.status === 'downloaded' || result.status === 'developer_install') {
          process.exit(0);
        } else {
          process.exit(1);
        }
      } catch (err) {
        console.error('Failed to install compiler:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'compiler:status',
    'Print local Hosanna compiler status for this project',
    yargs => yargs.option('format', { type: 'string', choices: ['text', 'json'] as const, default: 'text', describe: 'Output format' }),
    args => {
      const status = getCompilerStatus(process.cwd());
      if (args.format === 'json') {
        console.log(JSON.stringify(status, null, 2));
      } else {
        console.info('Hosanna compiler status:');
        console.info(`  source:     ${status.configurationSource}`);
        if (status.declaredVersion) console.info(`  declared:   ${status.declaredVersion}`);
        console.info(`  configured: ${status.configuredVersion ?? '(not set)'}`);
        if (status.configurationError) console.info(`  problem:    ${status.configurationError}`);
        console.info(`  installed:  ${status.installed ? status.installType : 'missing'}`);
        if (status.installedVersion) console.info(`  version:    ${status.installedVersion}`);
        console.info(`  path:       ${status.installedPath}`);
        console.info(`  matches:    ${status.matchesConfigured === undefined ? '(not applicable)' : status.matchesConfigured ? 'yes' : 'no'}`);
        console.info(`  cache:      ${status.cacheDir}`);
        console.info(`  cached:     ${status.cachedVersions.length ? status.cachedVersions.join(', ') : '(none)'}`);
      }
      process.exit(status.configurationError || !status.installed || status.matchesConfigured === false ? 1 : 0);
    }
  )
  .command(
    'compiler:list',
    'List compiler versions from npm, package.json, installed dependencies, and legacy compiler pins/cache',
    yargs => yargs.option('format', { type: 'string', choices: ['text', 'json'] as const, default: 'text', describe: 'Output format' }),
    async args => {
      const entries = await listCompilerVersionsWithCatalog(process.cwd());
      if (args.format === 'json') {
        console.log(JSON.stringify(entries, null, 2));
      } else if (entries.length === 0) {
        console.info('No local compiler versions found.');
      } else {
        for (const entry of entries) {
          console.info(formatCompilerListEntry(entry));
        }
      }
      process.exit(0);
    }
  )
  .command(
    'generate:solid <entry>',
    'Generate conventional SceneGraph code from a Roku Solid TSX anchor or project',
    yargs => yargs
      .positional('entry', { type: 'string', demandOption: true, description: 'Roku TSX anchor or app entry point' })
      .option('project', { type: 'boolean', default: false, description: 'Compile the reachable modules in a Roku Solid project' })
      .option('source-map', { type: 'boolean', description: 'Write local TSX debug maps for --project' })
      .option('outDir', { type: 'string', default: 'src-generated/solid', description: 'Generated TS and XML folder' }),
    async args => {
      if (args['source-map'] && !args.project) throw new Error('--source-map requires --project');
      if (args.project) {
        const { generateSolidProject, generateSolidProjectWithMaps } = await import('./generation/solid/project.js');
        const generate = args['source-map'] ? generateSolidProjectWithMaps : generateSolidProject;
        const project = await generate(args.entry, args.outDir);
        for (const requirement of project.requires) {
          if (requirement.startsWith('unsupported:')) {
            console.warn('Unsupported Solid runtime adapter ' + requirement.slice('unsupported:'.length) +
              ' in ' + args.entry + '. Check solid-project.json for placeholders before relying on this feature.');
          }
        }
        return;
      }
      const { generateSolid } = await import('./generation/solid.js');
      generateSolid(args.entry, args.outDir);
    }
  )
  .command(
    'generate:all',
    'Generate structs and command handler maps',
    yargs => yargs
      .option('watch', { type: 'boolean', description: 'Watch for file changes' })
      .option('rootFolder', { type: 'string', description: 'Root folder for the operation (defaults to ./src)' })
      .option('generatedFolder', { type: 'string', description: 'Folder to output generated files (defaults to src-generated)' })
      .option('quiet', { type: 'boolean', description: 'Reduce output; print only errors and success', default: false })
      .option('mode', { type: 'string', choices: ['runtime', 'types', 'both'] as const, default: 'runtime', description: 'Generate runtime .ts, types .d.ts+.map, or both' })
      .option('fileFilter', { type: 'string', description: 'Regex pattern to filter filenames (applied to relative paths from rootFolder)' })
      .example(
        '$0 generate:all --rootFolder ./src',
        'Generate structs and command handler maps for the specified root folder'
      )
      .example(
        '$0 generate:all --watch',
        'Generate structs and command handler maps and watch for file changes'
    )
      .example(
        '$0 generate:all --generatedFolder ./gen',
        'Generate structs and command handler maps in ./gen folder'
    )
      .example(
        '$0 generate:all --fileFilter "Button"',
        'Generate structs only for files containing "Button" in their path'
      ),
    args => {
      const rootFolder = args.rootFolder ? path.resolve(args.rootFolder) : path.resolve(process.cwd(), 'src');
      const generatedFolder = args.generatedFolder ? path.resolve(args.generatedFolder) : path.resolve(process.cwd(), 'src-generated');
      if (args.quiet) {
        process.env.HOSANNA_GENERATE_QUIET = '1';
      }
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      if (!args.quiet) {
        console.info(`Source folder: ${rootFolder}`);
        console.info(`Generated folder: ${generatedFolder}`);
        console.info(`Running generate command with mode ${args.mode}`);
      }
      if (args.watch && !args.quiet) {
        console.info(`Generator running in watch mode.`);
      }
      (async () => {
        await generateAll(rootFolder, generatedFolder, {
          mode: parseGenerationMode(args.mode),
          fileFilter: args.fileFilter as string | undefined
        }); // Ensure generateAll completes
        if (args.watch) {
          console.info(`Initial generation completed. Watching for changes in ${rootFolder}...`);
          watchGeneration(rootFolder, {
            mode: parseGenerationMode(args.mode), generatedFolder, fileFilter: args.fileFilter as string | undefined,
          });
        } else {
          if (!args.quiet) console.info(`Generate command completed.`);
          process.exit(0); // Exit after finishing when not in watch mode
        }
      })();
    }
  )
  .command(
    'generate:structs [files..]',
    'Generate structs only for the specified files (space-separated). If none provided, scans all .ts files in rootFolder.',
    yargs => yargs
      .positional('files', {
        type: 'string',
        array: true,
        describe: 'One or more TypeScript files to generate structs for (optional; defaults to all in rootFolder)',
      })
      .option('rootFolder', { type: 'string', description: 'Project root folder (defaults to ./src)' })
      .option('generatedFolder', { type: 'string', description: 'Folder to output generated files (defaults to src-generated)' })
      .option('mode', { type: 'string', choices: ['runtime', 'types', 'both'] as const, default: 'runtime', description: 'Generate runtime .ts, types .d.ts+.map, or both' })
      .example('$0 generate:structs src/views/Button.ts src/views/Input.ts', 'Generate structs only for Button and Input')
      .example('$0 generate:structs --rootFolder ./src', 'Generate structs for all .ts files in ./src')
      .example('$0 generate:structs --rootFolder ./src src/views/Card.ts', 'Generate struct for Card relative to project root'),
    args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      let files = (args.files as string[]) || [];
      const rootFolder = args.rootFolder ? path.resolve(args.rootFolder as string) : path.resolve(process.cwd(), 'src');
      const generatedFolder = args.generatedFolder ? path.resolve(args.generatedFolder as string) : path.resolve(process.cwd(), 'src-generated');
      if (!files.length) {
        // Default: scan all .ts files in rootFolder
        files = findAllTSFiles(rootFolder);
        if (!files.length) {
          console.error('No .ts files found in rootFolder.');
          process.exit(1);
        }
      }
      try {
        const count = generateStructsForFiles(files, rootFolder, generatedFolder, { mode: parseGenerationMode(args.mode) });
        console.info(`Generated structs for ${count} file(s).`);
        process.exit(0);
      } catch (err) {
        console.error('Failed to generate structs for files:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'generate:clean',
    'Clean generated files in the generated folder and old-style generated files from the root folder',
    yargs => yargs
      .option('generatedFolder', { type: 'string', description: 'Generated folder to clean (defaults to src-generated)' })
      .option('rootFolder', { type: 'string', description: 'Root folder to clean old-style generated files from (defaults to ./src)' }),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      const generatedFolder = args.generatedFolder ? path.resolve(args.generatedFolder) : path.resolve(process.cwd(), 'src-generated');
      const rootFolder = args.rootFolder ? path.resolve(args.rootFolder) : path.resolve(process.cwd(), 'src');
      console.info(`Running clean command for generated folder ${generatedFolder} and root folder ${rootFolder}`);
      await cleanGeneratedFolder(generatedFolder, rootFolder);
      console.info('Clean completed.');
      process.exit(0);
    }
  )
  .command(
    'generate:9patch',
    'Generate 9-patch images for Roku UI elements',
    yargs => yargs
      .option('output', {
        type: 'string',
        demandOption: true,
        describe: 'Output file name (must end with .9.png, e.g. button.9.png)'
      })
      .option('input-image', {
        type: 'string',
        describe: 'Convert existing image to 9-patch (ignores shape/gradient/color options)'
      })
      .option('width', {
        type: 'number',
        default: 100,
        describe: 'Inner width in pixels (for buttons: 200+). Ignored when --input-image is provided.'
      })
      .option('height', {
        type: 'number',
        default: 50,
        describe: 'Inner height in pixels. Ignored when --input-image is provided.'
      })
      .option('shape', {
        type: 'string',
        choices: ['rect', 'rounded_rect', 'circle', 'pill'] as const,
        default: 'rounded_rect',
        describe: 'Shape: rect | rounded_rect (rounded corners) | circle (perfect circle) | pill (fully rounded sides). Ignored when --input-image is provided.'
      })
      .option('corner-radius', {
        type: 'number',
        default: 10,
        describe: 'Corner radius for rounded_rect in pixels. Higher values = softer corners. Ignored for other shapes or when --input-image is provided.'
      })
      .option('gradient-type', {
        type: 'string',
        choices: ['none', 'linear_vertical', 'linear_horizontal', 'radial'] as const,
        default: 'linear_vertical',
        describe: 'Gradient fill type. none: solid (color-start only). linear_vertical: top (color-start) → bottom (color-end). linear_horizontal: left → right. radial: center → edges. Ignored when --input-image is provided.'
      })
      .option('color-start', {
        type: 'string',
        default: '#FF0000',
        describe: 'Start color in hex (e.g. #4CAF50). For solid: only color used. For gradients: top/left/center depending on gradient-type. Ignored when --input-image is provided.'
      })
      .option('color-end', {
        type: 'string',
        default: '#0000FF',
        describe: 'End color in hex (e.g. #2E7D32). Used for gradients: bottom/right/edges depending on gradient-type. Ignored for gradient-type "none" or when --input-image is provided.'
      })
      .option('stretch-mode', {
        type: 'string',
        choices: ['full', 'center', 'edges'] as const,
        default: 'center',
        describe: 'Stretch behavior. full: entire area stretches. center: only center stretches (fixed corners, ideal for buttons). edges: edges stretch (fixed center).'
      })
      .option('padding', {
        type: 'number',
        default: 5,
        describe: 'Content padding in pixels for text/icons inside (0 for none). OTT: use 10-20 for comfortable spacing.'
      })
      .option('fixed-size', {
        type: 'number',
        describe: 'Fixed region size in pixels for center/edges stretch (auto-calculated if omitted based on corner-radius or shape)'
      })
      .option('force-square', {
        type: 'boolean',
        default: false,
        describe: 'Force square dimensions for circle shape (uses min of width/height). Only applies to circle shape.'
      })
      .option('output-dir', {
        type: 'string',
        describe: 'Output directory (default: assets/images/9patch)'
      })
      .example('$0 generate:9patch --output button.9.png', 'Generate button with defaults (rounded rect, red-to-blue gradient)')
      .example('$0 generate:9patch --output logo.9.png --shape circle --width 100 --height 100 --force-square --gradient-type radial', 'Circular avatar with radial gradient')
      .example('$0 generate:9patch --output banner.9.png --width 400 --height 80 --gradient-type linear_vertical --color-start "#5CB85C" --color-end "#449D44"', 'Banner with subtle 3D gradient (light green top, dark green bottom)')
      .example('$0 generate:9patch --output card.9.png --width 300 --height 200 --gradient-type none --color-start "#1E88E5"', 'Solid blue card background')
      .example('$0 generate:9patch --output button.9.png --input-image existing-button.png --stretch-mode center', 'Convert existing image to 9-patch')
      .help('help', 'Show help for 9-patch generation'),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      try {
        const { generate9Patch } = await import('./support-tools/9patch-generator.js');
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await generate9Patch(args as any);
        process.exit(0);
      } catch (err) {
        console.error('❌ Failed to generate 9-patch image:', err);
        process.exit(1);
      }
    }
  )
  .command(
    'sdk:install',
    'Integrate the npm-installed @tantawowa/hosanna-ui package and repair its source links',
    yargs => yargs.option('skip-consumer-dependencies', { type: 'boolean', default: false, describe: 'Repair links without changing app dependency declarations' }),
    async args => {
      try {
        await installSdk({ skipConsumerDependencyReconciliation: Boolean(args['skip-consumer-dependencies']) });
        if (!process.env.VITEST) process.exit(0);
      } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        if (!process.env.VITEST) process.exit(1);
      }
    }
  )
  .command(
    'sdk:migrate',
    'Migrate an existing app to its npm-installed framework, preserving compiler configuration',
    yargs => yargs
      .option('replace-existing', { type: 'boolean', default: false, describe: 'Replace the old SDK folder or link; dirty Git checkouts are always protected' })
      .option('skip-consumer-dependencies', { type: 'boolean', default: false, describe: 'Migrate config and links without changing app dependency declarations' }),
    async args => {
      try {
        await migrateSdk({ replaceExisting: Boolean(args['replace-existing']), skipConsumerDependencyReconciliation: Boolean(args['skip-consumer-dependencies']) });
        if (!process.env.VITEST) process.exit(0);
      } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        if (!process.env.VITEST) process.exit(1);
      }
    }
  )
  .command(
    'license:activate <key>',
    'Store your Hosanna compiler license key (~/.hosanna/license.key) after validating it',
    yargs => yargs
      .positional('key', { type: 'string', demandOption: true, describe: 'License key issued for your organization' }),
    async args => {
      try {
        const mod = await import('./updater/license-manager.js');
        const key = String(args.key).trim();
        const validation = await mod.validateLicense(key);
        if (!validation.valid) {
          console.error(`❌ HSC license is not valid: ${validation.code} ${validation.detail}`.trim());
          for (const warning of mod.getLicenseConfigurationWarnings(key)) {
            console.error(`   ⚠ ${warning}`);
          }
          process.exit(1);
        }
        const filePath = mod.storeLicenseKey(key);
        console.info(`✅ License validated and stored at ${filePath}`);
        if (validation.expiry) console.info(`   Expires: ${validation.expiry}`);
        for (const warning of mod.getLicenseConfigurationWarnings(key)) {
          console.warn(`   ⚠ ${warning}`);
        }
        process.exit(0);
      } catch (err) {
        console.error('❌ license:activate failed:', err instanceof Error ? err.message : err);
        process.exit(1);
      }
    }
  )
  .command(
    'license:status',
    'Validate the stored compiler license and print its entitlements',
    yargs => yargs,
    async () => {
      try {
        const mod = await import('./updater/license-manager.js');
        const credential = mod.requireLicenseCredential();
        const info = await mod.getLicenseInfo(credential.key);
        if (!info.validation.valid) {
          console.error(`❌ License is not valid: ${info.validation.code} ${info.validation.detail}`.trim());
          for (const warning of mod.getLicenseConfigurationWarnings()) {
            console.error(`   ⚠ ${warning}`);
          }
          process.exit(1);
        }
        console.info('✅ License is valid');
        if (info.validation.expiry) console.info(`   Expires: ${info.validation.expiry}`);
        console.info(`   Credential: ${credential.source === 'environment' ? 'HSC_LICENSE_KEY' : credential.filePath}`);
        console.info(`   Entitlements: ${info.entitlements.join(', ') || '(none)'}`);
        for (const warning of mod.getLicenseConfigurationWarnings()) {
          console.warn(`   ⚠ ${warning}`);
        }
        process.exit(0);
      } catch (err) {
        console.error('❌ license:status failed:', err instanceof Error ? err.message : err);
        process.exit(1);
      }
    }
  )
  .command(
    'template:create [directory]',
    'Create an app, MVVM app, game, library, or component library from a bundled starter',
    yargs => yargs
      .positional('directory', { type: 'string', describe: 'New app directory (prompted when omitted in an interactive terminal)' })
      .option('template', { type: 'string', choices: ['app', 'app-mvvm', 'game', 'library', 'component-library'] as const, default: 'app', describe: 'Starter project to create' })
      .option('install', { type: 'boolean', default: true, describe: 'Install npm dependencies and generate the app; use --no-install to create files only' })
      .option('git', { type: 'boolean', default: true, describe: 'Initialize a Git repository without committing; use --no-git to skip' })
      .example('$0 template:create my-hosanna-app', 'Create an app ready for browser development')
      .example('$0 template:create my-mvvm-app --template app-mvvm', 'Create the same app flow using MVVM bindings')
      .example('$0 template:create "../My Roku App" --no-install', 'Create app files for inspection before installation'),
    async (args) => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      console.info('Running template:create command...');
      try {
        await createTemplateApp({ directory: args.directory as string | undefined, template: args.template as 'app' | 'app-mvvm' | 'game' | 'library' | 'component-library', install: args.install, git: args.git });
        console.info('template:create command completed.');
        process.exit(0);
      } catch (err) {
        console.error('template:create failed:', err instanceof Error ? err.message : err);
        process.exit(1);
      }
    }
  )
  .command(
    'complib:package',
    'Zip a built Roku component library (libraryMode "standalone" output) into a distributable archive',
    yargs => yargs
      .option('src', { type: 'string', demandOption: true, describe: 'Built package root containing manifest and components/' })
      .option('out', { type: 'string', describe: 'Output zip path (default: <src>/../<folder>.zip)' })
      .example('$0 complib:package --src platforms/roku-complib/pkg --out dist/vendor-lib.zip', 'Package a built library'),
    async args => {
      try {
        const mod = await import('./support-tools/complib.js');
        const out = mod.packageComponentLibrary({ src: args.src as string, out: args.out as string | undefined });
        console.info(`✅ Component library packaged: ${out}`);
        process.exit(0);
      } catch (err) {
        console.error('❌ complib:package failed:', err instanceof Error ? err.message : err);
        process.exit(1);
      }
    }
  )
  .command(
    'complib:serve',
    'Serve component library zips over HTTP for the on-device dev loop',
    yargs => yargs
      .option('dir', { type: 'string', demandOption: true, describe: 'Directory containing library zip(s)' })
      .option('port', { type: 'number', default: 8061, describe: 'HTTP port' })
      .example('$0 complib:serve --dir dist --port 8061', 'Serve dist/*.zip to ComponentLibrary.uri consumers'),
    async args => {
      try {
        const mod = await import('./support-tools/complib.js');
        mod.serveComponentLibrary({ dir: args.dir as string, port: args.port as number });
        // keep the process alive while serving
      } catch (err) {
        console.error('❌ complib:serve failed:', err instanceof Error ? err.message : err);
        process.exit(1);
      }
    }
  )
  .command(
    'device:list',
    'List devices discovered by hst, merged with .hosanna-tools/devices.json preferences',
    yargs => yargs
      .option('type', {
        type: 'string',
        choices: ['roku'] as const,
        describe: 'Filter devices by platform type',
      })
      .option('json', {
        type: 'boolean',
        default: false,
        describe: 'Print machine-readable JSON',
      })
      .example('$0 device:list', 'List all known devices grouped by type')
      .example('$0 device:list --type roku', 'List Roku devices only')
      .example('$0 device:list --json', 'List devices as JSON without secrets'),
    async args => {
      try {
        const mod = await import('./device/device-cli.js');
        await mod.runDeviceListCommand({
          cwd: process.cwd(),
          type: args.type as import('./device/types.js').DeviceType | undefined,
          json: Boolean(args.json),
          env: process.env,
        });
        process.exit(0);
      } catch (err) {
        console.error('❌ device:list failed');
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    }
  )
  .command(
    'launch <platform>',
    'Restart an installed app with launch arguments, without building or installing',
    yargs => yargs
      .positional('platform', { type: 'string', choices: ['roku'], demandOption: true })
      .option('app', { type: 'string', describe: 'Installed app selector from .hosanna-tools/run.json (env: HOSANNA_RUN_APP)' })
      .option('launch-arg', { type: 'array', string: true, describe: 'Roku ECP parameter, KEY=value; repeat for more values' })
      .option('device', { type: 'string', describe: 'Connected Roku IP or name' })
      .option('target', { type: 'string', choices: ['device'], describe: 'Physical Roku device' })
      .option('app-id', { type: 'string', describe: 'Installed Roku channel ID; overrides project configuration' })
      .option('dry-run', { type: 'boolean', default: false, describe: 'Resolve the launch and print its plan without stopping or launching the app' })
      .option('json', { type: 'boolean', default: false, describe: 'Print the resolved launch as JSON' })
      .example('$0 launch roku --app-id dev --launch-arg contentId=123 --device 192.0.2.50', 'Return Home and launch the sideloaded Roku app with a content ID'),
    async args => {
      try {
        const launcher = await import('./run/launch-installed.js');
        const plan = await launcher.createInstalledLaunchPlan({
          cwd: process.cwd(),
          platform: args.platform as import('./run/launch-installed.js').InstalledLaunchPlatform,
          app: args.app,
          launchArgs: launcher.parseInstalledLaunchValues(args['launch-arg']),
          appId: args['app-id'],
          device: args.device,
          target: args.target as 'device' | undefined,
        });
        if (!args['dry-run']) await launcher.executeInstalledLaunch(plan);
        if (args.json || args['dry-run']) console.info(JSON.stringify(plan, null, 2));
        else console.info(`Launched installed ${plan.appId} on ${plan.deviceName}.`);
      } catch (error) {
        console.error(`hst launch failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
      }
    }
  )
  .command(
    'target:list [platform]',
    'List physical Roku devices and Roku browser emulation',
    yargs => yargs
      .positional('platform', {
        type: 'string',
        choices: RUN_PLATFORM_CHOICES,
        describe: 'Filter by launch platform',
      })
      .option('platform', {
        type: 'string',
        choices: RUN_PLATFORM_CHOICES,
        describe: 'Filter by launch platform',
      })
      .option('target', {
        type: 'string',
        choices: ['emulator', 'web', 'browser', 'sim', 'simulator', 'device', 'simulated', 'emulated'] as const,
        describe: 'Filter by target kind',
      })
      .option('form-factor', {
        type: 'string',
        choices: ['tv'] as const,
        describe: 'Filter by form factor for broad agent inventory queries',
      })
      .option('json', {
        type: 'boolean',
        default: false,
        describe: 'Print machine-readable JSON',
      })
      .option('format', {
        type: 'string',
        choices: ['text', 'json'] as const,
        default: 'text',
        describe: 'Output format',
      })
      .example('$0 target:list --platform roku', 'List Roku web emulator and device targets')
      .example('$0 target:list --form-factor tv --json', 'List TV-class targets as JSON'),
    async args => {
      try {
        const mod = await import('./run/targets.js');
        const filters = mod.parseRunTargetFilters({
          platform: args.platform,
          target: args.target,
          formFactor: args['form-factor'],
        });
        const targets = await mod.collectRunTargets({
          cwd: process.cwd(),
          ...filters,
          env: process.env,
        });
        if (args.json || args.format === 'json') {
          console.info(JSON.stringify(mod.formatRunTargetsJson(targets), null, 2));
        } else {
          console.info(mod.formatRunTargetsText(targets));
        }
        process.exit(0);
      } catch (err) {
        console.error('❌ target:list failed');
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    }
  )
  .command(
    'roku:hermes',
    'Stage an experimental Roku JavaScript UI from an existing HSC device build',
    yargs => yargs
      .option('input', { type: 'string', demandOption: true, describe: 'HSC directory containing manifest' })
      .option('output', { type: 'string', demandOption: true, describe: 'New directory for the separate package' })
      .option('sdk', { type: 'string', default: '.', describe: 'Project with rk installed (defaults to the app with Hosanna SolidJS)' })
      .option('entry', { type: 'string', demandOption: true, describe: 'Application module.ts#Export' })
      .option('factory', { type: 'boolean', default: false, describe: 'Call the export as an application factory' })
      .option('optimize-on-device', {
        type: 'boolean', default: false, describe: 'Request Hermes optimization at launch on supported Roku firmware',
      })
      .option('diagnostics', { type: 'boolean', default: false, describe: 'Emit frame counters for development' }),
    async args => {
      const { stageHermes } = await import('./run/hermes/stage.js');
      await stageHermes({
        project: process.cwd(), input: path.resolve(args.input), output: path.resolve(args.output),
        sdk: path.resolve(args.sdk), entry: args.entry, factory: args.factory, diagnostics: args.diagnostics,
        optimizeOnDevice: args['optimize-on-device'],
      });
      console.log('Hermes developer package staged in ' + args.output);
      if (args['optimize-on-device']) {
        console.log('Optimization requested. Check the Roku console at launch to confirm compilation.');
      }
    }
  )
  .command(
    'build [platform] [env] [target] [deviceSelector]',
    'Build a Hosanna app for a platform target without launching, deploying, opening browsers, or streaming logs',
    yargs => yargs
      .parserConfiguration({ 'boolean-negation': false, 'populate--': true })
      .positional('platform', {
        type: 'string',
        describe: 'Build platform. Defaults from flags, env, .hosanna-tools/run.json, then Browser.',
      })
      .positional('env', {
        type: 'string',
        describe: 'Build environment, e.g. dev, qa, or prod.',
      })
      .positional('target', {
        type: 'string',
        describe: 'Target kind: Roku browser emulator or physical device.',
      })
      .positional('deviceSelector', {
        type: 'string',
        describe: 'Roku IP, device name, or Roku browser preset (rokuhd/rokufhd).',
      })
      .option('platform', {
        type: 'string',
        choices: RUN_PLATFORM_CHOICES,
        describe: 'Build platform.',
      })
      .option('env', {
        type: 'string',
        describe: 'Build environment, e.g. dev, qa, or prod.',
      })
      .option('target', {
        type: 'string',
        choices: ['emulator', 'web', 'browser', 'sim', 'simulator', 'device', 'simulated', 'emulated'] as const,
        describe: 'Target kind. Defaults by platform.',
      })
      .option('device', {
        type: 'string',
        describe: 'Roku IP, device name, or Roku browser preset for --target emulator',
      })
      .option('appName', {
        type: 'string',
        describe: 'App name used for debugger/session identity',
      })
      .option('app', { type: 'string', describe: 'Run config app/flavor selector (env: HOSANNA_RUN_APP)' })
      .option('profile', { type: 'string', describe: 'Build config profile (env: HS_BUILD_PROFILE)' })
      .option('allow-profile-in-prod', { type: 'boolean', default: false, describe: 'Allow applying --profile with --env prod' })
      .option('app-config', { type: 'string', describe: 'Runtime app config selector passed to Roku or browser launch inputs' })
      .option('shape-delivery', { type: 'string', choices: ['runtime', 'embedded', 'bundled'] as const, describe: 'Override the build AppConfig shape delivery policy' })
      .option('font-delivery', { type: 'string', choices: ['embedded', 'bundled'] as const, describe: 'Override the build AppConfig font delivery policy' })
      .option('bundle-revision', { type: 'string', describe: 'Override the build asset-bundle cache revision' })
      .option('rebuild-app-config', { type: 'boolean', default: false, describe: 'Re-render AppConfig compiler assets for this build' })
      .option('vitePort', { type: 'number', description: 'Port for Vite dev server', default: 5173 })
      .option('webAppPort', { type: 'number', description: 'Port for web app debugger client', default: 59151 })
      .option('deviceAppPort', { type: 'number', description: 'Port for device app debugger client', default: 59152 })
      .option('extensionPort', { type: 'number', description: 'Debugger extension WebSocket port', default: 59153 })
      .option('managementPort', { type: 'number', description: 'Debugger management HTTP port', default: 59150 })
      .option('non-interactive', { type: 'boolean', default: false, describe: 'Fail instead of prompting when a decision is needed' })
      .option('json', { type: 'boolean', default: false, describe: 'Print build result as JSON when the command returns' })
      .option('dry-run', { type: 'boolean', default: false, describe: 'Print the resolved build RunPlan without executing it' })
      .option('format', { type: 'string', choices: ['text', 'json'] as const, default: 'text', describe: 'Output format for --dry-run and build result' })
      .option('explain', { type: 'boolean', default: false, describe: 'Include resolution source details in text dry-run output' })
      .option('hsconfig', { type: 'string', describe: 'Explicit hsconfig file for Roku build planning' })
      .option('hsc-project', { type: 'string', describe: 'Explicit Roku HSC project file for hst build planning' })
      .option('config', { type: 'string', describe: 'Back-compatible alias for --hsconfig / --hsc-project' })
      .option('source-root', { type: 'string', describe: 'Roku source root to preserve in build planning output' })
      .option('output-root', { type: 'string', describe: 'Project-relative root for an isolated Browser or Roku build and all generated intermediates' })
      .option('build-cmd', { type: 'string', describe: 'Override the platform bundle command; parsed and executed without a shell' })
      .option('vite-config', { type: 'string', describe: 'Vite config for the Roku browser emulator' })
      .option('app-id', { type: 'string', describe: 'Override the packaged TV application id for launch/inspect' })
      .example('$0 build roku dev device', 'Build the dev Roku output without deploying or streaming logs')
      .example('$0 build roku prod device --hsc-project platforms/hsconfig-roku.prod.json', 'Build Roku with an explicit HSC project file')
      .example('$0 build browser dev emulator', 'Resolve Browser runtime build config without opening a browser')
      .example('$0 build roku dev device --output-root .hosanna-tools/build/roku-dev', 'Build Roku into an isolated output tree'),
    async args => {
      await runRunPlanCommand('build', args as Record<string, unknown>);
    }
  )
  .command(
    'run [platform] [env] [target] [deviceSelector]',
    'Launch native Roku or Roku emulated in a browser',
    yargs => yargs
      .parserConfiguration({ 'boolean-negation': false, 'populate--': true })
      .positional('platform', {
        type: 'string',
        describe: 'Launch platform. Bare interactive runs show a destination picker; non-interactive runs default to Browser.',
      })
      .positional('env', {
        type: 'string',
        describe: 'Build environment, e.g. dev, qa, or prod.',
      })
      .positional('target', {
        type: 'string',
        describe: 'Target kind: Roku browser emulator or physical device.',
      })
      .positional('deviceSelector', {
        type: 'string',
        describe: 'Roku IP, device name, or Roku browser preset (rokuhd/rokufhd).',
      })
      .option('platform', {
        type: 'string',
        choices: RUN_PLATFORM_CHOICES,
        describe: 'Launch platform.',
      })
      .option('env', {
        type: 'string',
        describe: 'Build environment, e.g. dev, qa, or prod.',
      })
      .option('target', {
        type: 'string',
        choices: ['emulator', 'web', 'browser', 'sim', 'simulator', 'device', 'simulated', 'emulated'] as const,
        describe: 'Target kind. Defaults by platform.',
      })
      .option('device', {
        type: 'string',
        describe: 'Roku IP, device name, or Roku browser preset for --target emulator',
      })
      .option('appName', {
        type: 'string',
        describe: 'App name used for debugger/session identity',
      })
      .option('app', { type: 'string', describe: 'Run config app/flavor selector (env: HOSANNA_RUN_APP)' })
      .option('profile', { type: 'string', describe: 'Build config profile (env: HS_BUILD_PROFILE)' })
      .option('allow-profile-in-prod', { type: 'boolean', default: false, describe: 'Allow applying --profile with --env prod' })
      .option('app-config', { type: 'string', describe: 'Runtime app config selector passed to Roku or browser launch inputs' })
      .option('shape-delivery', { type: 'string', choices: ['runtime', 'embedded', 'bundled'] as const, describe: 'Override the build AppConfig shape delivery policy' })
      .option('font-delivery', { type: 'string', choices: ['embedded', 'bundled'] as const, describe: 'Override the build AppConfig font delivery policy' })
      .option('bundle-revision', { type: 'string', describe: 'Override the build asset-bundle cache revision' })
      .option('rebuild-app-config', { type: 'boolean', default: false, describe: 'Re-render AppConfig compiler assets for this run' })
      .option('vitePort', { type: 'number', description: 'Port for Vite dev server', default: 5173 })
      .option('webAppPort', { type: 'number', description: 'Port for web app debugger client', default: 59151 })
      .option('deviceAppPort', { type: 'number', description: 'Port for device app debugger client', default: 59152 })
      .option('extensionPort', { type: 'number', description: 'Debugger extension WebSocket port', default: 59153 })
      .option('managementPort', { type: 'number', description: 'Debugger management HTTP port', default: 59150 })
      .option('reuse', { type: 'boolean', default: false, describe: 'Explicitly allow reuse of a matching hst session' })
      .option('replace', { type: 'boolean', default: false, describe: 'Replace conflicting web/device sessions or occupied device log resources' })
      .option('open', { type: 'boolean', describe: 'Open the web runtime URL in the default browser; defaults to interactive runs only' })
      .option('no-open', { type: 'boolean', default: false, describe: 'Do not open the default browser for web runtime launches' })
      .option('non-interactive', { type: 'boolean', default: false, describe: 'Fail instead of prompting when a decision is needed' })
      .option('last', { type: 'boolean', default: false, describe: 'Immediately reuse the last destination selected by an interactive run' })
      .option('json', { type: 'boolean', default: false, describe: 'Print run result as JSON when the command returns' })
      .option('dry-run', { type: 'boolean', default: false, describe: 'Print the resolved RunPlan without executing it' })
      .option('format', { type: 'string', choices: ['text', 'json'] as const, default: 'text', describe: 'Output format for --dry-run and run result' })
      .option('explain', { type: 'boolean', default: false, describe: 'Include resolution source details in text dry-run output' })
      .option('no-build', { type: 'boolean', default: false, describe: 'Skip the platform build step for device runs' })
      .option('build-only', { type: 'boolean', default: false, describe: 'Plan or run build steps without opening browser/log streams where supported' })
      .option('no-logs', { type: 'boolean', default: false, describe: 'Do not stream device logs after launch where supported' })
      .option('build-cmd', { type: 'string', describe: 'Override the platform bundle or emulator dev command; parsed and executed without a shell' })
      .option('vite-config', { type: 'string', describe: 'Vite config for the Roku browser emulator' })
      .option('app-id', { type: 'string', describe: 'Override the packaged TV application id for launch/inspect' })
      .option('hsconfig', { type: 'string', describe: 'Explicit hsconfig file for Roku run planning' })
      .option('hsc-project', { type: 'string', describe: 'Explicit Roku HSC project file for hst run planning' })
      .option('config', { type: 'string', describe: 'Back-compatible alias for --hsconfig / --hsc-project' })
      .option('app-package', { type: 'string', describe: 'Roku app .zip or folder to deploy for device runs' })
      .option('source-root', { type: 'string', describe: 'Roku source root to deploy for device runs' })
      .option('source-map-root', { type: 'string', describe: 'Roku source map root for log resolution' })
      .option('files', { type: 'array', describe: 'Roku file globs when deploying a folder' })
      .option('deploy-timeout-ms', { type: 'number', describe: 'Roku deploy request timeout in milliseconds' })
      .option('installer-password', { type: 'string', describe: 'Roku installer password (env: ROKU_DEVPASSWORD)' })
      .option('logs', { type: 'boolean', default: false, describe: 'Enable verbose deploy logging where supported' })
      .option('applySourceMapToPaths', { type: 'boolean', default: true, describe: 'Resolve Roku stack trace paths with source maps during log streaming' })
      .example('$0 run browser dev emulator', 'Start or reuse the Roku browser emulator')
      .example('$0 run', 'Choose a physical Roku or Roku browser emulation')
      .example('$0 run --last', 'Immediately run on the last selected destination')
      .example('$0 run --platform roku --target emulator', 'Start/reuse the Roku TV web emulator')
      .example('$0 run --platform roku --target device --device "living room"', 'Build, deploy, launch, and stream logs on a Roku device')
      .example('$0 run roku dev device --app client2', 'Run a configured monorepo app/flavor')
      .example('$0 run roku prod device --hsc-project platforms/hsconfig.client2.prod.json', 'Override the Roku HSC project file'),
    async args => {
      await runRunPlanCommand('run', args as Record<string, unknown>);
    }
  )
  .command(
    'device:run',
    'Build, deploy, launch, and stream logs for a device',
    yargs => yargs
      .parserConfiguration({ 'boolean-negation': false })
      .option('type', {
        type: 'string',
        choices: ['roku'] as const,
        demandOption: true,
        describe: 'Target platform type',
      })
      .option('device', {
        type: 'string',
        describe: 'Roku IP or case-insensitive device name',
      })
      .option('no-build', {
        type: 'boolean',
        default: false,
        describe: 'Skip the platform build step',
      })
      .option('no-logs', {
        type: 'boolean',
        default: false,
        describe: 'Do not stream device logs after launch',
      })
      .option('build-cmd', {
        type: 'string',
        describe: 'Override the platform build command',
      })
      .option('app-package', {
        type: 'string',
        describe: 'Built Roku .zip or folder to deploy',
      })
      .option('app-id', {
        type: 'string',
        describe: 'Roku application id override',
      })
      .option('source-root', {
        type: 'string',
        describe: 'Roku source root to deploy (default: platforms/roku/src)',
      })
      .option('source-map-root', {
        type: 'string',
        describe: 'Override Roku source map root for stack trace resolution',
      })
      .option('files', {
        type: 'array',
        describe: 'Roku file globs when deploying a folder',
      })
      .option('installer-password', {
        type: 'string',
        describe: 'Roku installer password (env: ROKU_DEVPASSWORD)',
      })
      .option('logs', {
        type: 'boolean',
        default: false,
        describe: 'Enable verbose deploy logging where supported',
      })
      .option('applySourceMapToPaths', {
        type: 'boolean',
        default: true,
        describe: 'Resolve Roku stack trace paths with source maps during log streaming',
      })
      .example('$0 device:run --type roku', 'Build, deploy, launch, and stream Roku logs')
      .example('$0 device:run --type roku --device "living room" --no-build', 'Deploy to a preferred Roku by name'),
    async args => {
      try {
        const mod = await import('./device/device-cli.js');
        await mod.runDeviceRunCommand({
          cwd: process.cwd(),
          type: args.type as import('./device/types.js').DeviceType,
          device: args.device as string | undefined,
          noBuild: Boolean(args['no-build']),
          noLogs: Boolean(args['no-logs']),
          buildCmd: args['build-cmd'] as string | undefined,
          appPackage: args['app-package'] as string | undefined,
          appId: args['app-id'] as string | undefined,
          sourceRoot: args['source-root'] as string | undefined,
          sourceMapRoot: args['source-map-root'] as string | undefined,
          files: args.files as string[] | undefined,
          installerPassword: args['installer-password'] as string | undefined,
          logs: Boolean(args.logs),
          applySourceMapToPaths: Boolean(args.applySourceMapToPaths),
          env: process.env,
        });
        process.exit(0);
      } catch (err) {
        console.error('❌ device:run failed');
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    }
  )
  .command(
    'roku:run',
    'Deploy a Roku app to a device (supports .zip file or folder)',
    yargs => yargs
      .option('ip', { type: 'string', describe: 'Roku device IP (env: ROKU_IP)' })
      .option('installer-password', { type: 'string', describe: 'Dev Application Installer password (env: ROKU_DEVPASSWORD)' })
      .option('app-package', {
        type: 'string',
        describe: 'Path to Roku app (.zip file) or folder to deploy (cannot be used with --source-root)'
      })
      .option('source-root', {
        type: 'string',
        describe: 'Source root directory relative to current directory (default: "src", cannot be used with --app-package)'
      })
      .option('files', {
        type: 'array',
        describe: 'File patterns to include when deploying a folder (default: ["*", "*.*", "**/*.*"])'
      })
      .option('logs', {
        type: 'boolean',
        default: false,
        describe: 'Enable verbose logging for deployment (use --logs, not --logs true)'
      })
      .option('log-output', {
        type: 'boolean',
        default: false,
        describe: 'Connect to telnet and pipe Roku device log output to terminal. In log mode, press r to redeploy (use --log-output, not --log-output true)'
      })
      .option('deploy-timeout-ms', {
        type: 'number',
        default: 30000,
        describe: 'Roku deploy request timeout in milliseconds'
      })
      .option('delete-installed-channel', {
        type: 'boolean',
        default: false,
        describe: 'Delete the installed dev channel before deployment (clears its registry)'
      })
      .option('log-connect-timeout-ms', {
        type: 'number',
        default: 10000,
        describe: 'Roku telnet log connection timeout in milliseconds'
      })
      .option('applySourceMapToPaths', {
        type: 'boolean',
        default: true,
        describe: 'When --log-output is enabled, resolve stack trace paths using source maps and append original source locations (use --no-applySourceMapToPaths to disable)'
      })
      .option('source-map-root', {
        type: 'string',
        describe: 'Override path for source map resolution (pkg:/ root). Use when stack traces do not resolve; e.g. --source-map-root /abs/path/platforms/roku/src'
      })
      .example('$0 roku:run --app-package ./build/app.zip', 'Deploy existing zip file')
      .example('$0 roku:run --app-package ./platforms/roku/src', 'Deploy folder directly')
      .example('$0 roku:run --source-root src', 'Deploy from current directory using src subdirectory')
      .example('$0 roku:run --source-root platforms/roku/src --files "*.brs" "**/*.xml"', 'Deploy with custom source root and file patterns')
      .example('$0 roku:run --source-root src --log-output', 'Deploy and stream telnet logs')
      .example('$0 roku:run --source-root platforms/roku/src --log-output --no-applySourceMapToPaths', 'Deploy and stream logs without source map resolution'),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }

      // Validate that only one of app-package or source-root is provided
      if (args['app-package'] && args['source-root']) {
        console.error('❌ Error: Cannot specify both --app-package and --source-root. Use only one.');
        process.exit(1);
      }

      if (!args['app-package'] && !args['source-root']) {
        console.error('❌ Error: Must specify either --app-package or --source-root.');
        process.exit(1);
      }

      try {
        const mod = await import('./support-tools/run-roku.js');
        await mod.runRoku({
          ip: args.ip as string | undefined,
          installerPassword: args['installer-password'] as string | undefined,
          appPackage: args['app-package'] as string | undefined,
          sourceRoot: args['source-root'] as string | undefined,
          sourceMapRoot: args['source-map-root'] as string | undefined,
          files: args.files as string[] | undefined,
          logs: Boolean(args.logs),
          logOutput: Boolean(args['log-output']),
          applySourceMapToPaths: Boolean(args['applySourceMapToPaths']),
          deployTimeoutMs: args['deploy-timeout-ms'] as number | undefined,
          logConnectTimeoutMs: args['log-connect-timeout-ms'] as number | undefined,
          deleteInstalledChannel: Boolean(args['delete-installed-channel']),
          dotenv: true,
        });
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('❌ Deploy failed\n');
        console.error(msg);
        process.exit(1);
      }
    }
  )
  .command(
    'mcp:start',
    'Start the Hosanna MCP server for AI agent debugging',
    yargs => yargs
      .option('managementPort', { type: 'number', description: 'Management server port', default: 59150 })
      .option('managementHost', { type: 'string', description: 'Management server host', default: 'localhost' })
      .option('extensionPort', {
        type: 'number',
        description: 'Debugger extension WebSocket port (must match hst debugger:start)',
        default: 59153,
      }),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }

      const { startMcpServer } = await import('./support-tools/mcp-server/index.js');
      await startMcpServer({
        managementPort: args.managementPort as number,
        managementHost: args.managementHost as string,
        extensionPort: args.extensionPort as number,
      });
    }
  )
  .command(
    'mcp:stop',
    'Stop the Hosanna MCP server (reads PID from the same lock file as mcp:start).',
    yargs =>
      yargs
        .option('managementPort', {
          type: 'number',
          description: 'Must match the running instance (same as mcp:start)',
          default: parseInt(process.env.HOSANNA_MANAGEMENT_PORT ?? '59150', 10),
        })
        .option('force', {
          type: 'boolean',
          description: 'Send SIGKILL immediately instead of SIGTERM first',
          default: false,
        }),
    async args => {
      const { stopMcpByLock } = await import('./support-tools/mcp-server/instance-lock.js');
      try {
        const result = await stopMcpByLock({
          managementPort: args.managementPort as number,
          force: Boolean(args.force),
        });
        switch (result.status) {
          case 'no_lock':
            console.log(
              'hosanna-mcp: Nothing to stop (no lock file for this management port). Is it running, or use --managementPort?'
            );
            process.exit(0);
            return;
          case 'stale_lock_removed':
            console.log(`hosanna-mcp: Removed stale lock (${result.reason}).`);
            process.exit(0);
            return;
          case 'stopped':
            console.log(`hosanna-mcp: Stopped (PID ${result.pid}).`);
            process.exit(0);
            return;
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`hosanna-mcp: ${msg}`);
        process.exit(1);
      }
    }
  )
  .command(
    'dev:start',
    'Run dev processes: vite, generator watch, and optional debugger',
    yargs => yargs
      .option('vitePort', { type: 'number', description: 'Port for Vite dev server', default: 5173 })
      .option('webAppPort', { type: 'number', description: 'Port for web app client', default: 59151 })
      .option('deviceAppPort', { type: 'number', description: 'Port for device app client', default: 59152 })
      .option('extensionPort', { type: 'number', description: 'Port for extension client', default: 59153 })
      .option('defaultClientType', { type: 'string', choices: ['web', 'device'] as const, default: 'web', description: 'Default target client for extension messages' })
      .option('vite-config', { type: 'string', description: 'Project-relative Vite config selecting the Web DOM host composition' })
      .option('appName', { type: 'string', description: 'App name for multi-app debugger (e.g. FanDuel). Shown in the extension and used when registering with assign-port. Exposed as VITE_HOSANNA_APP_NAME.' }),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
        process.env.HOSANNA_UPDATER_VERBOSE = '1';
      }
      const { runDevProcesses } = await import('./support-tools/dev-runner.js');
      runDevProcesses({
        vitePort: args.vitePort as number,
        webAppPort: args.webAppPort as number,
        deviceAppPort: args.deviceAppPort as number,
        extensionPort: args.extensionPort as number,
        defaultClientType: (args.defaultClientType as 'web' | 'device') || 'web',
        viteConfig: args['vite-config'] as string | undefined,
        appName: args.appName as string | undefined,
      });
    }
  )
  .command(
    'rasp:export <captureId> <name>',
    'Convert a saved RASP input capture into a Roku Automation Scripting Platform (RASP) ' +
    'YAML script suitable for Roku certification testing. Output goes to ' +
    'rasp-scripts/<name>.rasp in the current project by default.',
    yargs => yargs
      .positional('captureId', {
        type: 'string',
        demandOption: true,
        describe: 'ID of the saved capture (filename without .json), e.g. "signin_1736888000000"',
      })
      .positional('name', {
        type: 'string',
        demandOption: true,
        describe: 'Script name used as the output filename, e.g. "login", "logout", "purchase"',
      })
      .option('out', {
        type: 'string',
        alias: 'o',
        describe: 'Override the output path. Default: rasp-scripts/<name>.rasp next to the capture directory.',
      })
      .option('channel-name', {
        type: 'string',
        describe: 'Channel name for the launch step (overrides capture.debugContext.channel.name).',
      })
      .option('channel-mode', {
        type: 'string',
        default: 'dev',
        describe: 'Channel mode — "dev" for sideloaded apps, otherwise the published channel id.',
      })
      .option('content-id', {
        type: 'string',
        describe: 'Optional content_id passed to the launch step (deep-link target).',
      })
      .option('media-type', {
        type: 'string',
        describe: 'Optional media_type for the launch step (e.g. "movie", "episode").',
      })
      .option('default-keypress-wait', {
        type: 'number',
        default: 2,
        describe: 'RASP default_keypress_wait parameter, in seconds.',
      })
      .option('initial-pause', {
        type: 'number',
        default: 3,
        describe: 'Pause (seconds) emitted right after the launch step.',
      })
      .option('pause-threshold-ms', {
        type: 'number',
        default: 1500,
        describe: 'Inter-step gap (ms) above which an auto-pause is inserted.',
      })
      .option('auto-pauses', {
        type: 'boolean',
        default: true,
        describe: 'Auto-insert pauses from inter-step timestamp gaps. Use --no-auto-pauses to disable.',
      })
      .option('auto-verify-focus', {
        type: 'boolean',
        default: false,
        describe: 'Emit verify_element_focused_by_tag (or _label) after each press for cert-style verbose RASP.',
      })
      .option('auto-detect-credentials', {
        type: 'boolean',
        default: true,
        describe: 'Auto-map email/login/password fields to script-login/script-password. Use --no-auto-detect-credentials to disable.',
      })
      .option('text-field', {
        type: 'array',
        string: true,
        describe: 'Explicit text-field mapping in <viewId>=<value> form. Repeatable. ' +
                  'Use script-login / script-password for cert placeholders, or any literal string. ' +
                  'Wins over auto-detection.',
      })
      .option('useWithRfi', {
        type: 'boolean',
        default: true,
        describe: 'Master gate for credential auto-injection. When true (default), the exporter ' +
                  'watches for OK presses landing on a TextInputView classified as email or password ' +
                  '(via inputType / secureMode or field id) and injects the matching half of the RFI credential flow. ' +
                  'Use --no-useWithRfi to disable injection entirely (capture flows through verbatim).',
      })
      .option('login-text', {
        type: 'string',
        describe: 'Substituted for the LOGIN token inside the credential flow. ' +
                  'Defaults to the Roku cert runtime variable "script-login" if omitted.',
      })
      .option('password-text', {
        type: 'string',
        describe: 'Substituted for the PASSWORD token inside the credential flow. ' +
                  'Defaults to the Roku cert runtime variable "script-password" if omitted.',
      })
      .option('credential-flow', {
        type: 'string',
        describe: 'Optional path to a combined RASP YAML fragment overriding the default credential ' +
                  'flow. Auto-split at the text:PASSWORD op into email and password halves. Default ' +
                  'flow: down,ok,ok,LOGIN,down*4,ok,ok,PASSWORD,down*4,ok,ok. Only consulted when ' +
                  '--useWithRfi is true.',
      })
      .option('print', {
        type: 'boolean',
        default: false,
        describe: 'Print the YAML to stdout instead of (in addition to) writing to disk.',
      })
      .example('$0 rasp:export signin_1736888000000 login', 'Export to rasp-scripts/login.rasp')
      .example('$0 rasp:export signin_1736888000000 login --channel-name "My Channel" --content-id abc123', 'Override launch params')
      .example('$0 rasp:export signin_1736888000000 login --text-field emailField=script-login --text-field passwordField=script-password', 'Explicit credential mapping')
      .example('$0 rasp:export signin_1736888000000 login --login-text user@example.com --password-text MyPass1!', 'Default credential flow with custom text')
      .example('$0 rasp:export signin_1736888000000 login --credential-flow ./flow.rasp --login-text U --password-text P', 'Override flow via YAML file'),
    async args => {
      if (args.verbose) {
        process.env.HOSANNA_VERBOSE = '1';
      }
      const path = await import('path');
      const fs = await import('fs');
      const { getRaspCapturesDir } = await import('./support-tools/mcp-server/rasp-input-capture.js');
      const { exportRaspFromCapture, validateRaspYaml } = await import('./support-tools/mcp-server/rasp-exporter.js');
      type RaspOp = import('./support-tools/mcp-server/rasp-exporter.js').RaspOp;

      // Parses a minimal RASP YAML fragment containing only `- press: <key>` and
      // `- text: <value>` ops (with `LOGIN` / `PASSWORD` reserved tokens). Comments
      // (#…) and blank lines are allowed. Anything else throws.
      const parseCredentialFlowFile = (filePath: string): RaspOp[] => {
        const content = fs.readFileSync(filePath, 'utf-8');
        const ops: RaspOp[] = [];
        let lineNum = 0;
        for (const rawLine of content.split('\n')) {
          lineNum++;
          const line = rawLine.replace(/#.*$/, '').trim();
          if (!line) continue;
          const m = line.match(/^-\s*(press|text):\s*(.+)$/);
          if (!m) {
            console.error(`Invalid --credential-flow line ${lineNum} in ${filePath}: ${rawLine}`);
            process.exit(1);
          }
          const kind = m[1] as 'press' | 'text';
          const value = m[2].trim().replace(/^["']|["']$/g, '');
          if (kind === 'press') ops.push({ kind: 'press', key: value });
          else                  ops.push({ kind: 'text',  text: value });
        }
        return ops;
      };

      const captureId = args.captureId as string;
      const scriptName = (args.name as string).replace(/[^a-zA-Z0-9_-]/g, '_');
      const capturesDir = getRaspCapturesDir();
      const capturePath = path.join(capturesDir, `${captureId}.json`);
      let capture;
      try {
        capture = JSON.parse(fs.readFileSync(capturePath, 'utf-8'));
      } catch {
        console.error(`RASP capture "${captureId}" not found in ${capturesDir}.`);
        process.exit(1);
      }

      // Parse repeatable --text-field flags into a map.
      const textFields: Record<string, string> = {};
      const tfArgs = (args['text-field'] as string[] | undefined) ?? [];
      for (const tf of tfArgs) {
        const eq = tf.indexOf('=');
        if (eq <= 0) {
          console.error(`Invalid --text-field "${tf}" (expected <viewId>=<value>).`);
          process.exit(1);
        }
        textFields[tf.slice(0, eq)] = tf.slice(eq + 1);
      }

      const credentialFlowPath = args.credentialFlow as string | undefined;
      const credentialFlow = credentialFlowPath
        ? parseCredentialFlowFile(credentialFlowPath)
        : undefined;

      const result = exportRaspFromCapture(capture, {
        channelName: args.channelName as string | undefined,
        channelMode: args.channelMode as string | undefined,
        contentId: args.contentId as string | undefined,
        launchMediaType: args.mediaType as string | undefined,
        defaultKeypressWait: args.defaultKeypressWait as number,
        initialPause: args.initialPause as number,
        autoPauses: args.autoPauses as boolean,
        pauseThresholdMs: args.pauseThresholdMs as number,
        autoVerifyFocus: args.autoVerifyFocus as boolean,
        autoDetectCredentials: args.autoDetectCredentials as boolean,
        textFields: Object.keys(textFields).length > 0 ? textFields : undefined,
        useWithRfi: args.useWithRfi as boolean,
        loginText: args.loginText as string | undefined,
        passwordText: args.passwordText as string | undefined,
        credentialFlow,
      });

      const raspScriptsDir = path.join(process.cwd(), 'rasp-scripts');
      const outPath = (args.out as string | undefined)
        ?? path.join(raspScriptsDir, `${scriptName}.rasp`);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, result.yaml, 'utf-8');

      if (args.print) {
        process.stdout.write(result.yaml);
      }
      console.error(`✅ Wrote ${outPath}`);
      console.error(
        `   ${result.stats.capturedSteps} captured steps → ${result.stats.raspOps} RASP ops` +
        ` (auto-pauses: ${result.stats.autoPausesInserted}, text injections: ${result.stats.textInjections}` +
        `, keyboard steps dropped: ${result.stats.keyboardStepsDropped}, verify ops: ${result.stats.verifyOpsEmitted})`
      );
      for (const d of result.rfiDetections) {
        const icon = d.type === 'login' ? '📧' : '🔑';
        const label = d.type === 'login' ? 'Email/login' : 'Password';
        const after = d.afterKeys.map(k => `press: ${k}`).join(', ');
        console.error(`   ${icon} ${label} field detected (${d.sourceViewId || 'unknown'}) → text: ${d.textEmitted}, ${after}`);
      }
      for (const w of result.warnings) {
        console.error(`   ⚠  ${w}`);
      }
      const validation = validateRaspYaml(result.yaml);
      for (const w of validation.warnings) console.error(`   ⚠  ${w}`);
      for (const e of validation.errors) console.error(`   ✖  ${e}`);
      if (!validation.valid) {
        console.error(`   Script has validation errors — review before submitting to Roku cert.`);
        process.exitCode = 1;
      }
    }
  )
  .command(
    'rasp:capture <name>',
    'Record a UI session and export it directly to a RASP script in one step. ' +
    'Navigate the app, press Ctrl+C to stop — the capture is saved and the RASP script is written automatically.',
    yargs => yargs
      .positional('name', {
        type: 'string',
        demandOption: true,
        describe: 'Script name used as the output filename, e.g. "login", "logout", "purchase"',
      })
      .option('channel-name', {
        type: 'string',
        describe: 'Channel name for the RASP launch step.',
      })
      .option('channel-mode', {
        type: 'string',
        default: 'dev',
        describe: 'Channel mode — "dev" for sideloaded apps, otherwise the published channel id.',
      })
      .option('content-id', {
        type: 'string',
        describe: 'Optional content_id for the RASP launch step (deep-link target).',
      })
      .option('media-type', {
        type: 'string',
        describe: 'Optional media_type for the launch step (e.g. "movie", "episode").',
      })
      .option('default-keypress-wait', {
        type: 'number',
        default: 2,
        describe: 'RASP default_keypress_wait in seconds.',
      })
      .option('initial-pause', {
        type: 'number',
        default: 3,
        describe: 'Pause (seconds) emitted right after the launch step.',
      })
      .option('text-field', {
        type: 'array',
        string: true,
        describe: 'Explicit text-field mapping in <viewId>=<value> form. Repeatable.',
      })
      .option('auto-detect-credentials', {
        type: 'boolean',
        default: true,
        describe: 'Auto-map email/login/password fields to script-login/script-password. Use --no-auto-detect-credentials to disable.',
      })
      .option('useWithRfi', {
        type: 'boolean',
        default: true,
        describe: 'Master gate for credential auto-injection. When true (default), inject the ' +
                  'credential flow when an OK lands on a TextInputView classified as email or password ' +
                  '(via inputType / secureMode or field id). Use --no-useWithRfi to disable insertion entirely.',
      })
      .option('login-text', {
        type: 'string',
        describe: 'Substituted for the LOGIN token inside the credential flow. ' +
                  'Defaults to "script-login" (Roku cert runtime variable) if omitted.',
      })
      .option('password-text', {
        type: 'string',
        describe: 'Substituted for the PASSWORD token inside the credential flow. ' +
                  'Defaults to "script-password" if omitted.',
      })
      .option('credential-flow', {
        type: 'string',
        describe: 'Optional path to a combined RASP YAML fragment overriding the default credential ' +
                  'flow. Auto-split at text:PASSWORD into email and password halves. Only consulted ' +
                  'when --useWithRfi is true.',
      })
      .option('appId', {
        type: 'string',
        describe: 'Target app ID (defaults to first connected app).',
      })
      .option('managementPort', { type: 'number', default: 59150, describe: 'Debug proxy management port.' })
      .option('managementHost', { type: 'string', default: 'localhost', describe: 'Debug proxy host.' })
      .option('extensionPort', { type: 'number', default: 59153, describe: 'Debug proxy extension WebSocket port.' })
      .option('roku-ip', { type: 'string', describe: 'Roku device IP for screenshots (env: HOSANNA_ROKU_DEVICE_IP).' })
      .option('roku-password', { type: 'string', describe: 'Roku dev password (env: HOSANNA_ROKU_DEV_PASSWORD).' })
      .option('out', {
        type: 'string',
        alias: 'o',
        describe: 'Override the output .rasp path. Default: rasp-scripts/<name>.rasp.',
      })
      .option('print', {
        type: 'boolean',
        default: false,
        describe: 'Print the YAML to stdout after writing.',
      })
      .option('keep-capture', {
        type: 'boolean',
        default: false,
        describe: 'Keep the temporary RASP capture JSON/screenshots after the script is written.',
      })
      .example('$0 rasp:capture login --channel-name "Client2"', 'Record and export to rasp-scripts/login.rasp')
      .example('$0 rasp:capture login --channel-name "Client2" --login-text "user@example.com" --password-text "MyPass1!"', 'Default credential flow with custom text')
      .example('$0 rasp:capture login --channel-name "Client2" --credential-flow ./flow.rasp --login-text U --password-text P', 'Override flow via YAML file'),
    async args => {
      const path = await import('path');
      const fs = await import('fs');
      const { cleanupRaspCaptureArtifacts, runRaspCapture } = await import('./support-tools/mcp-server/rasp-capture.js');
      const { getRaspCapturesDir } = await import('./support-tools/mcp-server/rasp-input-capture.js');
      const { exportRaspFromCapture, validateRaspYaml } = await import('./support-tools/mcp-server/rasp-exporter.js');
      type RaspOp = import('./support-tools/mcp-server/rasp-exporter.js').RaspOp;

      const scriptName = (args.name as string).replace(/[^a-zA-Z0-9_-]/g, '_');
      const raspScriptsDir = path.join(process.cwd(), 'rasp-scripts');
      const outPath = (args.out as string | undefined) ?? path.join(raspScriptsDir, `${scriptName}.rasp`);
      const capturesDir = getRaspCapturesDir();

      const textFields: Record<string, string> = {};
      const tfArgs = (args['text-field'] as string[] | undefined) ?? [];
      for (const tf of tfArgs) {
        const eq = tf.indexOf('=');
        if (eq <= 0) { console.error(`Invalid --text-field "${tf}" (expected <viewId>=<value>).`); process.exit(1); }
        textFields[tf.slice(0, eq)] = tf.slice(eq + 1);
      }

      const parseCredentialFlowFile = (filePath: string): RaspOp[] => {
        const content = fs.readFileSync(filePath, 'utf-8');
        const ops: RaspOp[] = [];
        let lineNum = 0;
        for (const rawLine of content.split('\n')) {
          lineNum++;
          const line = rawLine.replace(/#.*$/, '').trim();
          if (!line) continue;
          const m = line.match(/^-\s*(press|text):\s*(.+)$/);
          if (!m) {
            console.error(`Invalid --credential-flow line ${lineNum} in ${filePath}: ${rawLine}`);
            process.exit(1);
          }
          const kind = m[1] as 'press' | 'text';
          const value = m[2].trim().replace(/^["']|["']$/g, '');
          if (kind === 'press') ops.push({ kind: 'press', key: value });
          else                  ops.push({ kind: 'text',  text: value });
        }
        return ops;
      };

      const credentialFlowPath = args.credentialFlow as string | undefined;
      const credentialFlow = credentialFlowPath
        ? parseCredentialFlowFile(credentialFlowPath)
        : undefined;

      await runRaspCapture({
        name: args.name as string,
        appId: args.appId as string | undefined,
        managementPort: args.managementPort as number,
        managementHost: args.managementHost as string,
        extensionPort: args.extensionPort as number,
        rokuIp: args.rokuIp as string | undefined,
        rokuPassword: args.rokuPassword as string | undefined,
        onSaved: async (captureId, capture) => {
          const result = exportRaspFromCapture(capture, {
            channelName: args.channelName as string | undefined,
            channelMode: args.channelMode as string | undefined,
            contentId: args.contentId as string | undefined,
            launchMediaType: args.mediaType as string | undefined,
            defaultKeypressWait: args.defaultKeypressWait as number,
            initialPause: args.initialPause as number,
            autoDetectCredentials: args.autoDetectCredentials as boolean,
            textFields: Object.keys(textFields).length > 0 ? textFields : undefined,
            useWithRfi: args.useWithRfi as boolean,
            loginText: args.loginText as string | undefined,
            passwordText: args.passwordText as string | undefined,
            credentialFlow,
          });

          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(outPath, result.yaml, 'utf-8');

          if (args.print) process.stdout.write(result.yaml);

          console.log(`✅ RASP script written: ${outPath}`);
          console.log(
            `   ${result.stats.capturedSteps} steps → ${result.stats.raspOps} RASP ops` +
            ` (pauses: ${result.stats.autoPausesInserted}, text injections: ${result.stats.textInjections})`
          );
          for (const d of result.rfiDetections) {
            const icon = d.type === 'login' ? '📧' : '🔑';
            const label = d.type === 'login' ? 'Email/login' : 'Password';
            const after = d.afterKeys.map(k => `press: ${k}`).join(', ');
            console.log(`   ${icon} ${label} field detected (${d.sourceViewId || 'unknown'}) → text: ${d.textEmitted}, ${after}`);
          }
          for (const w of result.warnings) console.error(`   ⚠  ${w}`);
          const validation = validateRaspYaml(result.yaml);
          for (const w of validation.warnings) console.error(`   ⚠  ${w}`);
          for (const e of validation.errors) console.error(`   ✖  ${e}`);
          if (!validation.valid) {
            console.error(`   Script has validation errors — review before submitting to Roku cert.`);
            process.exitCode = 1;
          }
          if (!args.keepCapture) {
            try {
              const cleanup = cleanupRaspCaptureArtifacts(capturesDir, captureId);
              if (cleanup.jsonDeleted || cleanup.artifactDirDeleted) {
                console.log(`🧹 Cleaned up temporary capture: ${captureId}`);
              }
            } catch (err) {
              console.warn(
                `⚠  RASP script was written, but temporary capture cleanup failed: ${err instanceof Error ? err.message : String(err)}`
              );
            }
          }
        },
      });
    }
  )
  .command(
    'rasp:validate <file>',
    'Validate a RASP YAML script against the Roku Automation Scripting Platform grammar. ' +
    'Checks op types, key names, required fields, and value formats without a device or network connection. ' +
    'Exits 0 on success, 1 on validation errors.\n\n' +
    'Validates:\n' +
    '  • params: rasp_version present, default_keypress_wait is a positive number\n' +
    '  • press: key must be one of: up, down, left, right, ok, back, home, play, reverse, forward, repeat, info, search, options\n' +
    '  • text: value must be non-empty (use script-login / script-password for cert credentials)\n' +
    '  • pause: value must be a positive number (seconds)\n' +
    '  • launch: channel_name required\n' +
    '  • verify_*: value and field format checks',
    yargs => yargs
      .positional('file', {
        type: 'string',
        demandOption: true,
        describe: 'Path to the .rasp YAML file to validate.',
      })
      .example('$0 rasp:validate signin.rasp', 'Validate a RASP script file'),
    async args => {
      const fs = await import('fs');
      const { validateRaspYaml } = await import('./support-tools/mcp-server/rasp-exporter.js');

      const filePath = args.file as string;
      let yaml: string;
      try {
        yaml = fs.readFileSync(filePath, 'utf-8');
      } catch {
        console.error(`Cannot read file: ${filePath}`);
        process.exit(1);
      }

      const result = validateRaspYaml(yaml);

      for (const w of result.warnings) console.error(`⚠  ${w}`);
      for (const e of result.errors) console.error(`✖  ${e}`);

      if (result.valid) {
        console.error(`✅ Valid RASP script${result.warnings.length > 0 ? ` (${result.warnings.length} warning${result.warnings.length > 1 ? 's' : ''})` : ''}`);
        process.exit(0);
      } else {
        console.error(`\n✖  ${result.errors.length} error${result.errors.length > 1 ? 's' : ''} — script is not valid RASP`);
        process.exit(1);
      }
    }
  )

  // ---------------------------------------------------------------------------
  // rasp:run — execute a RASP script against the connected web/device app
  // ---------------------------------------------------------------------------
  .command(
    'rasp:run <file>',
    'Execute a RASP script against the connected Hosanna app. Sends keypresses via the debug proxy, ' +
    'pauses between steps, and captures focus snapshots so you can verify navigation matches expectations.\n\n' +
    'Text steps (script-login, script-password) pause and wait for you to type manually in the browser.\n' +
    'Launch steps are skipped — the app must already be running.\n\n' +
    'Press Ctrl+C to abort.',
    yargs => yargs
      .positional('file', {
        type: 'string',
        demandOption: true,
        describe: 'Path to the .rasp YAML file to run.',
      })
      .option('app-id', {
        type: 'string',
        describe: 'App ID to target. Defaults to the first connected app.',
      })
      .option('delay-ms', {
        type: 'number',
        describe: 'Override keypress wait in milliseconds. Defaults to default_keypress_wait from the script params.',
      })
      .option('management-port', { type: 'number', default: 59150 })
      .option('management-host', { type: 'string', default: 'localhost' })
      .option('extension-port', { type: 'number', default: 59153 })
      .option('dry-run', {
        type: 'boolean',
        default: false,
        describe: 'Print each step without sending to the app.',
      })
      .example('$0 rasp:run rasp-scripts/login.rasp', 'Run login script against the connected app')
      .example('$0 rasp:run rasp-scripts/login.rasp --delay-ms 1500', 'Faster keypress wait')
      .example('$0 rasp:run rasp-scripts/login.rasp --dry-run', 'Print steps without driving the app'),
    async args => {
      const fs = await import('fs');
      const readline = await import('readline');
      const { parseRaspScript, validateRaspYaml } = await import('./support-tools/mcp-server/rasp-exporter.js');
      const { HosannaDebuggerClient } = await import('./support-tools/mcp-server/client.js');
      const { RemoteDebugCommand } = await import('./support-tools/mcp-server/types.js');

      const filePath = args.file as string;
      let yaml: string;
      try {
        yaml = fs.readFileSync(filePath, 'utf-8');
      } catch {
        console.error(`Cannot read file: ${filePath}`);
        process.exit(1);
      }

      // Validate first — hard stop on errors.
      const validation = validateRaspYaml(yaml);
      if (!validation.valid) {
        for (const e of validation.errors) console.error(`✖  ${e}`);
        console.error(`\nScript has errors — fix them before running.`);
        process.exit(1);
      }
      for (const w of validation.warnings) console.warn(`⚠  ${w}`);

      const script = parseRaspScript(yaml);
      const delayMs = (args['delay-ms'] as number | undefined) ?? Math.round(script.defaultKeypressWait * 1000);
      const dryRun = args['dry-run'] as boolean;

      const runnable = script.steps.filter(s =>
        s.opType === 'press' || s.opType === 'pause' || s.opType === 'text' ||
        s.opType === 'launch' || s.opType.startsWith('verify_')
      );

      console.log(`\n🎬 ${dryRun ? '[DRY RUN] ' : ''}Running: ${filePath}`);
      console.log(`   ${runnable.length} steps  •  keypress wait: ${delayMs}ms`);
      if (script.channelName) console.log(`   channel: ${script.channelName} (${script.channelMode ?? 'dev'})`);
      console.log('');

      if (dryRun) {
        for (let i = 0; i < runnable.length; i++) {
          const step = runnable[i];
          const val = step.inlineValue || Object.entries(step.fields).map(([k, v]) => `${k}: ${v}`).join(', ');
          console.log(`  ${String(i + 1).padStart(3)}/${runnable.length}  ${step.opType.padEnd(12)}  ${val}`);
        }
        console.log('');
        process.exit(0);
      }

      // Connect to the debug proxy.
      const client = new HosannaDebuggerClient(
        args['management-port'] as number,
        args['management-host'] as string,
        args['extension-port'] as number,
      );
      let appId = args['app-id'] as string | undefined;
      if (!appId) {
        const app = await client.getFirstConnectedApp();
        if (!app) {
          console.error('No connected apps found. Make sure the app and debug proxy are running.');
          client.close();
          process.exit(1);
        }
        appId = app.appId;
        console.log(`Connected to app: ${appId} (${app.appType})\n`);
      }

      // Helper: send a keypress (down then up) and capture focus after.
      async function sendKey(key: string): Promise<string> {
        await client.executeCommand(appId!, RemoteDebugCommand.SendKeyEvent, { key, pressed: true }, 3000);
        await new Promise(r => setTimeout(r, 80));
        await client.executeCommand(appId!, RemoteDebugCommand.SendKeyEvent, { key, pressed: false }, 3000);
        await new Promise(r => setTimeout(r, delayMs));
        try {
          const raw = await client.executeCommand(appId!, RemoteDebugCommand.GetFocusedView, undefined, 3000);
          const p = (raw as { message?: string })?.message;
          const parsed = p ? JSON.parse(p) : raw;
          return (parsed?.id ?? parsed?.name ?? '?') as string;
        } catch {
          return '?';
        }
      }

      // Helper: wait for user to press Enter in the terminal.
      function waitForEnter(prompt: string): Promise<void> {
        return new Promise(resolve => {
          const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
          rl.question(prompt, () => { rl.close(); resolve(); });
        });
      }

      let passed = 0;
      let failed = 0;
      const total = runnable.length;

      for (let i = 0; i < runnable.length; i++) {
        const step = runnable[i];
        const idx = `${String(i + 1).padStart(3)}/${total}`;

        if (step.opType === 'launch') {
          const name = step.fields['channel_name'] ?? step.inlineValue;
          console.log(`${idx}  launch         ${name ?? ''}`);
          console.log(`       ⏭  Skipping launch — app must already be running`);
          continue;
        }

        if (step.opType === 'pause') {
          const secs = Number(step.inlineValue);
          process.stdout.write(`${idx}  pause          ${secs}s  `);
          await new Promise(r => setTimeout(r, secs * 1000));
          process.stdout.write(`✓\n`);
          continue;
        }

        if (step.opType === 'text') {
          const value = step.inlineValue;
          console.log(`${idx}  text           "${value}"`);
          await waitForEnter(`       ⌨  Type "${value}" in the app, then press Enter to continue... `);
          continue;
        }

        if (step.opType === 'press') {
          const key = step.inlineValue;
          process.stdout.write(`${idx}  press          ${key.padEnd(10)} `);
          try {
            const focus = await sendKey(key);
            process.stdout.write(`→ ${focus}\n`);
            passed++;
          } catch (err) {
            process.stdout.write(`✖  error: ${err}\n`);
            failed++;
          }
          continue;
        }

        if (step.opType.startsWith('verify_')) {
          process.stdout.write(`${idx}  ${step.opType.padEnd(14)} `);
          try {
            const raw = await client.executeCommand(appId!, RemoteDebugCommand.GetFocusedView, undefined, 3000);
            const p = (raw as { message?: string })?.message;
            const parsed = p ? JSON.parse(p) : raw;
            const focusId: string = (parsed?.id ?? parsed?.name ?? '') as string;

            if (step.opType === 'verify_element_focused_by_tag') {
              const expected = step.fields['tag'] ?? step.inlineValue;
              const ok = !expected || focusId === expected;
              process.stdout.write(ok ? `✓  focus: ${focusId}\n` : `✖  expected "${expected}", got "${focusId}"\n`);
              if (ok) {
                passed++;
              } else {
                failed++;
              }
            } else if (step.opType === 'verify_focused_element_label') {
              const expected = step.fields['label'] ?? step.inlineValue;
              const ok = !expected || focusId === expected;
              process.stdout.write(ok ? `✓  focus: ${focusId}\n` : `✖  expected "${expected}", got "${focusId}"\n`);
              if (ok) {
                passed++;
              } else {
                failed++;
              }
            } else {
              process.stdout.write(`⏭  ${step.opType} not checked on web\n`);
            }
          } catch {
            process.stdout.write(`⚠  focus check failed\n`);
          }
          continue;
        }
      }

      console.log('');
      console.log(`Done.  ${passed} ✓  ${failed > 0 ? `${failed} ✖` : '0 ✖'}`);

      client.close();
      process.exit(failed > 0 ? 1 : 0);
    }
  )

  .help('help', 'View help information about this tool.')
  .demandCommand(0)
  .strict()
  .parse();

// Note: legacy --env flag removed; use `hst env check`
