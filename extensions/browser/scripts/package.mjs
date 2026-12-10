import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
if (!existsSync(resolve(dist, 'manifest.json'))) {
  throw new Error('Build the browser extension before packaging it: npm run build');
}
const manifest = JSON.parse(readFileSync(resolve(dist, 'manifest.json'), 'utf8'));
if (manifest.version !== pkg.version.split('-')[0] ||
    (manifest.version_name || manifest.version) !== pkg.version) {
  throw new Error('The built manifest version is stale. Sync the manifest and rebuild before packaging.');
}
for (const file of ['panel.html', 'devtools.html', 'devtools.js', 'logo.jpg']) {
  if (!existsSync(resolve(dist, file))) throw new Error(`Missing browser extension asset: ${file}`);
}
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--out')) {
  throw new Error('Usage: npm run package -- [--out /path/to/extension.zip]');
}
const artifact = resolve(root, args[1] || 'extension.zip');
mkdirSync(dirname(artifact), { recursive: true });
rmSync(artifact, { force: true });
execFileSync('zip', ['-X', '-r', artifact, '.'], { cwd: dist, stdio: 'inherit' });
console.log(`Packaged ${artifact}`);
