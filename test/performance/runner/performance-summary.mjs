function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeMarkdownCell(value) {
  return value.replaceAll('|', '\\|').replaceAll('\n', '<br>');
}

function differenceIndicator(difference) {
  const value = Number.parseFloat(difference);
  if (!Number.isFinite(value)) return `🔴 ${difference}`;
  if (value > 10) return `🔴 ${difference}`;
  if (value > 5) return `🟠 ${difference}`;
  if (value > 2) return `🟡 ${difference}`;
  return `🟢 ${difference}`;
}

function parseReport(report) {
  const lines = report.split('\n');
  const metricHeaderIndex = lines.findIndex(line => line.trimStart().startsWith('Metric (median)'));
  const metricRows = metricHeaderIndex < 0
    ? []
    : lines.slice(metricHeaderIndex + 2)
      .filter(line => line.includes('|'))
      .map(line => line.split('|').map(value => value.trim()))
      .filter(columns => columns.length >= 5)
      .map(([metric, baseline, candidate, difference, ...meaning]) => ({
        metric,
        baseline,
        candidate,
        difference,
        meaning: meaning.join('|').trim(),
      }));
  const elapsed = metricRows.find(row => row.metric === 'Elapsed time');
  const baselineTrajectory = report.match(/Baseline valid trajectories: (\d+\/\d+ attempts \(\d+ discarded\))/)?.[1] ?? 'unknown';
  const candidateTrajectory = report.match(/Candidate valid trajectories: (\d+\/\d+ attempts \(\d+ discarded\))/)?.[1] ?? 'unknown';
  return { metricRows, elapsed, baselineTrajectory, candidateTrajectory };
}

function formatMetricTable(metricRows) {
  if (metricRows.length === 0) return '_No metric table was found in this report._';
  return [
    '| Metric (median) | Baseline | Candidate | Difference | Meaning |',
    '|---|---:|---:|---:|---|',
    ...metricRows.map(row => `| ${escapeMarkdownCell(row.metric)} | ${escapeMarkdownCell(row.baseline)} | ${escapeMarkdownCell(row.candidate)} | ${differenceIndicator(row.difference)} | ${escapeMarkdownCell(row.meaning)} |`),
  ].join('\n');
}

export function formatPerformanceGitHubSummary(reports, scenarios, failedScenario) {
  if (reports.length !== scenarios.length) {
    throw new Error('Every performance report needs a matching scenario definition');
  }

  const parsedReports = reports.map(parseReport);
  const overview = reports.length === 0 ? '' : [
    '## Scenario overview',
    '',
    '| Scenario | Baseline | Candidate | Difference | Valid trajectories |',
    '|---|---:|---:|---:|---|',
    ...parsedReports.map((parsed, index) => {
      const scenario = scenarios[index];
      const elapsed = parsed.elapsed ?? { baseline: 'unknown', candidate: 'unknown', difference: 'n/a' };
      return `| **${escapeMarkdownCell(scenario.id)}** | ${escapeMarkdownCell(elapsed.baseline)} | ${escapeMarkdownCell(elapsed.candidate)} | ${differenceIndicator(elapsed.difference)} | Baseline: ${escapeMarkdownCell(parsed.baselineTrajectory)}<br>Candidate: ${escapeMarkdownCell(parsed.candidateTrajectory)} |`;
    }),
    '',
    '> 🟢 ≤2% slowdown · 🟡 >2% · 🟠 >5% · 🔴 >10% or unavailable. Improvements are green. These are review aids, not automatic pass/fail gates.',
  ].join('\n');
  const details = reports.map((report, index) => {
    const scenario = scenarios[index];
    const parsed = parsedReports[index];
    return [
      `<details${index === 0 ? ' open' : ''}>`,
      `<summary><strong>${escapeHtml(scenario.id)}</strong> — ${escapeHtml(scenario.description)} — ${escapeHtml(differenceIndicator(parsed.elapsed?.difference ?? 'n/a'))}</summary>`,
      '',
      `**Valid trajectories:** baseline ${escapeHtml(parsed.baselineTrajectory)}; candidate ${escapeHtml(parsed.candidateTrajectory)}`,
      '',
      formatMetricTable(parsed.metricRows),
      '',
      '</details>',
    ].join('\n');
  });

  const sections = [];
  if (overview) sections.push(overview);
  if (details.length > 0) {
    sections.push(`## Detailed comparison reports\n\n${details.join('\n\n')}`);
  }
  if (failedScenario) {
    sections.push([
      '## Suite stopped before completion',
      '',
      `The benchmark failed while running **${escapeHtml(failedScenario.id)}**.`,
      'Open the failed workflow step for the original error. Reports above are from completed scenarios only.',
    ].join('\n'));
  }
  return `\n${sections.join('\n\n')}\n`;
}
