import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_VIDEO_CAPTURE_TIMEOUT_SECONDS,
  VideoCaptureManager,
  VideoCaptureSession,
  parseAvFoundationDevices,
  resolveVideoCapturePlan,
  type ResolvedVideoCapturePlan,
} from './video-capture.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(temporaryDirectories.splice(0).map(directory =>
    fs.promises.rm(directory, { recursive: true, force: true }),
  ));
});

describe('video capture planning', () => {

  it('parses video and audio devices from ffmpeg AVFoundation output', () => {
    expect(parseAvFoundationDevices(`
[AVFoundation indev @ 0x1] AVFoundation video devices:
[AVFoundation indev @ 0x1] [0] FaceTime Camera
[AVFoundation indev @ 0x1] [1] USB Video
[AVFoundation indev @ 0x1] [2] Capture screen 0
[AVFoundation indev @ 0x1] AVFoundation audio devices:
[AVFoundation indev @ 0x1] [0] MacBook Microphone
[AVFoundation indev @ 0x1] [1] USB Digital Audio
`)).toEqual({
      video: [
        { index: '0', name: 'FaceTime Camera' },
        { index: '1', name: 'USB Video' },
        { index: '2', name: 'Capture screen 0' },
      ],
      audio: [
        { index: '0', name: 'MacBook Microphone' },
        { index: '1', name: 'USB Digital Audio' },
      ],
    });
  });
});

describe('video capture lifecycle', () => {
  it('automatically stops at the configured timeout', async () => {
    vi.useFakeTimers();
    const cwd = temporaryDirectory();
    const outputPath = path.join(cwd, 'timeout.mp4');
    const child = new FakeCaptureProcess(outputPath, false);
    const plan = { ...directPlan(cwd, outputPath), readyDelayMs: undefined, readyPattern: /Recording started/ };
    const session = await VideoCaptureSession.start(plan, {
      spawnProcess: (() => {
        queueMicrotask(() => child.stderr.write('Recording started\n'));
        return child;
      }) as never,
    });

    await vi.advanceTimersByTimeAsync(DEFAULT_VIDEO_CAPTURE_TIMEOUT_SECONDS * 1_000);
    const result = await session.completed;

    expect(result.state).toBe('completed');
    expect(result.stopReason).toBe('timeout');
  });

  it('finalizes video and writes timestamped markers to a manifest', async () => {
    const cwd = temporaryDirectory();
    const outputPath = path.join(cwd, 'demo.mp4');
    const child = new FakeCaptureProcess(outputPath, false);
    const plan = directPlan(cwd, outputPath);
    const session = await VideoCaptureSession.start(plan, {
      spawnProcess: (() => child) as never,
    });

    session.addMarker('details-ready', { screen: 'details' });
    const result = await session.stop();

    expect(result.state).toBe('completed');
    expect(result.stopReason).toBe('requested');
    expect(result.bytesWritten).toBeGreaterThan(0);
    expect(result.markers).toEqual([
      expect.objectContaining({ name: 'details-ready', details: { screen: 'details' } }),
    ]);
    expect(JSON.parse(await fs.promises.readFile(result.manifestPath, 'utf8'))).toEqual(
      expect.objectContaining({ id: session.id, state: 'completed', bytesWritten: result.bytesWritten }),
    );
  });

  it.skipIf(process.platform !== 'darwin')('allows only one active capture per manager', async () => {
    const cwd = temporaryDirectory();
    const children: FakeCaptureProcess[] = [];
    const manager = new VideoCaptureManager({
      spawnProcess: ((command: string, args: readonly string[]) => {
        const child = new FakeCaptureProcess(String(args.at(-1)), true, command);
        children.push(child);
        return child;
      }) as never,
    });
    const first = await manager.start({ platform: 'roku', source: 'avfoundation', videoDevice: 'USB Video', cwd, outputPath: 'first.mp4' });

    await expect(manager.start({ platform: 'roku', source: 'avfoundation', videoDevice: 'USB Video', cwd, outputPath: 'second.mp4' }))
      .rejects.toThrow('already active');
    await first.stop();
    expect(children).toHaveLength(1);
  });
});

class FakeCaptureProcess extends EventEmitter {
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly stdin = new PassThrough();
  readonly pid = 1234;
  readonly spawnfile: string;
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;

  constructor(
    private readonly outputPath: string,
    emitReady: boolean,
    spawnfile = 'fake-capture',
  ) {
    super();
    this.spawnfile = spawnfile;
    if (emitReady) setTimeout(() => this.stderr.write('Output #0\n'), 0);
  }

  kill(signal: NodeJS.Signals): boolean {
    fs.writeFileSync(this.outputPath, 'video-bytes');
    this.signalCode = signal;
    queueMicrotask(() => this.emit('exit', null, signal));
    return true;
  }
}

function directPlan(cwd: string, outputPath: string): ResolvedVideoCapturePlan {
  return {
    platform: 'roku',
    source: 'avfoundation',
    cwd,
    outputPath,
    manifestPath: `${outputPath}.capture.json`,
    timeoutSeconds: 180,
    command: 'fake-capture',
    args: [],
    readyDelayMs: 0,
    env: process.env,
  };
}

function temporaryDirectory(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-capture-test-'));
  temporaryDirectories.push(directory);
  return directory;
}
