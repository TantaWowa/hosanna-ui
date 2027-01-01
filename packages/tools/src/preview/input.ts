import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Unzipped } from 'fflate';

export class PreviewInputError extends Error {}

export interface PreviewInput {
  kind: 'staged' | 'ZIP' | 'BrightScript' | 'JavaScript';
  path: string;
}

const stat = (path: string) => lstatSync(path, { throwIfNoEntry: false });
const visible = (name: string) => !name.startsWith('.') && name !== 'node_modules';

// Inspect static markers only. A project config can itself be executable code.
function projectKinds(root: string) {
  const kinds: string[] = [];
  const file = (name: string) => stat(join(root, name))?.isFile();
  if (file('bsconfig.json')) kinds.push('BrighterScript');
  function readMetadata(name: string) {
    if (!file(name)) return;
    try {
      return JSON.parse(readFileSync(join(root, name), 'utf8'));
    } catch {
      throw new PreviewInputError(
        'Invalid ' + name + ' in ' + root + '. Select the staged manifest or a ZIP explicitly.'
      );
    }
  }
  const pkg = readMetadata('package.json');
  const dependencies = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const hosanna = readMetadata('hosanna.json');
  const solid =
    Object.hasOwn(dependencies, '@roku-sdk/solid') || Object.hasOwn(dependencies, '@tantawowa/hosanna-solid');
  if (
    hosanna ||
    file('hsconfig.json') ||
    Object.hasOwn(dependencies, '@tantawowa/hosanna-ui') ||
    (stat(join(root, 'platforms'))?.isDirectory() && file('platforms/hsconfig-roku.json'))
  ) {
    kinds.push(hosanna?.['solid-entry'] || solid ? 'Hosanna with Solid' : 'Hosanna');
  } else if (solid || file('roku-config.ts')) {
    kinds.push('Roku Solid');
  }
  return kinds;
}

export function resolvePreviewInput(input = '.'): PreviewInput {
  const path = resolve(input);
  const entry = stat(path);
  if (!entry) throw new PreviewInputError('Preview input not found: ' + path);
  if (entry.isFile()) {
    if (/\.m?js$/i.test(path)) return { kind: 'JavaScript', path };
    if (/\.brs$/i.test(path)) return { kind: 'BrightScript', path };
    if (/\.zip$/i.test(path)) return { kind: 'ZIP', path };
  }
  const config =
    entry.isFile() && ['bsconfig.json', 'hosanna.json', 'hsconfig.json', 'roku-config.ts'].includes(basename(path));
  const explicit = entry.isFile() && basename(path) === 'manifest';
  if (!explicit && !config && !entry.isDirectory())
    throw new PreviewInputError(
      'Unsupported preview input ' + path + '. Choose a staged channel, ZIP, BRS or JS file.'
    );
  const root = explicit || config ? dirname(path) : path;
  const manifest = stat(join(root, 'manifest'))?.isFile();
  const source = stat(join(root, 'source'))?.isDirectory();
  const projects = explicit ? [] : projectKinds(root);
  if (projects.length) {
    const staged =
      manifest &&
      source &&
      readdirSync(join(root, 'source'), { recursive: true, withFileTypes: true }).some(
        entry => entry.isFile() && /\.brs$/i.test(entry.name)
      );
    const choices = [...projects, ...(staged ? ['staged manifest'] : [])];
    const issue = choices.length > 1 ? 'Ambiguous preview inputs' : 'Detected project';
    throw new PreviewInputError(
      issue +
        ' in ' +
        root +
        ': ' +
        choices.join(', ') +
        '. Pass the staged manifest or built ZIP explicitly. No build scripts were run.'
    );
  }
  if (!manifest && !source) {
    const children = readdirSync(root, { withFileTypes: true })
      .filter(e => e.isDirectory() && visible(e.name) && stat(join(root, e.name, 'manifest'))?.isFile())
      .map(e => e.name)
      .sort();
    if (children.length) {
      const issue = children.length > 1 ? 'Ambiguous channel roots' : 'Nested channel';
      throw new PreviewInputError(
        issue + ': ' + children.join(', ') + '. Pass the desired channel directory to hst preview.'
      );
    }
  }
  const components = stat(join(root, 'components'));
  if (!manifest || !source || (components && !components.isDirectory())) {
    throw new PreviewInputError(
      'Expected a manifest file, source/ with BrightScript and optional components/ in ' + root
    );
  }
  return { kind: 'staged', path: root };
}

// A staged directory is a channel snapshot. Keep package names independent
// from the host paths and never let a script or source map open another file.
export function readStagedChannel(root: string) {
  const files: Unzipped = Object.create(null);
  const workspace = new Map<string, string>();
  function visit(folder: string, prefix: string) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const { name } = entry;
      if (!visible(name)) continue;
      const path = prefix + name;
      const file = join(folder, name);
      if (name.includes('\\') || (!entry.isFile() && !entry.isDirectory()))
        throw new PreviewInputError('Expected a regular staged file or directory: ' + path);
      if (entry.isDirectory()) {
        visit(file, path + '/');
        continue;
      }
      if (
        /^(?:(?:package(?:-lock)?|bsconfig|hosanna|(?:hs|ts)config[^/]*)\.json|yarn\.lock|pnpm-lock\.yaml)$/i.test(
          name
        ) ||
        /\.(?:[cm]?js|sh|ps1|cmd|key|pem)$/i.test(name) ||
        /^roku-config.*\.ts$/i.test(name)
      )
        continue;
      files[path] = readFileSync(file);
      if (/\.(?:brs|bs|xml|tsx?)$/i.test(name)) workspace.set(path, pathToFileURL(file).href);
    }
  }
  visit(root, '');
  return { files, workspace };
}
