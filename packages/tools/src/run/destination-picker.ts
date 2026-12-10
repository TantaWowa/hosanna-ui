import readline from 'readline';
import { loadRunConfig, type RunDestination } from './run-config.js';
import { collectRunTargets, type CollectRunTargetsOptions } from './targets.js';
import type { RunPlatform, RunTarget, RunTargetKind } from './types.js';

export interface ChooseRunDestinationOptions {
  cwd: string;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  lastRun?: RunDestination;
  collectTargets?: (options: { cwd: string; env?: NodeJS.ProcessEnv | Record<string, string | undefined> }) => Promise<RunTarget[]>;
  prompt?: (question: string) => Promise<string>;
  writeLine?: (line: string) => void;
}

const NATIVE_DESTINATION_FILTERS: Array<{ platform: RunPlatform; target: RunTargetKind }> = [
  { platform: 'roku', target: 'device' },
];

export async function chooseRunDestination(options: ChooseRunDestinationOptions): Promise<RunDestination> {
  const lastRun = options.lastRun ?? (options.collectTargets
    ? undefined
    : loadRunConfig({ cwd: options.cwd }).lastRun);
  const collectTargets = options.collectTargets ?? collectAvailableRunDestinations;
  const targets = orderRunDestinations(
    (await collectTargets({ cwd: options.cwd, env: options.env })).filter(isRunnablePickerTarget),
    lastRun,
  );
  if (targets.length === 0) {
    throw new Error('No runnable Hosanna destinations were found.');
  }

  const writeLine = options.writeLine ?? console.info;
  writeLine('Where do you want to run Hosanna?');
  writeLine('');
  targets.forEach((target, index) => writeLine(`  ${index + 1}. ${formatRunDestination(target)}`));
  writeLine('');

  const answer = (await (options.prompt ?? promptUser)('Select [1]: ')).trim();
  const selectedIndex = answer === '' ? 0 : Number(answer) - 1;
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= targets.length) {
    throw new Error(`Invalid run destination selection: ${answer || '(empty)'}`);
  }
  return runDestinationForTarget(targets[selectedIndex]!);
}

export async function collectAvailableRunDestinations(options: {
  cwd: string;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  collectTargets?: (options: CollectRunTargetsOptions) => Promise<RunTarget[]>;
}): Promise<RunTarget[]> {
  const collectTargets = options.collectTargets ?? collectRunTargets;
  const collectOptions = { cwd: options.cwd, env: options.env };
  const requests = [
    collectTargets({ ...collectOptions, target: 'web' }),
    ...NATIVE_DESTINATION_FILTERS.map(filter => collectTargets({
      ...collectOptions,
      ...filter,
    })),
  ];
  const settled = await Promise.allSettled(requests);
  const unique = new Map<string, RunTarget>();
  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    for (const target of result.value) {
      unique.set(runTargetKey(target), target);
    }
  }
  return [...unique.values()];
}

export function orderRunDestinations(targets: RunTarget[], lastRun?: RunDestination): RunTarget[] {
  const collapsed = new Map<string, RunTarget>();
  for (const target of targets) {
    const key = equivalentDestinationKey(target);
    const existing = collapsed.get(key);
    if (!existing || preferEquivalentTarget(target, existing, lastRun)) {
      collapsed.set(key, target);
    }
  }
  return [...collapsed.values()].sort((a, b) => {
    const aLast = lastRun ? runDestinationMatchesTarget(lastRun, a) : false;
    const bLast = lastRun ? runDestinationMatchesTarget(lastRun, b) : false;
    if (aLast !== bLast) return aLast ? -1 : 1;
    const aWeb = a.platform === 'browser' && a.target === 'web';
    const bWeb = b.platform === 'browser' && b.target === 'web';
    if (aWeb !== bWeb) return aWeb ? -1 : 1;
    return runDestinationSortKey(a).localeCompare(runDestinationSortKey(b));
  });
}

export function runDestinationForTarget(target: RunTarget): RunDestination {
  const device = target.target === 'web'
    ? target.model
    : target.id;
  return {
    platform: target.platform,
    target: target.target,
    ...(device ? { device } : {}),
  };
}

export function formatRunDestination(target: RunTarget): string {
  if (target.platform === 'browser' && target.target === 'web') return 'Roku browser emulator';
  const platform = platformLabel(target.platform);
  if (target.target === 'web') return `${target.name} — Web emulator (${platform})`;
  return `${target.name} — Physical device (${platform})`;
}

export function requireLastRunDestination(cwd: string): RunDestination {
  const destination = loadRunConfig({ cwd }).lastRun;
  if (!destination) {
    throw new Error('No previous run destination is remembered yet. Run `hst run` and choose one first.');
  }
  return destination;
}

function isRunnablePickerTarget(target: RunTarget): boolean {
  if (target.target === 'device') return target.online !== false;
  return true;
}

function runDestinationMatchesTarget(destination: RunDestination, target: RunTarget): boolean {
  if (destination.platform !== target.platform || destination.target !== target.target) return false;
  if (!destination.device) return true;
  const targetDevice = target.target === 'web' ? target.model : target.id;
  return targetDevice?.toLowerCase() === destination.device.toLowerCase();
}

function runTargetKey(target: RunTarget): string {
  return `${target.platform}:${target.target}:${target.id}`;
}

function equivalentDestinationKey(target: RunTarget): string {
  return runTargetKey(target);
}

function preferEquivalentTarget(candidate: RunTarget, current: RunTarget, lastRun?: RunDestination): boolean {
  if (lastRun) {
    const candidateIsLast = runDestinationMatchesTarget(lastRun, candidate);
    const currentIsLast = runDestinationMatchesTarget(lastRun, current);
    if (candidateIsLast !== currentIsLast) return candidateIsLast;
  }
  if (Boolean(candidate.online) !== Boolean(current.online)) return Boolean(candidate.online);
  if (Boolean(candidate.isPreferred) !== Boolean(current.isPreferred)) return Boolean(candidate.isPreferred);
  if (Boolean(candidate.isDefault) !== Boolean(current.isDefault)) return Boolean(candidate.isDefault);
  return (candidate.runtime ?? '').localeCompare(current.runtime ?? '', undefined, { numeric: true }) > 0;
}

function runDestinationSortKey(target: RunTarget): string {
  const platformOrder: Record<RunPlatform, number> = { browser: 0, roku: 1 };
  const targetOrder: Record<RunTargetKind, number> = { web: 0, device: 1 };
  return `${platformOrder[target.platform]}:${targetOrder[target.target]}:${target.name.toLowerCase()}`;
}

function platformLabel(_platform: RunPlatform): string { return 'Roku'; }

function promptUser(question: string): Promise<string> {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, answer => {
      rl.close();
      resolve(answer);
    });
  });
}
