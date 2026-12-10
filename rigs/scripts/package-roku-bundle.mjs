import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import rokuDeploy from 'roku-deploy';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rokuProjectPath = resolve(projectRoot, 'platforms/roku/bsconfig.json');
const rokuProject = JSON.parse(readFileSync(rokuProjectPath, 'utf8'));
const options = {
  rootDir: resolve(dirname(rokuProjectPath), rokuProject.sourceRoot),
  outDir: resolve(projectRoot, 'out'),
  outFile: 'roku-deploy',
  files: rokuProject.files,
};

if (!Array.isArray(options.files) || !options.files.includes('!**/*.map')) {
  throw new Error('Roku package policy must exclude source maps with !**/*.map');
}

await rokuDeploy.createPackage(options);

const zipPath = rokuDeploy.getOutputZipFilePath(options);
const zipBytes = statSync(zipPath).size;
console.info(`Created ${zipPath} (${zipBytes} bytes, ${(zipBytes / 1024 / 1024).toFixed(2)} MiB)`);
