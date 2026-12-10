import { execFileSync } from 'child_process';

const PROCESS_EXIT_TIMEOUT_MS = 2_000;
const PORT_RELEASE_TIMEOUT_MS = 5_000;
const POLL_INTERVAL_MS = 50;

export function findTcpPortOwners(port: number): number[] {
  try {
    const output = execFileSync('lsof', [`-tiTCP:${port}`, '-sTCP:LISTEN'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return output
      .split(/\r?\n/)
      .map(line => Number(line.trim()))
      .filter(pid => Number.isInteger(pid) && pid > 0);
  } catch {
    return [];
  }
}

export async function killPortOwners(pids: number[]): Promise<void> {
  for (const pid of new Set(pids)) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // Process may already have exited.
    }
  }
}

export async function terminateProcess(pid: number, timeoutMs = PROCESS_EXIT_TIMEOUT_MS): Promise<void> {
  if (!isProcessLive(pid)) return;
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return;
  }
  if (await waitForCondition(() => !isProcessLive(pid), timeoutMs)) return;
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    return;
  }
  if (!await waitForCondition(() => !isProcessLive(pid), timeoutMs)) {
    throw new Error(`Process ${pid} did not exit after SIGTERM and SIGKILL.`);
  }
}

export async function waitForTcpPortRelease(port: number, timeoutMs = PORT_RELEASE_TIMEOUT_MS): Promise<void> {
  if (await waitForCondition(() => findTcpPortOwners(port).length === 0, timeoutMs)) return;
  throw new Error(`Port ${port} is still in use after waiting ${timeoutMs}ms for the previous session to stop.`);
}

function isProcessLive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForCondition(condition: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() >= deadline) return false;
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return true;
}
