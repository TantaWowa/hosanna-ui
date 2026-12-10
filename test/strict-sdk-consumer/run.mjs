#!/usr/bin/env node
import assert from 'node:assert/strict';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { packageSource } from '../../scripts/package-source.mjs';

const fixtureRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(fixtureRoot, '../..');
const temporary = mkdtempSync(join(tmpdir(), 'hosanna-npm-consumer-'));
const appRoot = join(temporary, 'app');
const artifacts = join(temporary, 'artifacts');

function run(command, args, cwd = appRoot, capture = false) {
  const result = spawnSync(command, args, {
    cwd, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    env: { ...process.env, HUSKY: '0' }, maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}${capture ? `: ${result.stderr}` : ''}`);
  return result.stdout;
}

function packTools() {
  const packageRoot = join(repoRoot, 'packages/tools');
  if (!existsSync(join(packageRoot, 'dist/cli.js'))) throw new Error('Run npm run monorepo:bootstrap before the npm SDK consumer smoke.');
  const [packed] = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', artifacts], packageRoot, true));
  return join(artifacts, packed.filename);
}

try {
  mkdirSync(appRoot);
  mkdirSync(artifacts);
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--artifact')) throw new Error('Usage: run.mjs [--artifact <npm-sdk.tgz>]');
  const sdkArtifact = args.length ? resolve(repoRoot, args[1]) : packageSource(['--out-dir', artifacts]).tarPath;
  const toolsArtifact = packTools();
  const rootPackage = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  writeFileSync(join(appRoot, 'package.json'), `${JSON.stringify({
    name: 'hosanna-clean-npm-consumer', version: '0.0.0', private: true,
    devDependencies: {
      '@tantawowa/hosanna-ui': `file:${sdkArtifact}`,
      '@tantawowa/hosanna-tools': `file:${toolsArtifact}`,
      typescript: rootPackage.devDependencies.typescript,
      vitest: rootPackage.devDependencies.vitest,
    },
  }, null, 2)}\n`);
  // Compiler installation is independent of SDK installation and unnecessary
  // for this strict TypeScript consumer. No legacy framework config is present.
  assert.equal(existsSync(join(appRoot, 'hosanna.json')), false);
  cpSync(join(fixtureRoot, 'app'), join(appRoot, 'app'), { recursive: true });
  copyFileSync(join(fixtureRoot, 'tsconfig.json'), join(appRoot, 'tsconfig.json'));
  run('npm', ['install', '--no-audit', '--no-fund']);
  const sdkRoot = join(appRoot, 'node_modules/@tantawowa/hosanna-ui');
  const toolsCli = join(appRoot, 'node_modules/@tantawowa/hosanna-tools/dist/cli.js');
  const sdkPackage = JSON.parse(readFileSync(join(sdkRoot, 'package.json'), 'utf8'));
  assert.equal(sdkPackage.name, '@tantawowa/hosanna-ui');
  assert.equal(sdkPackage.license, 'Apache-2.0');
  assert.equal(sdkPackage.scripts, undefined, 'the framework must not mutate its consumer during npm install');
  assert.equal(sdkPackage.devDependencies, undefined);
  assert.equal(existsSync(join(sdkRoot, 'packages')), false);
  assert.equal(existsSync(join(sdkRoot, 'rigs')), false);
  assert.equal(existsSync(join(sdkRoot, 'src-generated')), false);
  const beforeSources = run('tar', ['-tzf', sdkArtifact], repoRoot, true);
  assert.doesNotMatch(beforeSources, /(?:^|\/)(?:node_modules|rigs|plugins|\.git|\.github|\.agents)\//m);
  assert.doesNotMatch(beforeSources, /\.(?:test|spec)\.[^/\n]+$/m);
  run(process.execPath, [toolsCli, 'sdk:install']);
  assert.equal(existsSync(join(appRoot, 'hosanna.json')), false, 'SDK setup must not create legacy configuration');
  assert.equal(realpathSync(join(appRoot, 'hosanna-ui')), realpathSync(sdkRoot));
  assert.equal(realpathSync(join(appRoot, 'src/hosanna-ui')), realpathSync(join(sdkRoot, 'src/hosanna-ui')));
  const compatibilityTarget = readlinkSync(join(appRoot, 'hosanna-ui'));
  run(process.execPath, [toolsCli, 'generate:all', '--rootFolder', join(appRoot, 'src'), '--generatedFolder', join(appRoot, 'src-generated')]);
  run(process.execPath, [join(sdkRoot, 'scripts/postprocess-core-imports.mjs')]);
  run(process.execPath, [join(appRoot, 'node_modules/typescript/bin/tsc'), '-p', join(appRoot, 'tsconfig.json'), '--pretty', 'false']);
  assert.equal(existsSync(join(sdkRoot, 'src-generated')), false, 'generation must stay in the app');
  // A frozen npm reinstall replaces node_modules. Existing links must remain
  // repairable without a Git checkout, license or custom framework download.
  run('npm', ['ci', '--no-audit', '--no-fund']);
  rmSync(join(appRoot, 'src/hosanna-ui'));
  run(process.execPath, [toolsCli, 'sdk:install']);
  assert.equal(readlinkSync(join(appRoot, 'hosanna-ui')), compatibilityTarget);
  assert.equal(realpathSync(join(appRoot, 'src/hosanna-ui')), realpathSync(join(sdkRoot, 'src/hosanna-ui')));
  assert.equal(existsSync(join(appRoot, 'hosanna.json')), false, 'SDK repair must work without legacy configuration');
  console.info('Strict npm SDK consumer smoke passed: clean dependency install, links, generation, typecheck, npm ci and link repair.');
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
