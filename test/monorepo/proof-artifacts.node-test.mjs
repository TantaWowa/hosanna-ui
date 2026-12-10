import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scanner = fileURLToPath(new URL('../../scripts/check-proof-artifacts.py', import.meta.url));
const documentationDiagrams = [
  'regression-testing-architecture.svg',
  'regression-testing-architecture.light.svg',
  'regression-testing-architecture.dark.svg',
  'visual-regression-lifecycle.svg',
  'visual-regression-lifecycle.light.svg',
  'visual-regression-lifecycle.dark.svg',
].map((name) => `website/static/img/diagrams/${name}`);

function stageFiles(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-proof-scan-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd: root });
  // The scanner must still see ignored files when someone force-adds them.
  fs.writeFileSync(path.join(root, '.gitignore'), 'artifacts/\ntest-results/\npr-evidence/\n');
  for (const file of files) {
    const absolute = path.join(root, file);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
  }
  execFileSync('git', ['add', '--force', '--', ...files], { cwd: root });
  return spawnSync('python3', [scanner], { cwd: root, encoding: 'utf8' });
}

test('proof scanner accepts the six exact authored website diagram variants', (t) => {
  const result = stageFiles(t, documentationDiagrams);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /No committed proof artifacts/);
});

test('documentation exception still rejects actual proof outputs and near-matching SVG paths', (t) => {
  const rejected = [
    'website/static/img/diagrams/regression-testing-architecture.png',
    'website/static/img/diagrams/regression-testing-architecture.copy.svg',
    'website/static/img/diagrams/visual-regression-lifecycle.extra.svg',
    'website/static/img/diagrams/new-regression.svg',
    'website/static/img/other/regression-testing-architecture.svg',
    'artifacts/regression-testing-architecture.svg',
    'test-results/plain.svg',
    'pr-evidence/proof.png',
    'screenshots/preview.svg',
    'tmp-preview.svg',
  ];
  const result = stageFiles(t, [...documentationDiagrams, ...rejected]);
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(result.stderr.trim().split('\n').slice(1).map((line) => line.trim()).sort(), rejected.sort());
});

test('the documentation exception does not admit differently cased names', (t) => {
  // Keep this separate from the lowercase allowed file on macOS filesystems.
  const file = 'website/static/img/diagrams/regression-testing-architecture.LIGHT.svg';
  const result = stageFiles(t, [file]);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(result.stderr.includes(file));
});
