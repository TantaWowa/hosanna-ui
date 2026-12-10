#!/usr/bin/env node

import { appendFile, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const visualSuites = new Set(['browser-semantic-journeys']);

async function exists(candidate) {
  return stat(candidate).then(() => true, () => false);
}

async function listFiles(root) {
  if (!await exists(root)) return [];
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)));
}

async function readJson(candidate) {
  return JSON.parse(await readFile(candidate, 'utf8'));
}

function reportIsGreen(report) {
  const summary = report.summary ?? {};
  return report.reason !== 'failed' &&
    Number(summary.total) > 0 &&
    Number(summary.passed) > 0 &&
    Number(summary.failed) === 0;
}

function renderSummary(rows) {
  return [
    '# Framework regression evidence',
    '',
    '| Suite | Result | Evidence |',
    '| --- | --- | --- |',
    ...rows.map(({ suite, status, evidence }) =>
      `| ${suite} | ${status} | ${evidence.join(', ')} |`),
    '',
  ].join('\n');
}

export async function verifyRegressionEvidence(root, suites) {
  const errors = [];
  const rows = [];

  for (const suite of suites) {
    const suiteRoot = path.join(root, suite);
    const resultPath = path.join(suiteRoot, 'result.json');
    const logPath = path.join(suiteRoot, 'run.log');
    const evidence = [];
    let result;

    if (!await exists(logPath) || (await stat(logPath)).size === 0) {
      errors.push(`${suite}: missing non-empty run.log`);
    } else {
      evidence.push('run.log');
    }
    if (!await exists(resultPath)) {
      errors.push(`${suite}: missing result.json`);
    } else {
      evidence.push('result.json');
      result = await readJson(resultPath);
      if (result.suite !== suite) errors.push(`${suite}: result.json records suite ${result.suite ?? '(none)'}`);
      if (result.status !== 'passed') errors.push(`${suite}: recorded status ${result.status ?? '(none)'}`);
      if (!Array.isArray(result.commands) || result.commands.length === 0) {
        errors.push(`${suite}: result.json records no commands`);
      } else if (result.commands.some((command) => command.status !== 'passed' || command.exitCode !== 0)) {
        errors.push(`${suite}: result.json contains a failed command`);
      }
    }

    if (visualSuites.has(suite)) {
      const hosannaRoot = path.join(suiteRoot, 'hosanna');
      const files = await listFiles(hosannaRoot);
      const reportFiles = files.filter((file) => path.basename(file) === 'report.json');
      const screenshotFiles = files.filter((file) => file.endsWith('/screenshot.png'));
      const proofFiles = files.filter((file) => file.endsWith('/proof.json'));
      const logFiles = files.filter((file) => file.endsWith('/logs.txt'));
      if (reportFiles.length === 0) {
        errors.push(`${suite}: missing Hosanna report`);
      } else {
        for (const file of reportFiles) {
          const report = await readJson(path.join(hosannaRoot, file));
          if (!reportIsGreen(report)) errors.push(`${suite}: Hosanna report is not green: ${file}`);
          const recording = report.video?.path;
          const video = typeof recording === 'string' && !recording.split('/').includes('..')
            ? path.join(path.dirname(file), recording) : undefined;
          if (!video?.endsWith('.webm') || !files.includes(video) || (await stat(path.join(hosannaRoot, video))).size === 0) {
            errors.push(`${suite}: missing non-empty run video for ${file}`);
          } else {
            evidence.push(`hosanna/${video}`);
          }
        }
        evidence.push('hosanna/report.json');
      }
      if (screenshotFiles.length === 0 || proofFiles.length === 0 || logFiles.length === 0) {
        errors.push(`${suite}: missing proof screenshot, proof.json, or logs.txt`);
      } else {
        evidence.push('hosanna/proof screenshot');
      }
    }

    rows.push({ suite, status: errors.some((error) => error.startsWith(`${suite}:`)) ? 'failed' : 'passed', evidence });
  }

  await writeFile(path.join(root, 'verification.json'), `${JSON.stringify({ suites: rows, errors }, undefined, 2)}\n`);
  const markdown = renderSummary(rows);
  await writeFile(path.join(root, 'summary.md'), markdown);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);

  if (errors.length > 0) {
    throw new Error(`Regression evidence verification failed:\n${errors.map((error) => `- ${error}`).join('\n')}`);
  }
  return rows;
}

function parseArguments(argv) {
  const rootArgument = argv.find((argument) => argument.startsWith('--root='));
  const suitesArgument = argv.find((argument) => argument.startsWith('--suites='));
  if (!rootArgument) throw new Error('--root is required');
  if (!suitesArgument) throw new Error('--suites is required');
  return {
    root: path.resolve(rootArgument.slice('--root='.length)),
    suites: suitesArgument.slice('--suites='.length).split(',').filter(Boolean),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { root, suites } = parseArguments(process.argv.slice(2));
  await verifyRegressionEvidence(root, suites);
}
