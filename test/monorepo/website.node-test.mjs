import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { root } from '../../scripts/monorepo.mjs';

const workflow = fs.readFileSync(path.join(root, '.github/workflows/website.yml'), 'utf8');
const buildWorkflow = fs.readFileSync(path.join(root, '.github/workflows/website-build.yml'), 'utf8');
const checks = fs.readFileSync(path.join(root, '.github/workflows/pr-checks.yml'), 'utf8');
const job = (name) => {
  const match = workflow.match(new RegExp(`^  ${name}:\\n[\\s\\S]*?(?=^  [a-z][a-z-]*:|$(?![\\s\\S]))`, 'm'));
  assert.ok(match, `website job ${name} exists`);
  return match[0];
};

test('website workflow consumes the scoped planner output, including explicit all runs', () => {
  assert.match(workflow, /pull_request:\s+branches-ignore: \[main\]/);
  assert.match(checks, /if: needs.scope.outputs.website == 'true'\s+uses: \.\/\.github\/workflows\/website-build.yml/);
  assert.match(workflow, /push:\s+branches: \[main\]/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(job('scope'), /website: \$\{\{ steps\.plan\.outputs\.website \}\}/);
  assert.match(job('scope'), /node scripts\/monorepo\.mjs plan --base="\$BASE_SHA" --head="\$HEAD_SHA"/);
  assert.match(job('scope'), /node scripts\/monorepo\.mjs plan --all/);
  assert.match(job('build'), /if: needs\.scope\.outputs\.website == 'true'/);

  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-website-scope-'));
  try {
    const output = path.join(temporary, 'output');
    const plan = JSON.parse(execFileSync(process.execPath, [path.join(root, 'scripts/monorepo.mjs'), 'plan', '--all'], {
      encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: output },
    }));
    assert.equal(plan.website, true);
    assert.match(fs.readFileSync(output, 'utf8'), /^website=true$/m);
    assert.ok(plan.matrix.include.every(({ id }) => id !== 'website'));
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});

test('website validation uses current API source without private checkouts or framework suites', () => {
  const build = buildWorkflow;
  assert.match(build, /working-directory: website/);
  assert.doesNotMatch(workflow, /repository:|HOSANNA_SAMPLES_SOURCE_ROOT|HOSANNA_SOURCE_TOKEN/);
  assert.match(build, /working-directory: \.\s+run: \|\s+npm ci --no-audit --no-fund\s+npm run generate/);
  for (const script of ['api:generate', 'lint', 'typecheck', 'docs:validate', 'build']) {
    assert.ok(build.includes(`npm run ${script}`), script);
  }
  assert.doesNotMatch(build, /npm test|npm run (?:test:|regressions:|perf:|monorepo:)|: write|secrets\./);
  assert.doesNotMatch(workflow, /secrets\.|pull_request_target|continue-on-error/);
  const generator = fs.readFileSync(path.join(root, 'website/scripts/generate-api-docs.js'), 'utf8');
  assert.match(generator, /HOSANNA_UI_SOURCE_ROOT \?\? '\.\.'/);
  assert.match(generator, /'--disableSources'/);
  assert.match(generator, /assertNoPrivateRepositoryLinks\(stagingDirectory\)/);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'website/package.json'), 'utf8'));
  assert.match(manifest.scripts['docs:validate'], /npm run snippets:test/);
  assert.match(manifest.scripts['docs:validate'], /node scripts\/generate-code-snippets\.js --check-snapshot(?:\s|$)/);
  assert.equal(manifest.scripts['snippets:verify-source'], 'node scripts/generate-code-snippets.js --check');
  assert.doesNotMatch(build, /snippets:verify-source|generate-code-snippets\.js --check(?:\s|$)/);
  const sources = JSON.parse(fs.readFileSync(path.join(root, 'website/source-inputs.json'), 'utf8'));
  assert.equal(sources.samples.visibility, 'public');
});

test('only the main deployment can write Pages and only website build output is uploaded', () => {
  const beforeDeploy = workflow.slice(0, workflow.indexOf('\n  deploy:'));
  const deploy = job('deploy');
  assert.doesNotMatch(beforeDeploy, /pages: write|id-token: write/);
  assert.match(deploy, /if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'/);
  assert.match(deploy, /permissions:\s+pages: write\s+id-token: write/);
  assert.match(deploy, /environment:\s+name: github-pages/);
  assert.match(deploy, /needs: build/);
  assert.match(buildWorkflow, /if: inputs\.pages && github\.repository == 'TantaWowa\/hosanna-ui' && github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'\s+uses: actions\/upload-pages-artifact@v\d+\s+with:\s+path: website\/build/);
  assert.equal((buildWorkflow.match(/upload-pages-artifact/g) ?? []).length, 1);
});
