import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HosannaTestClient } from './client.js';
import { capabilitiesFor } from './launcher.js';

describe('Roku screenshot capture', () => {
  let cwd: string | undefined;

  afterEach(async () => {
    if (cwd) await fs.rm(cwd, { recursive: true, force: true });
    cwd = undefined;
    vi.restoreAllMocks();
  });

  it('normalizes a JPEG returned by Roku to the requested PNG artifact', async () => {
    cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'hosanna-roku-screenshot-'));
    const client = new HosannaTestClient({
      version: 1,
      testRunId: 'run-1',
      appId: 'dev',
      appName: 'Roku test app',
      platform: 'roku',
      target: 'device',
      managementHost: '127.0.0.1',
      managementPort: 59150,
      extensionPort: 59153,
      rokuIp: '192.0.2.10',
      capabilities: capabilitiesFor('roku', 'device'),
      startedAt: Date.now(),
    }, {
      cwd,
      appName: 'Roku test app',
    });
    const jpeg = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 3,
        background: { r: 120, g: 30, b: 200 },
      },
    }).jpeg().toBuffer();
    let returnedJpegPath: string | undefined;
    const takeScreenshot = vi.fn(async (requestedPath: string) => {
      returnedJpegPath = requestedPath.replace(/\.png$/i, '.jpg');
      await fs.writeFile(returnedJpegPath, jpeg);
      return returnedJpegPath;
    });
    (client as unknown as {
      rokuClient: () => { takeScreenshot: typeof takeScreenshot };
    }).rokuClient = () => ({ takeScreenshot });

    try {
      const screenshotPath = await client.screenshot.capture('rendering', {
        waitForStable: false,
        settleMs: 0,
        minIntervalMs: 0,
      });

      expect(screenshotPath).toBe(path.join(cwd, 'test-results/run-1/roku-device/rendering.png'));
      expect(takeScreenshot).toHaveBeenCalledWith(screenshotPath);
      const png = await fs.readFile(screenshotPath);
      expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      await expect(sharp(screenshotPath).metadata()).resolves.toMatchObject({
        format: 'png',
        width: 2,
        height: 2,
      });
      await expect(fs.access(returnedJpegPath!)).rejects.toThrow();
    } finally {
      await client.close();
    }
  });
});
