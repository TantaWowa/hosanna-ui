#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import AdmZip from 'adm-zip';

const { values } = parseArgs({
  options: {
    tools: { type: 'string' },
    framework: { type: 'string' },
    'eslint-plugin': { type: 'string' },
    solid: { type: 'string' },
    compiler: { type: 'string' },
    template: { type: 'string', multiple: true },
    keep: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

if (values.help) {
  console.log(`Check the actual npm creator and its five bundled starters.

node packages/tools/scripts/check-templates.mjs --tools <tools.tgz> --framework <framework.tgz> [--eslint-plugin <lint.tgz>] [--solid <solid.tgz>] [--compiler <installed-hsc>] [--template <kind>] [--keep]

The check installs public npm dependencies and candidate tarballs into fresh
temporary projects, including the public npm compiler for Roku starters. No
device is used. Supplying --compiler also checks Roku builds and component packaging.
Failed projects and command logs are retained; --keep retains successful runs.
All five templates run by default. Repeat --template to check selected starters.
With --solid, the app check also compiles a fresh Solid screen for both Roku runtimes
using the starter's published SDK and compiler.
The app check omits the creator's template selector to exercise its default.`);
  process.exit(0);
}

function requiredFile(value, option) {
  assert.ok(value, `Missing --${option}. Run with --help for usage.`);
  const resolved = path.resolve(value);
  assert.ok(fs.statSync(resolved).isFile(), `--${option} must name an existing file: ${resolved}`);
  return resolved;
}

const toolsTarball = requiredFile(values.tools, 'tools');
const frameworkTarball = requiredFile(values.framework, 'framework');
const lintTarball = values['eslint-plugin'] ? requiredFile(values['eslint-plugin'], 'eslint-plugin') : undefined;
const solidTarball = values.solid ? requiredFile(values.solid, 'solid') : undefined;
const compiler = values.compiler ? requiredFile(values.compiler, 'compiler') : undefined;
const starterLicense = fs.readFileSync(new URL('../../../templates/LICENSE', import.meta.url), 'utf8');
const starterLicensePath = 'assets/licenses/hosanna-starter/LICENSE.txt';
const templates = values.template ?? ['app', 'app-mvvm', 'game', 'library', 'component-library'];
for (const template of templates) {
  assert.ok(['app', 'app-mvvm', 'game', 'library', 'component-library'].includes(template), `Unknown template: ${template}`);
}
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-packed-templates-'));
const logs = path.join(scratch, 'logs');
fs.mkdirSync(logs);
let step = 0;
let succeeded = false;
const results = [];

function run(label, command, args, cwd) {
  const started = Date.now();
  const log = path.join(logs, `${String(++step).padStart(2, '0')}-${label.replace(/[^a-z0-9-]/gi, '-')}.log`);
  console.log(`[templates] ${label}`);
  const result = spawnSync(command, args, {
    cwd,
    env: { ...process.env, CI: 'true', HUSKY: '0', npm_config_audit: 'false', npm_config_fund: 'false' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  fs.writeFileSync(log, output);
  const durationMs = Date.now() - started;
  results.push({ label, status: result.status, durationMs, log });
  if (result.error || result.status !== 0) {
    console.error(output.split('\n').slice(-120).join('\n'));
    throw new Error(`${label} failed (${result.status ?? result.signal ?? result.error?.message}). Full log: ${log}`);
  }
  console.log(`[templates] Passed ${label} (${(durationMs / 1000).toFixed(1)}s)`);
}

function npmScript(project, template, script, args = []) {
  run(`${template} ${script}`, npm, ['run', script, ...(args.length ? ['--', ...args] : [])], project);
}

function readManifest(directory) {
  return JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
}

function assertRokuNotices(project, readText) {
  assert.equal(readText(starterLicensePath), starterLicense);
  for (const name of ['LICENSE', 'NOTICE']) {
    assert.equal(readText(`assets/licenses/hosanna-ui/${name}.txt`),
      fs.readFileSync(path.join(project, 'node_modules/@tantawowa/hosanna-ui', name), 'utf8'));
  }
}

function assertInstalledSdk(project, template) {
  const sdkRoot = fs.realpathSync(path.join(project, 'node_modules/@tantawowa/hosanna-ui/src'));
  const folders = ['hosanna-ui', ...(template === 'game' ? ['hosanna-game'] : [])];
  for (const folder of folders) {
    assert.equal(fs.realpathSync(path.join(project, 'src', folder)), path.join(sdkRoot, folder),
      `${template} must use the installed SDK for ${folder}`);
  }
}

function checkSolidApp(driver, cli) {
  // Use the SDK and HSC pinned by the shipped starter. Only the packages being
  // released together replace registry versions in this fresh app.
  const project = path.join(scratch, 'fresh projects', 'solid app');
  run('create Solid app', process.execPath, [cli, 'template:create', project, '--no-install', '--no-git'], driver);
  run('install Solid and candidate tools', npm, [
    'install', '--save-dev', '--save-exact', toolsTarball, ...(lintTarball ? [lintTarball] : []), solidTarball,
  ], project);
  run('restore Solid app', npm, ['ci'], project);
  fs.mkdirSync(path.join(project, 'solid'));
  fs.writeFileSync(path.join(project, 'solid/Movies.tsx'), `import { createSignal } from '@roku-sdk/solid';
import { useScreen } from '@tantawowa/hosanna-solid';

export function Movies() {
  const [tickets, setTickets] = createSignal(0);
  useScreen().onKey((key, pressed) => {
    if (!pressed || key !== 'ok') return false;
    setTickets(tickets() + 1);
    return true;
  });
  return <label text={'Ticket total ' + tickets()} />;
}
`);
  fs.writeFileSync(path.join(project, 'hosanna.json'), JSON.stringify({
    'solid-entry': 'solid/Movies.tsx', 'solid-extensions': ['@tantawowa/hosanna-solid'],
  }));
  const patch = new URL('../../../test/solid-consumer/starter.patch', import.meta.url);
  run('connect the Movies button', 'git', ['apply', '--include=src/app/AppShell.ts',
    '--include=assets/meta/app.config.json', fileURLToPath(patch)], project);
  for (const script of ['setup', 'lint', 'typecheck', 'build:roku']) npmScript(project, 'solid', script);
  const native = path.join(project, 'platforms/roku/src');
  const renderer = path.join(scratch, 'hermes');
  run('stage Hermes with app dependencies', process.execPath, [
    path.join(project, 'node_modules/@tantawowa/hosanna-tools/dist/cli.js'),
    'roku:hermes', '--input', native, '--output', renderer, '--entry', 'src/app/StarterApp.ts#StarterApp',
  ], project);
  assert.match(fs.readFileSync(path.join(native, 'manifest'), 'utf8'), /^rsg_version=1\.3$/m);
  assert.match(fs.readFileSync(path.join(renderer, 'manifest'), 'utf8'), /^rsg_version=2\.0$/m);
  assert.match(fs.readFileSync(path.join(renderer, 'source/compiled/index.js'), 'utf8'), /Ticket total/);
  const source = path.join(native, 'source');
  assert.ok(fs.readdirSync(source).some(file => file.endsWith('.brs') &&
    fs.readFileSync(path.join(source, file), 'utf8').includes('Ticket total')));
}

console.log(`[templates] Temporary projects and logs: ${scratch}`);
try {
  const driver = path.join(scratch, 'creator');
  fs.mkdirSync(driver);
  fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({ name: 'hosanna-template-check', private: true }));
  run('install packed creator', npm, ['install', '--no-audit', '--no-fund', toolsTarball], driver);
  const installedTools = path.join(driver, 'node_modules/@tantawowa/hosanna-tools');
  const toolsVersion = readManifest(installedTools).version;
  const cli = path.join(installedTools, 'dist/cli.js');

  for (const template of templates) {
    // Absolute nested destinations with spaces exercise the published path handling.
    const project = path.join(scratch, 'fresh projects', `${template} starter`);
    // Exercise the documented default command, as well as the opt-in starters.
    const templateArgs = template === 'app' ? [] : ['--template', template];
    run(template === 'app' ? 'create default app' : `create ${template}`, process.execPath,
      [cli, 'template:create', project, ...templateArgs, '--no-install', '--no-git'], driver);
    if (template === 'app' || template === 'app-mvvm') {
      assert.ok(fs.existsSync(path.join(project, 'src/app/HomeScreen.ts')),
        `${template} must produce the app starter with its home screen`);
    }
    assert.equal(fs.readFileSync(path.join(project, 'LICENSE-HOSANNA-STARTER.txt'), 'utf8'), starterLicense,
      `${template} must carry the original MIT starter notice`);
    const manifest = readManifest(project);
    assert.equal(manifest.devDependencies['@tantawowa/hosanna-tools'], toolsVersion);
    assert.ok(!fs.existsSync(path.join(project, 'node_modules')), 'Creation with --no-install must not install dependencies');
    assert.ok(!fs.existsSync(path.join(project, '.git')), 'Creation with --no-git must not initialize Git');
    assert.ok(fs.existsSync(path.join(project, '.gitignore')), 'The npm payload must retain the starter gitignore');
    const workspace = JSON.parse(fs.readFileSync(path.join(project, 'app.code-workspace'), 'utf8'));
    assert.ok(workspace.folders.some(folder => folder.path === '.'), 'The IDE workspace must open the generated project');

    run(`${template} install candidates`, npm,
      ['install', '--save-dev', '--save-exact', '--no-audit', '--no-fund', toolsTarball, frameworkTarball, ...(lintTarball ? [lintTarball] : [])], project);
    npmScript(project, template, 'setup');
    if (template !== 'library') assertInstalledSdk(project, template);
    for (const script of ['lint', 'typecheck', 'test']) npmScript(project, template, script);

    if (template === 'app' || template === 'app-mvvm' || template === 'game') {
      npmScript(project, template, 'build:browser');
      assert.ok(fs.statSync(path.join(project, 'dist/index.html')).size > 0, 'The browser build must produce its entry point');
    } else if (template === 'library') {
      npmScript(project, template, 'test:package', compiler ? ['--compiler', compiler] : []);
    } else {
      // This packages a local proof host only; it does not contact or deploy to the URL.
      npmScript(project, template, 'package:consumer', ['https://example.com/starter-components.zip']);
      assert.equal(new AdmZip(path.join(project, 'dist/consumer.zip')).readAsText(starterLicensePath), starterLicense);
    }

    if (compiler && template !== 'library') {
      fs.mkdirSync(path.join(project, 'bin'), { recursive: true });
      fs.writeFileSync(path.join(project, 'bin/hsc'), `#!/bin/sh\n# install-local-hsc: local wrapper\nexec '${compiler.replaceAll("'", "'\\''")}' "$@"\n`, { mode: 0o755 });
      if (template === 'component-library') {
        // The starter's npm script uses npm's hsc; --compiler explicitly selects a candidate instead.
        npmScript(project, template, 'generate');
        run(`${template} compile candidate`, compiler, ['--project', 'platforms/hsconfig-roku.json'], project);
        run(`${template} package candidate`, process.execPath, [
          path.join(project, 'node_modules/@tantawowa/hosanna-tools/dist/cli.js'),
          'complib:package', '--src', 'platforms/roku-complib/pkg', '--out', 'dist/starter-components.zip',
        ], project);
        const library = new AdmZip(path.join(project, 'dist/starter-components.zip'));
        assertRokuNotices(project, file => library.readAsText(file));
      } else {
        npmScript(project, template, 'build:roku');
        const roku = path.join(project, 'platforms/roku/src');
        assertRokuNotices(project, file => fs.readFileSync(path.join(roku, file), 'utf8'));
        if (template === 'app' || template === 'app-mvvm') {
          assert.equal(fs.readFileSync(path.join(roku, 'assets/licenses/hosanna-starter/THIRD_PARTY_NOTICES.txt'), 'utf8'),
            fs.readFileSync(path.join(project, 'THIRD_PARTY_NOTICES.md'), 'utf8'));
        }
      }
    }
  }
  if (solidTarball && templates.includes('app')) checkSolidApp(driver, cli);
  succeeded = true;
  console.log(`[templates] Packed starters passed: ${templates.join(', ')}. Roku compilation ${compiler ? 'passed' : 'was not requested'}.`);
} finally {
  fs.writeFileSync(path.join(scratch, 'results.json'), `${JSON.stringify({ succeeded, templates, compilerChecked: !!compiler, results }, null, 2)}\n`);
  if (succeeded && !values.keep) fs.rmSync(scratch, { recursive: true, force: true });
  else console.log(`[templates] Retained projects and logs: ${scratch}`);
}
