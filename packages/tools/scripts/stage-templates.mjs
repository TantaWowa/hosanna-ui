import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.resolve(packageRoot, '../../templates');
const target = path.join(packageRoot, 'templates');
const templates = ['app', 'app-mvvm', 'game', 'library', 'component-library'];

// Build the npm payload from the reviewed sources, never from a developer's
// generated project or dependencies. Missing starters fail packaging early.
for (const template of templates) {
  if (!fs.existsSync(path.join(source, template, 'package.json'))) {
    throw new Error(`Missing starter: templates/${template}/package.json`);
  }
}
fs.rmSync(target, { recursive: true, force: true });
for (const template of templates) {
  fs.cpSync(path.join(source, template), path.join(target, template), {
    recursive: true,
    filter: file => !/(?:^|[/\\])(?:node_modules|\.git|dist|src-generated|bin|\.hosanna-tools)(?:[/\\]|$)/.test(path.relative(source, file)),
  });
  // Keep the template grant separate from the license a project author may add.
  fs.copyFileSync(path.join(source, 'LICENSE'), path.join(target, template, 'LICENSE-HOSANNA-STARTER.txt'));
}
