import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createHosannaReporter, renderHtml, safeErrorText } from './vitest-reporter.mjs';

describe('safeErrorText', () => {
  it('handles error-like objects that cannot be converted to primitives', () => {
    const hostile = Object.create(null) as { message?: unknown };
    Object.defineProperty(hostile, 'message', {
      get() {
        return Object.create(null);
      },
    });

    expect(safeErrorText(hostile)).toBe('{}');
  });

  it('preserves normal error messages', () => {
    expect(safeErrorText(new Error('broken'))).toBe('broken');
  });
});

describe('Hosanna HTML report video', () => {
  it('embeds and links the complete WebM run recording', () => {
    const html = renderHtml({
      title: 'App tests',
      reason: 'passed',
      finishedAt: 1,
      summary: {
        total: 0,
        passed: 0,
        failed: 0,
        skipped: 0,
        durationMs: 0,
        proofs: 0,
        videos: 1,
      },
      video: {
        path: 'web-web/run.webm',
        mimeType: 'video/webm',
      },
      tests: [],
    });

    expect(html).toContain('<video controls preload="metadata">');
    expect(html).toContain('src="web-web/run.webm"');
    expect(html).toContain('Open the recording directly');
  });

  it('embeds target MP4 recordings', () => {
    const html = renderHtml({
      title: 'App tests',
      reason: 'passed',
      finishedAt: 1,
      summary: { total: 0, passed: 0, failed: 0, skipped: 0, durationMs: 0, proofs: 0, videos: 1 },
      video: { path: 'roku-device/run.mp4', mimeType: 'video/mp4' },
      tests: [],
    });
    expect(html).toContain('src="roku-device/run.mp4"');
    expect(html).toContain('type="video/mp4"');
    expect(html).toContain('Complete recorded run');
  });
});

describe('Hosanna report run ownership', () => {
  it('removes a completed run pointer and preserves its report on a later failed launch', async () => {
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'hosanna-reporter-'));
    const artifactRoot = path.join(cwd, 'test-results');
    const runDirectory = path.join(artifactRoot, 'run-1');
    await fs.mkdir(runDirectory, { recursive: true });
    await Promise.all([
      fs.writeFile(path.join(artifactRoot, 'current-run.json'), JSON.stringify({ testRunId: 'run-1' })),
      fs.writeFile(path.join(runDirectory, 'run.json'), JSON.stringify({ startedAt: 1 })),
    ]);
    const reporter = createHosannaReporter({ cwd, appName: 'sample' });

    await reporter.onTestRunEnd?.([], [], 'passed');
    const completedReport = await fs.readFile(path.join(runDirectory, 'report.json'), 'utf8');
    await expect(fs.access(path.join(artifactRoot, 'current-run.json'))).rejects.toThrow();

    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await reporter.onTestRunEnd?.([], [], 'failed');
    expect(await fs.readFile(path.join(runDirectory, 'report.json'), 'utf8')).toBe(completedReport);
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('preserving prior reports'));
    warning.mockRestore();
    await fs.rm(cwd, { recursive: true, force: true });
  });
});
