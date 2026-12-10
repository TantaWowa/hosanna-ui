/**
 * Roku Telnet Log Client
 *
 * Connects to Roku's debug console on port 8085 to capture
 * console.log, console.error, stack traces, and other runtime output.
 */

import { Socket } from 'net';

export interface LogEntry {
  timestamp: number;
  type: 'log' | 'error' | 'warn' | 'info' | 'debug' | 'raw';
  message: string;
  source?: string;
}

export class RokuLogClient {
  private socket: Socket | null = null;
  private logBuffer: LogEntry[] = [];
  private maxBufferSize = 5000;
  private isConnected = false;
  private deviceIp: string | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 3;
  private partialLine = '';
  private logListeners = new Set<(entry: LogEntry) => void>();

  /**
   * Connect to Roku device's telnet debug port.
   */
  async connect(deviceIp: string, port = 8085): Promise<void> {
    if (this.isConnected && this.deviceIp === deviceIp) {
      return; // Already connected to this device
    }

    // Close existing connection if any
    this.close();

    this.deviceIp = deviceIp;

    return new Promise((resolve, reject) => {
      this.socket = new Socket();

      const timeout = setTimeout(() => {
        this.socket?.destroy();
        reject(new Error(`Connection timeout to ${deviceIp}:${port}`));
      }, 10000);

      this.socket.connect(port, deviceIp, () => {
        clearTimeout(timeout);
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.addLog('info', `Connected to Roku debug console at ${deviceIp}:${port}`);
        resolve();
      });

      this.socket.on('data', (data: Buffer) => {
        this.processData(data.toString());
      });

      this.socket.on('close', () => {
        this.isConnected = false;
        this.addLog('info', 'Roku debug console disconnected');
      });

      this.socket.on('error', (err: Error) => {
        clearTimeout(timeout);
        this.isConnected = false;
        this.addLog('error', `Socket error: ${err.message}`);
        reject(err);
      });
    });
  }

  /**
   * Process incoming data from telnet connection.
   */
  private processData(data: string): void {
    // Combine with any partial line from previous chunk
    const combined = this.partialLine + data;
    const lines = combined.split(/\r?\n/);

    // Last element might be partial line
    this.partialLine = lines.pop() || '';

    for (const line of lines) {
      if (line.trim()) {
        this.parseLine(line);
      }
    }
  }

  /**
   * Parse a log line and categorize it.
   */
  private parseLine(line: string): void {
    // Detect log type based on content patterns
    let type: LogEntry['type'] = 'raw';
    let source: string | undefined;

    // BrightScript error patterns
    if (line.includes('BRIGHTSCRIPT:') || line.includes('Error:') || line.includes('error:')) {
      type = 'error';
    } else if (line.includes('WARNING:') || line.includes('warning:') || line.includes('WARN:')) {
      type = 'warn';
    } else if (line.includes('console.log') || line.match(/^\[.*\]\s/)) {
      type = 'log';
    } else if (line.includes('console.error')) {
      type = 'error';
    } else if (line.includes('console.info')) {
      type = 'info';
    } else if (line.includes('console.debug')) {
      type = 'debug';
    }

    // Try to extract source file/line info
    const sourceMatch = line.match(/\(([^)]+\.(?:brs|ts|js)):(\d+)\)/i);
    if (sourceMatch) {
      source = `${sourceMatch[1]}:${sourceMatch[2]}`;
    }

    // Stack trace detection
    if (line.match(/^\s*at\s/) || line.match(/^\s*\d+:\s/) || line.includes('Backtrace:')) {
      type = 'error';
    }

    this.addLog(type, line, source);
  }

  /**
   * Add a log entry to the buffer.
   */
  private addLog(type: LogEntry['type'], message: string, source?: string): void {
    const entry: LogEntry = {
      timestamp: Date.now(),
      type,
      message,
      source,
    };
    this.logBuffer.push(entry);
    for (const listener of this.logListeners) {
      try {
        listener(entry);
      } catch {
        // A diagnostics sink must never break the telnet reader.
      }
    }

    // Trim buffer if too large
    if (this.logBuffer.length > this.maxBufferSize) {
      this.logBuffer = this.logBuffer.slice(-this.maxBufferSize);
    }
  }

  /**
   * Get all buffered logs.
   */
  getLogs(): LogEntry[] {
    return [...this.logBuffer];
  }

  /**
   * Get logs filtered by type.
   */
  getLogsByType(type: LogEntry['type']): LogEntry[] {
    return this.logBuffer.filter(log => log.type === type);
  }

  /**
   * Get only error logs (errors, warnings).
   */
  getErrors(): LogEntry[] {
    return this.logBuffer.filter(log => log.type === 'error' || log.type === 'warn');
  }

  /**
   * Get logs since a specific timestamp.
   */
  getLogsSince(timestamp: number): LogEntry[] {
    return this.logBuffer.filter(log => log.timestamp >= timestamp);
  }

  /**
   * Search logs by pattern.
   */
  searchLogs(pattern: string, caseSensitive = false): LogEntry[] {
    const regex = new RegExp(pattern, caseSensitive ? '' : 'i');
    return this.logBuffer.filter(log => regex.test(log.message));
  }

  /**
   * Clear the log buffer.
   */
  clearLogs(): void {
    this.logBuffer = [];
  }

  onLog(listener: (entry: LogEntry) => void): () => void {
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  }

  /**
   * Get connection status.
   */
  getStatus(): { connected: boolean; deviceIp: string | null; logCount: number } {
    return {
      connected: this.isConnected,
      deviceIp: this.deviceIp,
      logCount: this.logBuffer.length,
    };
  }

  /**
   * Send a command to the BrightScript debugger.
   */
  sendCommand(command: string): void {
    if (this.socket && this.isConnected) {
      this.socket.write(command + '\r\n');
    }
  }

  /**
   * Close the connection.
   */
  close(): void {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    this.isConnected = false;
    this.deviceIp = null;
    this.partialLine = '';
  }
}
