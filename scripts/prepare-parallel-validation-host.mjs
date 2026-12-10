#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { cp, copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const frameworkRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const parallelValidationHost = path.join(frameworkRoot, '.hosanna-tools/parallel-validation-host');
const templateRoot = path.join(frameworkRoot, 'test/performance/app');
const validationAppRoot = path.join(frameworkRoot, 'test/parallel-validation/app');
const snapshotFile = path.join(parallelValidationHost, '.parallel-validation-inputs.json');

export async function prepareParallelValidationHost() {
  await rm(parallelValidationHost, { recursive: true, force: true });
  await mkdir(parallelValidationHost, { recursive: true });
  await cp(templateRoot, parallelValidationHost, {
    recursive: true,
    force: true,
    filter: source => path.relative(templateRoot, source).split(path.sep)[0] !== 'app-src',
  });
  await cp(path.join(frameworkRoot, 'src'), path.join(parallelValidationHost, 'src'), { recursive: true, force: true });
  await cp(path.join(validationAppRoot, 'app-src'), path.join(parallelValidationHost, 'src'), { recursive: true, force: true });
  await copyFile(path.join(validationAppRoot, 'package.json'), path.join(parallelValidationHost, 'package.json'));
  await cp(path.join(frameworkRoot, 'src-generated'), path.join(parallelValidationHost, 'src-generated'), { recursive: true, force: true });
  await cp(path.join(frameworkRoot, 'assets/fonts-web'), path.join(parallelValidationHost, 'assets/fonts-web'), { recursive: true, force: true });
  await writeDevHsconfig();
  await writeFile(snapshotFile, `${JSON.stringify(await captureCanonicalInputs(), null, 2)}\n`);
  return parallelValidationHost;
}

export async function verifyParallelValidationHost() {
  const expected = JSON.parse(await readFile(snapshotFile, 'utf8'));
  const actual = await captureCanonicalInputs();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('Parallel build lanes changed canonical host inputs outside their output roots.');
  }

  const lanes = {
    web: { env: 'dev', platform: 'web', config: 'web/web-input/assets/meta/build-config.json' },
    'roku-dev': { env: 'dev', platform: 'roku', config: 'roku-dev/roku/src/assets/meta/build-config.json' },
    'roku-prod': { env: 'prod', platform: 'roku', config: 'roku-prod/roku/src/assets/meta/build-config.json' },
  };
  const buildRoot = path.join(parallelValidationHost, '.hosanna-tools/build/parallel');
  for (const [lane, expectedBuild] of Object.entries(lanes)) {
    const config = JSON.parse(await readFile(path.join(buildRoot, expectedBuild.config), 'utf8'));
    const metadata = config.$buildConfig;
    if (metadata?.env !== expectedBuild.env || metadata?.platform !== expectedBuild.platform) {
      throw new Error(`${lane} staged the wrong build config metadata.`);
    }
  }
  await assertFile(path.join(buildRoot, 'web/web-dist/index.html'));
  for (const lane of ['roku-dev', 'roku-prod']) {
    await assertFile(path.join(buildRoot, lane, 'roku/src/manifest'));
    const components = await listFiles(path.join(buildRoot, lane, 'roku/src/components'));
    if (!components.some(file => /\.(brs|xml)$/.test(file))) {
      throw new Error(`${lane} did not produce Roku compiler output.`);
    }
  }
}

async function writeDevHsconfig() {
  const prodFile = path.join(parallelValidationHost, 'platforms/hsconfig-roku.prod.json');
  const devFile = path.join(parallelValidationHost, 'platforms/hsconfig-roku.dev.json');
  const config = JSON.parse(await readFile(prodFile, 'utf8'));
  config.buildFlags = { ...(config.buildFlags ?? {}), DEV: true };
  await writeFile(devFile, `${JSON.stringify(config, null, 2)}\n`);
}

async function captureCanonicalInputs() {
  const roots = ['assets', 'platforms/roku/src'];
  const entries = [];
  for (const root of roots) {
    for (const file of await listFiles(path.join(parallelValidationHost, root))) {
      const contents = await readFile(file);
      entries.push({
        path: path.relative(parallelValidationHost, file).split(path.sep).join('/'),
        sha256: createHash('sha256').update(contents).digest('hex'),
      });
    }
  }
  return entries.sort((left, right) => left.path.localeCompare(right.path));
}

async function listFiles(root) {
  const result = [];
  const visit = async current => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Deterministic validation host contains a symbolic link: ${fullPath}`);
      if (entry.isDirectory()) await visit(fullPath);
      else if (entry.isFile()) result.push(fullPath);
    }
  };
  await visit(root);
  return result.sort();
}

async function assertFile(file) {
  const info = await stat(file);
  if (!info.isFile() || info.size === 0) throw new Error(`Expected non-empty build artifact: ${file}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  console.info(`Prepared ${await prepareParallelValidationHost()}`);
}
