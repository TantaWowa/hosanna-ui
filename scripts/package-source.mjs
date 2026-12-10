#!/usr/bin/env node
/** Package the source SDK as an installable npm artifact without publishing the monorepo. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertConsumerDependencyContract } from './consumer-dependency-contract.mjs';
import { matchFiles } from './source-artifact-manifest.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = () => readJson(path.join(repoRoot, 'distribution/manifest.json'));
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

export function npmPackageManifest(version, source = manifest(), contract = readJson(path.join(repoRoot, 'hosanna-consumer-dependencies.json'))) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`Invalid SDK package version: ${version}`);
  }
  return {
    name: source.packageName,
    version,
    description: 'Hosanna UI source SDK for Roku and its browser emulator',
    license: source.license,
    repository: { type: 'git', url: 'git+https://github.com/TantaWowa/hosanna-ui.git' },
    bugs: { url: 'https://github.com/TantaWowa/hosanna-ui/issues' },
    homepage: 'https://github.com/TantaWowa/hosanna-ui#readme',
    publishConfig: { access: 'public' },
    // Consumers compile this TypeScript source, so declaration packages must be
    // installed alongside runtime dependencies rather than omitted as dev deps.
    dependencies: { ...contract.dependencies, ...contract.devDependencies },
  };
}

export function sdkFiles(root = repoRoot, source = manifest()) {
  const tracked = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  return matchFiles(tracked, source.fullSource.include, source.fullSource.exclude).sort();
}

export function buildArtifact({ files = sdkFiles(), version, outDir, commit, root = repoRoot }) {
  const source = readJson(path.join(root, 'distribution/manifest.json'));
  const contract = readJson(path.join(root, 'hosanna-consumer-dependencies.json'));
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-npm-sdk-'));
  fs.mkdirSync(outDir, { recursive: true });
  try {
    for (const relative of files) {
      const absolute = path.resolve(root, relative);
      if (!absolute.startsWith(`${path.resolve(root)}${path.sep}`)) throw new Error(`SDK path escapes repository: ${relative}`);
      const stat = fs.lstatSync(absolute);
      if (!stat.isFile()) throw new Error(`SDK packages require ordinary source files: ${relative}`);
      const destination = path.join(stage, relative);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(absolute, destination);
    }
    // These are fixed package metadata inputs, not arbitrary repository content.
    fs.copyFileSync(path.join(root, 'distribution/README.md'), path.join(stage, 'README.md'));
    if (source.license !== 'UNLICENSED') fs.copyFileSync(path.join(root, 'LICENSE'), path.join(stage, 'LICENSE'));
    fs.writeFileSync(path.join(stage, 'package.json'), `${JSON.stringify(npmPackageManifest(version, source, contract), null, 2)}\n`);
    fs.writeFileSync(path.join(stage, 'dist-manifest.json'), `${JSON.stringify({
      schemaVersion: 2,
      artifact: 'npm-sdk',
      packageName: source.packageName,
      version,
      sourceCommit: commit,
      files: files.map((relative) => ({ path: relative, sha256: sha256(path.join(root, relative)) })),
    }, null, 2)}\n`);
    const output = execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', path.resolve(outDir)], {
      cwd: stage, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    });
    const [packed] = JSON.parse(output);
    if (!packed?.filename || path.basename(packed.filename) !== packed.filename) throw new Error('npm pack returned an invalid artifact filename');
    const tarPath = path.join(outDir, packed.filename);
    return { tarName: packed.filename, tarPath, checksum: sha256(tarPath), files: packed.files };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

export function packageSource(argv = process.argv.slice(2)) {
  let version = readJson(path.join(repoRoot, 'package.json')).version;
  let outDir = path.join(repoRoot, 'dist/source');
  let list = false;
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === '--version') version = argv[++index];
    else if (argument === '--out-dir') outDir = path.resolve(argv[++index]);
    else if (argument === '--list' && argv[++index] === 'npm-sdk') list = true;
    else throw new Error(`Unsupported argument: ${argument}. Use --version, --out-dir or --list npm-sdk.`);
  }
  assertConsumerDependencyContract(repoRoot);
  const files = sdkFiles();
  if (list) { console.log(files.join('\n')); return; }
  const commit = execFileSync('git', ['-C', repoRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const artifact = buildArtifact({ files, version, outDir, commit });
  fs.writeFileSync(path.join(outDir, 'SHA256SUMS'), `${artifact.checksum}  ${artifact.tarName}\n`);
  console.log(`Packaged @tantawowa/hosanna-ui@${version}: ${artifact.tarPath}`);
  return artifact;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { packageSource(); }
  catch (error) { console.error(`package-source failed: ${error.message}`); process.exitCode = 1; }
}
