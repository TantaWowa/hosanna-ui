import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HosannaTestClient } from './client';
import { capabilitiesFor } from './launcher';

describe('screenshot baseline matching', () => {
  let cwd: string;

  beforeEach(async () => {
    cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'hosanna-screenshot-match-'));
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await fs.rm(cwd, { recursive: true, force: true });
  });

  it('replaces a mismatched baseline and clears stale diff evidence when updates are enabled', async () => {
    vi.stubEnv('HS_UPDATE_SCREENSHOTS', '1');
    const { client, actualPath, baselinePath, diffPath } = await prepareMatch({
      cwd,
      actual: { r: 0, g: 0, b: 255 },
      baseline: { r: 255, g: 0, b: 0 },
    });
    await writePng(diffPath, { r: 255, g: 255, b: 255 });

    const result = await client.screenshot.match('rendering');

    expect(result).toEqual({
      pass: true,
      actualPath,
      baselinePath,
      diffFraction: 0,
    });
    expect(await fs.readFile(baselinePath)).toEqual(await fs.readFile(actualPath));
    await expect(fs.access(diffPath)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('keeps a mismatched baseline unchanged and emits a diff when updates are disabled', async () => {
    vi.stubEnv('HS_UPDATE_SCREENSHOTS', '0');
    const baselineColor = { r: 255, g: 0, b: 0 };
    const { client, baselinePath, diffPath } = await prepareMatch({
      cwd,
      actual: { r: 0, g: 0, b: 255 },
      baseline: baselineColor,
    });

    const result = await client.screenshot.match('rendering');

    expect(result.pass).toBe(false);
    expect(result.diffFraction).toBe(1);
    expect(result.diffPath).toBe(diffPath);
    await expect(fs.access(diffPath)).resolves.toBeUndefined();
    expect(await rgbaAt(baselinePath)).toEqual({ ...baselineColor, alpha: 255 });
  });

  it('does not replace a valid baseline when the captured update is not a readable image', async () => {
    vi.stubEnv('HS_UPDATE_SCREENSHOTS', '1');
    const baselineColor = { r: 255, g: 0, b: 0 };
    const { client, actualPath, baselinePath } = await prepareMatch({
      cwd,
      actual: { r: 0, g: 0, b: 255 },
      baseline: baselineColor,
    });
    await fs.writeFile(actualPath, 'not an image', 'utf8');

    await expect(client.screenshot.match('rendering')).rejects.toThrow();

    expect(await rgbaAt(baselinePath)).toEqual({ ...baselineColor, alpha: 255 });
  });

  it('does not replace a baseline when an update mask has no serializable bounds', async () => {
    vi.stubEnv('HS_UPDATE_SCREENSHOTS', '1');
    const baselineColor = { r: 255, g: 0, b: 0 };
    const { client, baselinePath } = await prepareMatch({
      cwd,
      actual: { r: 0, g: 0, b: 255 },
      baseline: baselineColor,
    });
    const invalidMask = {
      state: vi.fn().mockResolvedValue({ id: 'volatile-clock' }),
    };

    await expect(client.screenshot.match('rendering', {
      masks: [invalidMask as never],
    })).rejects.toThrow(/has no serializable bounds/);

    expect(invalidMask.state).toHaveBeenCalledOnce();
    expect(await rgbaAt(baselinePath)).toEqual({ ...baselineColor, alpha: 255 });
  });
});

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

async function prepareMatch(options: {
  cwd: string;
  actual: RgbColor;
  baseline: RgbColor;
}): Promise<{
  client: HosannaTestClient;
  actualPath: string;
  baselinePath: string;
  diffPath: string;
}> {
  const client = new HosannaTestClient({
    version: 1,
    testRunId: 'run',
    appId: 'app',
    appName: 'app',
    platform: 'web',
    target: 'web',
    managementHost: '127.0.0.1',
    managementPort: 59150,
    extensionPort: 59153,
    capabilities: capabilitiesFor('web', 'web'),
    startedAt: Date.now(),
  }, {
    cwd: options.cwd,
    appName: 'app',
  });
  const actualPath = path.join(options.cwd, 'test-results/run/web-web/actual/rendering.png');
  const baselinePath = path.join(options.cwd, 'integration/__screenshots__/web-web/rendering.png');
  const diffPath = path.join(options.cwd, 'test-results/run/web-web/actual/rendering.diff.png');
  await Promise.all([
    writePng(actualPath, options.actual),
    writePng(baselinePath, options.baseline),
  ]);
  vi.spyOn(client.screenshot, 'capture').mockResolvedValue(actualPath);
  return { client, actualPath, baselinePath, diffPath };
}

async function writePng(outputPath: string, color: RgbColor): Promise<void> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await sharp({
    create: {
      width: 2,
      height: 2,
      channels: 4,
      background: { ...color, alpha: 1 },
    },
  }).png().toFile(outputPath);
}

async function rgbaAt(imagePath: string): Promise<RgbColor & { alpha: number }> {
  const { data } = await sharp(imagePath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { r: data[0], g: data[1], b: data[2], alpha: data[3] };
}
