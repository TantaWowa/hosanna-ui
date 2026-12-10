import { spawn } from 'node:child_process';

export class ParallelCommandError extends Error {
  constructor(lane, exitCode, signal) {
    super(`Parallel validation lane "${lane}" failed with ${exitCode === null ? `signal ${signal ?? 'unknown'}` : `exit code ${exitCode}`}.`);
    this.name = 'ParallelCommandError';
    this.lane = lane;
    this.exitCode = exitCode;
    this.signal = signal;
  }
}

export function runParallelCommands(commands, options = {}) {
  if (!Array.isArray(commands) || commands.length === 0) {
    throw new Error('At least one parallel command is required.');
  }
  const logger = options.logger ?? (message => console.info(message));
  const forceKillAfterMs = options.forceKillAfterMs ?? 3000;
  const startedAt = Date.now();
  const children = new Map();
  const results = [];
  let failure;
  let settledCount = 0;

  return new Promise((resolve, reject) => {
    const cancelSiblings = failedName => {
      for (const [name, child] of children) {
        if (name === failedName || child.exitCode !== null || child.signalCode !== null) continue;
        terminateProcessGroup(child, 'SIGTERM');
        const timer = setTimeout(() => terminateProcessGroup(child, 'SIGKILL'), forceKillAfterMs);
        timer.unref?.();
        child.once('exit', () => clearTimeout(timer));
      }
    };
    const onParentSignal = signal => {
      if (!failure) failure = new ParallelCommandError('supervisor', null, signal);
      cancelSiblings('');
    };
    const finish = () => {
      settledCount += 1;
      if (settledCount !== commands.length) return;
      process.off('SIGINT', onSigint);
      process.off('SIGTERM', onSigterm);
      logger(`[parallel] finished in ${formatDuration(Date.now() - startedAt)}`);
      if (failure) reject(failure);
      else resolve(results);
    };
    const onSigint = () => onParentSignal('SIGINT');
    const onSigterm = () => onParentSignal('SIGTERM');
    process.once('SIGINT', onSigint);
    process.once('SIGTERM', onSigterm);

    for (const lane of commands) {
      const laneStartedAt = Date.now();
      logger(`[${lane.name}] started`);
      const child = spawn(lane.command, lane.args ?? [], {
        cwd: lane.cwd,
        env: { ...process.env, ...(lane.env ?? {}) },
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
        detached: process.platform !== 'win32',
      });
      children.set(lane.name, child);
      pipeWithPrefix(child.stdout, lane.name, logger);
      pipeWithPrefix(child.stderr, lane.name, logger);
      let exited = false;
      child.once('error', error => {
        if (exited) return;
        exited = true;
        logger(`[${lane.name}] spawn failed: ${error.message}`);
        if (!failure) {
          failure = new ParallelCommandError(lane.name, null, 'spawn-error');
          cancelSiblings(lane.name);
        }
        results.push({ name: lane.name, exitCode: null, signal: 'spawn-error', durationMs: Date.now() - laneStartedAt });
        finish();
      });
      child.once('exit', (exitCode, signal) => {
        if (exited) return;
        exited = true;
        const durationMs = Date.now() - laneStartedAt;
        results.push({ name: lane.name, exitCode, signal, durationMs });
        logger(`[${lane.name}] ${exitCode === 0 ? 'passed' : `stopped (${exitCode ?? signal ?? 'unknown'})`} in ${formatDuration(durationMs)}`);
        if (exitCode !== 0 && !failure) {
          failure = new ParallelCommandError(lane.name, exitCode, signal);
          cancelSiblings(lane.name);
        }
        finish();
      });
    }
  });
}

function terminateProcessGroup(child, signal) {
  if (!child.pid) return;
  try {
    if (process.platform !== 'win32') process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch {
    child.kill(signal);
  }
}

function pipeWithPrefix(stream, name, logger) {
  if (!stream) return;
  let pending = '';
  stream.setEncoding('utf8');
  stream.on('data', chunk => {
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? '';
    for (const line of lines) if (line) logger(`[${name}] ${line}`);
  });
  stream.on('end', () => {
    if (pending) logger(`[${name}] ${pending}`);
  });
}

function formatDuration(durationMs) {
  return `${(durationMs / 1000).toFixed(2)}s`;
}
