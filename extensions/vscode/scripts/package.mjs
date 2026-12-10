import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--out')) {
  throw new Error('Usage: npm run package -- [--out /path/to/extension.vsix]');
}
const artifact = resolve(root, args[1] || 'dist/extension.vsix');
mkdirSync(dirname(artifact), { recursive: true });
execFileSync(resolve(root, 'node_modules/.bin/vsce'), [
  'package', '--out', artifact,
  '--baseContentUrl', 'https://github.com/TantaWowa/hosanna-ui/blob/main/extensions/vscode/',
  '--baseImagesUrl', 'https://github.com/TantaWowa/hosanna-ui/raw/main/extensions/vscode/',
], { cwd: root, stdio: 'inherit' });
