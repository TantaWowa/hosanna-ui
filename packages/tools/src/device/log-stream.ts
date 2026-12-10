import { execSync } from 'child_process';
import net from 'net';
import type { LineTransform } from './types.js';

export interface TcpLogStreamConnection {
  socket: net.Socket;
  cleanup: () => void;
}

export interface TcpLogStreamOptions {
  lineTransform?: LineTransform;
  connectedMessage?: string;
  closedMessage?: string;
  errorPrefix?: string;
  connectTimeoutMs?: number;
}

const DEFAULT_TCP_CONNECT_TIMEOUT_MS = 10_000;

export function findExistingTcpConnectionPids(host: string, port: number): number[] {
  try {
    const lsofOutput = execSync(
      `lsof -iTCP:${port} -sTCP:ESTABLISHED -n | grep ${host} || true`,
      { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }
    );

    const lines = lsofOutput.trim().split('\n').filter(Boolean);
    const pids = new Set<number>();

    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 2 && parts[1] && /^\d+$/.test(parts[1])) {
        pids.add(Number(parts[1]));
      }
    }

    return Array.from(pids);
  } catch {
    // lsof may be unavailable or return non-zero when no processes match.
    return [];
  }
}

export function killTcpConnectionPids(pids: number[]): void {
  for (const pid of pids) {
    try {
      execSync(`kill -9 ${pid}`, { stdio: 'ignore' });
    } catch {
      // Process may have already terminated.
    }
  }
}

export function killExistingTcpConnections(host: string, port: number): void {
  const pids = findExistingTcpConnectionPids(host, port);
  if (pids.length > 0) {
    console.info(`  - Killing ${pids.length} existing telnet connection(s) to ${host}:${port}...`);
    killTcpConnectionPids(pids);
  }
}

export function startTcpLogOutput(host: string, port: number, options: TcpLogStreamOptions = {}): TcpLogStreamConnection {
  const socket = new net.Socket();
  let connected = false;
  let cleanupCalled = false;
  let lineBuffer = '';
  const connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_TCP_CONNECT_TIMEOUT_MS;

  const cleanup = () => {
    if (cleanupCalled) return;
    cleanupCalled = true;

    try {
      if (connected) {
        socket.end();
      }
      socket.destroy();
    } catch {
      // Ignore errors during cleanup.
    }
  };

  async function processChunk(data: Buffer | string): Promise<void> {
    const str = typeof data === 'string' ? data : data.toString('utf8');
    if (!options.lineTransform) {
      process.stdout.write(str);
      return;
    }

    lineBuffer += str;
    const lines = lineBuffer.split('\n');
    lineBuffer = lines.pop() ?? '';
    for (const line of lines) {
      const out = await options.lineTransform(line);
      process.stdout.write(out + '\n');
    }
  }

  const flushBuffer = async (): Promise<void> => {
    if (lineBuffer && options.lineTransform) {
      const out = await options.lineTransform(lineBuffer);
      process.stdout.write(out + '\n');
      lineBuffer = '';
    } else if (lineBuffer) {
      process.stdout.write(lineBuffer);
      lineBuffer = '';
    }
  };

  socket.on('connect', () => {
    connected = true;
    socket.setTimeout(0);
    console.info(options.connectedMessage ?? `  - Telnet connected to ${host}:${port}`);
  });

  socket.on('data', (data: Buffer) => {
    void processChunk(data);
  });

  socket.on('close', async () => {
    connected = false;
    await flushBuffer();
    if (!cleanupCalled) {
      console.info(options.closedMessage ?? '  - Telnet connection closed');
    }
  });

  socket.on('end', async () => {
    connected = false;
    await flushBuffer();
  });

  socket.on('error', (err: Error) => {
    if (!cleanupCalled && err.message !== 'Socket is closed' && err.message !== 'This socket is closed') {
      console.error(`  - ${options.errorPrefix ?? 'Telnet error'}: ${err.message}`);
    }
  });

  socket.setTimeout(connectTimeoutMs, () => {
    if (connected || cleanupCalled) return;
    console.error(`  - ${options.errorPrefix ?? 'Telnet error'}: Timed out connecting to ${host}:${port} after ${connectTimeoutMs}ms`);
    cleanup();
  });
  socket.connect(port, host);

  return { socket, cleanup };
}
