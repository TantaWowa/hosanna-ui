import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { verifyRegressionEvidence } from '../../scripts/verify-framework-regression-evidence.mjs';

async function writePassedSuite(root, suite) {
  const suiteRoot = path.join(root, suite);
  await mkdir(suiteRoot, { recursive: true });
  await writeFile(path.join(suiteRoot, 'run.log'), 'command output\n');
  await writeFile(path.join(suiteRoot, 'result.json'), JSON.stringify({
    version: 1,
    suite,
    status: 'passed',
    commands: [{ status: 'passed', exitCode: 0 }],
  }));
  return suiteRoot;
}

test('accepts command evidence for a successful non-visual suite', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'framework-evidence-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writePassedSuite(root, 'roku-production-build');
  const summary = await verifyRegressionEvidence(root, ['roku-production-build']);
  assert.deepEqual(summary, [{ suite: 'roku-production-build', status: 'passed', evidence: ['run.log', 'result.json'] }]);
});

test('rejects a successful browser journey without visual proof evidence', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'framework-evidence-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writePassedSuite(root, 'browser-semantic-journeys');
  await assert.rejects(
    verifyRegressionEvidence(root, ['browser-semantic-journeys']),
    /browser-semantic-journeys.*Hosanna report.*proof screenshot/s,
  );
});

test('accepts a browser journey only when HST proof evidence is green', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'framework-evidence-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const suiteRoot = await writePassedSuite(root, 'browser-semantic-journeys');
  const reportRoot = path.join(suiteRoot, 'hosanna', 'run-1');
  const proofRoot = path.join(reportRoot, 'browser', 'proofs', 'launch', 'startup-ready');
  await mkdir(proofRoot, { recursive: true });
  await writeFile(path.join(reportRoot, 'report.json'), JSON.stringify({
    reason: 'passed',
    summary: { total: 1, passed: 1, failed: 0, proofs: 1, videos: 1 },
    video: { path: 'browser/run.webm', mimeType: 'video/webm' },
  }));
  await writeFile(path.join(proofRoot, 'screenshot.png'), 'png');
  await writeFile(path.join(proofRoot, 'proof.json'), '{}');
  await writeFile(path.join(proofRoot, 'logs.txt'), 'clean logs');

  const video = path.join(reportRoot, 'browser', 'run.webm');
  await assert.rejects(verifyRegressionEvidence(root, ['browser-semantic-journeys']), /missing non-empty run video/);
  await writeFile(video, '');
  await assert.rejects(verifyRegressionEvidence(root, ['browser-semantic-journeys']), /missing non-empty run video/);
  await writeFile(video, 'recording');
  const summary = await verifyRegressionEvidence(root, ['browser-semantic-journeys']);
  assert.equal(summary[0].status, 'passed');
  assert.ok(summary[0].evidence.includes('hosanna/report.json'));
  assert.ok(summary[0].evidence.includes('hosanna/proof screenshot'));
  assert.ok(summary[0].evidence.includes('hosanna/run-1/browser/run.webm'));
});

test('rejects any suite whose recorded result is failed', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'framework-evidence-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const suiteRoot = await writePassedSuite(root, 'rig-unit-tests');
  await writeFile(path.join(suiteRoot, 'result.json'), JSON.stringify({
    version: 1,
    suite: 'rig-unit-tests',
    status: 'failed',
    commands: [{ status: 'failed', exitCode: 1 }],
  }));
  await assert.rejects(verifyRegressionEvidence(root, ['rig-unit-tests']), /recorded status failed/);
});
