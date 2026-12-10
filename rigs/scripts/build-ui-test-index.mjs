import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve('test-results');
const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
const reports = [];

for (const entry of entries) {
  if (!entry.isDirectory()) continue;
  try {
    const report = JSON.parse(await readFile(resolve(root, entry.name, 'report.json'), 'utf8'));
    reports.push({ directory: entry.name, ...report });
  } catch {
    // Ignore in-progress and unrelated artifact directories.
  }
}

reports.sort((left, right) => Number(right.startedAt ?? 0) - Number(left.startedAt ?? 0));
const escapeHtml = value => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');
const rows = reports.map(report => {
  const summary = report.summary ?? {};
  const run = report.run ?? {};
  const status = summary.failed > 0 ? 'failed' : report.reason ?? 'unknown';
  return `<tr class="${escapeHtml(status)}">
    <td><a href="${escapeHtml(report.directory)}/report.html">${escapeHtml(new Date(report.startedAt).toLocaleString())}</a></td>
    <td>${escapeHtml(run.platform ?? 'unknown')} / ${escapeHtml(run.target ?? 'unknown')}</td>
    <td>${escapeHtml(status)}</td>
    <td>${escapeHtml(summary.passed ?? 0)} / ${escapeHtml(summary.total ?? 0)}</td>
    <td>${escapeHtml(summary.proofs ?? 0)}</td>
    <td>${escapeHtml(summary.videos ?? 0)}</td>
  </tr>`;
}).join('\n');

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Hosanna UI certification runs</title>
<style>body{font:15px system-ui;margin:32px;background:#101622;color:#eef3ff}table{border-collapse:collapse;width:100%;max-width:1100px}th,td{padding:10px 12px;border-bottom:1px solid #34405a;text-align:left}a{color:#8ec5ff}.failed{color:#ff9f9f}.passed{color:#a9e6b0}</style></head>
<body><h1>Hosanna UI certification runs</h1><p>${reports.length} completed run(s), newest first.</p>
<table><thead><tr><th>Started</th><th>Target</th><th>Status</th><th>Passed</th><th>Proofs</th><th>Videos</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;

await writeFile(resolve(root, 'index.html'), html);
console.log(`Wrote ${resolve(root, 'index.html')} with ${reports.length} completed run(s).`);
