import fs from 'node:fs/promises';
import path from 'node:path';
import type { Reporter } from 'vitest/reporters';
import type { HosannaProofRecord, HosannaTestConfig, SecretDefinitions } from './types.js';

interface ReportTest {
  id: string;
  file: string;
  name: string;
  fullName: string;
  state: 'passed' | 'failed' | 'skipped' | 'pending';
  durationMs: number;
  errors: string[];
  proofs: HosannaProofRecord[];
}

interface ReportVideo {
  path: string;
  mimeType: 'video/webm' | 'video/mp4' | 'video/quicktime';
}

export function createHosannaReporter<
  TSecrets extends SecretDefinitions = SecretDefinitions,
  TServices extends Record<string, unknown> = Record<string, unknown>,
>(config: HosannaTestConfig<TSecrets, TServices>): Reporter {
  const results = new Map<string, Omit<ReportTest, 'proofs'>>();

  return {
    onTestCaseResult(testCase) {
      const result = testCase.result();
      results.set(testCase.id, {
        id: testCase.id,
        file: path.relative(config.cwd, testCase.module.moduleId),
        name: testCase.name,
        fullName: testCase.fullName,
        state: result.state,
        durationMs: testCase.diagnostic()?.duration ?? 0,
        errors: (result.errors ?? []).map(error => safeErrorText(error)),
      });
    },

    async onTestRunEnd(_testModules, unhandledErrors, reason) {
      const artifactRoot = path.resolve(config.cwd, config.artifactDirectory ?? 'test-results');
      const currentPath = path.join(artifactRoot, 'current-run.json');
      const current = await readCurrentRun(currentPath);
      if (!current) {
        console.warn('[hosanna-test] No active run descriptor; preserving prior reports.');
        return;
      }
      const runDirectory = path.join(artifactRoot, current.testRunId);
      const run = JSON.parse(await fs.readFile(path.join(runDirectory, 'run.json'), 'utf8')) as Record<string, unknown>;
      const proofs = await readProofs(runDirectory);
      const video = typeof run.videoPath === 'string'
        ? {
            path: run.videoPath,
            mimeType: normalizeVideoMimeType(run.videoMimeType),
          } satisfies ReportVideo
        : undefined;
      const tests: ReportTest[] = [...results.values()].map(test => ({
        ...test,
        proofs: proofs.filter(proof =>
          proof.testName === test.fullName ||
          proof.testName === test.name ||
          test.fullName.endsWith(proof.testName),
        ),
      }));
      const summary = {
        total: tests.length,
        passed: tests.filter(test => test.state === 'passed').length,
        failed: tests.filter(test => test.state === 'failed').length,
        skipped: tests.filter(test => test.state === 'skipped').length,
        durationMs: tests.reduce((total, test) => total + test.durationMs, 0),
        proofs: proofs.length,
        videos: video ? 1 : 0,
      };
      const report = {
        version: 1,
        title: config.report?.title ?? `${config.appName} Hosanna UI tests`,
        reason,
        startedAt: run.startedAt,
        finishedAt: Date.now(),
        run,
        summary,
        video,
        tests,
        unhandledErrors: unhandledErrors.map(error => safeErrorText(error)),
      };
      await fs.writeFile(path.join(runDirectory, 'report.json'), JSON.stringify(report, null, 2));
      await fs.writeFile(path.join(runDirectory, 'report.html'), renderHtml(report));
      await Promise.all([
        fs.writeFile(path.join(artifactRoot, 'latest.json'), JSON.stringify({
          testRunId: current.testRunId,
          report: `${current.testRunId}/report.json`,
          html: `${current.testRunId}/report.html`,
        }, null, 2)),
        fs.writeFile(path.join(artifactRoot, 'latest.html'), `<!doctype html><meta http-equiv="refresh" content="0; url=${encodeURIComponent(current.testRunId)}/report.html"><a href="${escapeHtml(current.testRunId)}/report.html">Open latest Hosanna UI test report</a>`),
      ]);
      await clearCurrentRun(currentPath, current.testRunId);
      console.log(`\nHosanna UI report: ${path.join(runDirectory, 'report.html')}\n`);
    },
  };
}

async function readCurrentRun(currentPath: string): Promise<{ testRunId: string } | undefined> {
  try {
    const value = JSON.parse(await fs.readFile(currentPath, 'utf8')) as { testRunId?: unknown };
    return typeof value.testRunId === 'string' && value.testRunId.length > 0
      ? { testRunId: value.testRunId }
      : undefined;
  } catch (error) {
    if (isMissingFileError(error)) return undefined;
    throw error;
  }
}

async function clearCurrentRun(currentPath: string, completedRunId: string): Promise<void> {
  const current = await readCurrentRun(currentPath);
  if (current?.testRunId === completedRunId) {
    await fs.rm(currentPath, { force: true });
  }
}

function isMissingFileError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && Reflect.get(error, 'code') === 'ENOENT';
}

export function safeErrorText(error: unknown): string {
  try {
    if (typeof error === 'string') return error;
    if (error instanceof Error && typeof error.message === 'string') return error.message;
    if (typeof error === 'object' && error !== null) {
      const message = Reflect.get(error, 'message');
      if (typeof message === 'string') return message;
      try {
        const serialized = JSON.stringify(error);
        if (serialized) return serialized;
      } catch {
        // Fall through to a stable diagnostic below.
      }
      return Object.prototype.toString.call(error);
    }
    return String(error);
  } catch {
    return '<unprintable error>';
  }
}

async function readProofs(directory: string): Promise<HosannaProofRecord[]> {
  const records: HosannaProofRecord[] = [];
  const visit = async (current: string): Promise<void> => {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    await Promise.all(entries.map(async entry => {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) return visit(entryPath);
      if (entry.name !== 'proof.json') return;
      try {
        records.push(JSON.parse(await fs.readFile(entryPath, 'utf8')) as HosannaProofRecord);
      } catch {
        // A malformed proof should not hide the Vitest result; it simply cannot be displayed.
      }
    }));
  };
  await visit(directory);
  return records.sort((left, right) => left.capturedAt - right.capturedAt);
}

export function renderHtml(report: {
  title: string;
  reason: string;
  finishedAt: number;
  summary: { total: number; passed: number; failed: number; skipped: number; durationMs: number; proofs: number; videos: number };
  video?: ReportVideo;
  tests: ReportTest[];
}): string {
  const cards = report.tests.map(test => {
    const proofCards = test.proofs.map(proof => `
      <figure>
        <a href="${escapeHtml(proof.screenshotPath)}"><img src="${escapeHtml(proof.screenshotPath)}" alt="${escapeHtml(proof.name)}"></a>
        <figcaption><strong>${escapeHtml(proof.name)}</strong>${proof.description ? `<br>${escapeHtml(proof.description)}` : ''}<br><small>screen: ${escapeHtml(proof.screen ?? 'unknown')} · focus: ${escapeHtml(proof.focus?.id ?? proof.focus?._hid ?? 'none')}</small>${renderProofImages(proof)}</figcaption>
      </figure>`).join('');
    return `<section class="test ${test.state}">
      <header><span class="status">${escapeHtml(test.state.toUpperCase())}</span><h2>${escapeHtml(test.fullName)}</h2><time>${formatDuration(test.durationMs)}</time></header>
      <p class="file">${escapeHtml(test.file)}</p>
      ${test.errors.map(error => `<pre>${escapeHtml(error)}</pre>`).join('')}
      ${proofCards ? `<div class="proofs">${proofCards}</div>` : '<p class="no-proof">No visual proof captured for this test.</p>'}
    </section>`;
  }).join('');
  const runVideo = report.video
    ? `<section class="run-video"><h2>Complete recorded run</h2><video controls preload="metadata"><source src="${escapeHtml(report.video.path)}" type="${escapeHtml(report.video.mimeType)}">Your browser cannot play this recording.</video><p><a href="${escapeHtml(report.video.path)}">Open the recording directly</a></p></section>`
    : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(report.title)}</title><style>
:root{color-scheme:dark;font-family:Inter,system-ui,sans-serif;background:#0c1118;color:#eef3f8}body{margin:0;padding:32px;max-width:1500px;margin:auto}h1{margin:0 0 8px}.summary{display:flex;gap:12px;flex-wrap:wrap;margin:24px 0}.metric{background:#17202b;border:1px solid #2b3948;border-radius:10px;padding:12px 16px}.metric strong{display:block;font-size:24px}.run-video{background:#121a23;border:1px solid #2b3948;border-radius:10px;padding:18px;margin:16px 0 28px}.run-video h2{margin-top:0}.run-video video{display:block;width:100%;max-height:80vh;background:#080c11;border-radius:8px}.test{background:#121a23;border:1px solid #2b3948;border-left:6px solid #66788b;border-radius:10px;padding:18px;margin:16px 0}.test.passed{border-left-color:#43c778}.test.failed{border-left-color:#ff5d68}.test.skipped{border-left-color:#e9b949}.test header{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:12px}.test h2{font-size:18px;margin:0}.status{font-size:12px;font-weight:800}.file,.no-proof,small{color:#9fb0c2}.proofs{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-top:16px}figure{margin:0;background:#080c11;border-radius:8px;overflow:hidden}img{width:100%;display:block}figcaption{padding:12px;line-height:1.4}.images{margin-top:9px;border-top:1px solid #25303d;padding-top:7px}.image-state{display:block;font-size:11px;color:#a8d9b6;overflow-wrap:anywhere}pre{white-space:pre-wrap;background:#080c11;color:#ffbbc0;padding:12px;border-radius:6px;overflow:auto}a{color:#91caff}</style></head>
<body><h1>${escapeHtml(report.title)}</h1><p>Finished ${escapeHtml(new Date(report.finishedAt).toISOString())} · Vitest result: ${escapeHtml(report.reason)}</p>
<div class="summary"><div class="metric"><strong>${report.summary.total}</strong>tests</div><div class="metric"><strong>${report.summary.passed}</strong>passed</div><div class="metric"><strong>${report.summary.failed}</strong>failed</div><div class="metric"><strong>${report.summary.skipped}</strong>skipped</div><div class="metric"><strong>${report.summary.proofs}</strong>proofs</div><div class="metric"><strong>${report.summary.videos}</strong>videos</div><div class="metric"><strong>${formatDuration(report.summary.durationMs)}</strong>test time</div></div>${runVideo}${cards}</body></html>`;
}

function renderProofImages(proof: HosannaProofRecord): string {
  if (!proof.images || Object.keys(proof.images).length === 0) return '';
  const states = Object.entries(proof.images).map(([name, image]) => {
    if ('error' in image) {
      return `<span class="image-state">${escapeHtml(name)}: ERROR ${escapeHtml(image.error)}</span>`;
    }
    return `<span class="image-state">${escapeHtml(name)}: ${escapeHtml(image.loadStatus)} · rendered ${escapeHtml(image.width)}×${escapeHtml(image.height)} · decoded ${escapeHtml(image.bitmapWidth ?? 0)}×${escapeHtml(image.bitmapHeight ?? 0)} · ${escapeHtml(image.uri)}</span>`;
  }).join('');
  return `<div class="images">${states}</div>`;
}

function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
  })[character] ?? character);
}

function normalizeVideoMimeType(value: unknown): ReportVideo['mimeType'] {
  if (value === 'video/mp4' || value === 'video/quicktime') return value;
  return 'video/webm';
}

function formatDuration(milliseconds: number): string {
  if (milliseconds < 1_000) return `${Math.round(milliseconds)}ms`;
  return `${(milliseconds / 1_000).toFixed(1)}s`;
}
