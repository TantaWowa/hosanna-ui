import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Unzipped } from 'fflate';
import { loadStaticConfig } from '../run/hsconfig-static-assets';

export class PreviewInputError extends Error {}

export interface Script {
  path: string;
  source: string;
  url?: string;
  original?: string;
}

export interface PreviewInput {
  kind: 'staged' | 'generated BrightScript' | 'BrighterScript' | 'Roku project' | 'ZIP' | 'BrightScript' | 'JavaScript';
  path: string;
}

const stat = (path: string) => lstatSync(path, { throwIfNoEntry: false });
const visible = (name: string) => !name.startsWith('.') && name !== 'node_modules';

export function insideProject(root: string, path: string) {
  const name = relative(root, path);
  if (isAbsolute(name) || name === '..' || name.startsWith('..' + sep))
    throw new PreviewInputError('Path outside the selected project: ' + path);
  return name;
}

export function checkedPath(root: string, path: string) {
  const name = insideProject(root, path);
  let folder = root;
  for (const segment of name.split(sep)) {
    folder = join(folder, segment);
    if (lstatSync(folder).isSymbolicLink()) throw new PreviewInputError('Unsafe project link: ' + name);
  }
  return name;
}

// Read the same outDir as the Roku build. Preview never stages files or runs
// a project command. Only the channel adjacent to the generated components
// belongs in the snapshot, even when the app has unrelated package files.
function generatedChannel(root: string, config: string): PreviewInput {
  try {
    const { outDir } = loadStaticConfig(root, config, undefined);
    const folder = checkedPath(root, outDir);
    const manifest = join(dirname(outDir), 'manifest');
    if (
      basename(outDir) === 'components' &&
      folder.includes(sep) &&
      folder.split(sep).every(visible) &&
      stat(outDir)?.isDirectory() &&
      stat(manifest)?.isFile()
    ) {
      const channel = resolvePreviewInput(manifest);
      return { kind: 'generated BrightScript', path: channel.path };
    }
  } catch (error) {
    if (error instanceof PreviewInputError) throw error;
  }
  throw new PreviewInputError(
    `Expected a Hosanna channel staged by ${config}. Check outDir and run your Roku build (npm run build:roku in the starter).`
  );
}

// Inspect static markers only. A project config can itself be executable code.
function projectKinds(root: string) {
  const kinds: string[] = [];
  const file = (name: string) => stat(join(root, name))?.isFile();
  if (file('bsconfig.json')) kinds.push('BrighterScript');
  if (file('rokudeploy.json')) kinds.push('Roku project');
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
  const hsc =
    stat(join(root, 'platforms'))?.isDirectory() && file('platforms/hsconfig-roku.json')
      ? join(root, 'platforms/hsconfig-roku.json')
      : undefined;
  const hosanna = readMetadata('hosanna.json');
  const solid =
    Object.hasOwn(dependencies, '@roku-sdk/solid') || Object.hasOwn(dependencies, '@tantawowa/hosanna-solid');
  if (hosanna || file('hsconfig.json') || Object.hasOwn(dependencies, '@tantawowa/hosanna-ui') || hsc) {
    kinds.push(hosanna?.['solid-entry'] || solid ? 'Hosanna with Solid' : 'Hosanna');
  } else if (solid || file('roku-config.ts')) {
    kinds.push('Roku Solid');
  }
  return { kinds, hsc };
}

export function resolvePreviewInput(input = '.'): PreviewInput {
  const path = resolve(input);
  const entry = stat(path);
  if (!entry) throw new PreviewInputError('Preview input not found: ' + path);
  if (entry.isFile()) {
    if (basename(path) === 'hsconfig-roku.json') return generatedChannel(dirname(path), path);
    if (basename(path) === 'bsconfig.json') return { kind: 'BrighterScript', path };
    if (basename(path) === 'rokudeploy.json') return { kind: 'Roku project', path };
    if (/\.m?js$/i.test(path)) return { kind: 'JavaScript', path };
    if (/\.brs$/i.test(path)) return { kind: 'BrightScript', path };
    if (/\.zip$/i.test(path)) return { kind: 'ZIP', path };
  }
  const config = entry.isFile() && ['hosanna.json', 'hsconfig.json', 'roku-config.ts'].includes(basename(path));
  const explicit = entry.isFile() && basename(path) === 'manifest';
  if (!explicit && !config && !entry.isDirectory())
    throw new PreviewInputError(
      'Unsupported preview input ' + path + '. Choose a staged channel, ZIP, BRS or JS file.'
    );
  const root = explicit || config ? dirname(path) : path;
  const manifest = stat(join(root, 'manifest'))?.isFile();
  const source = stat(join(root, 'source'))?.isDirectory();
  const { kinds: projects, hsc } = explicit ? { kinds: [], hsc: undefined } : projectKinds(root);
  if (projects.length) {
    const staged =
      manifest && source && Array.from(channelFiles(join(root, 'source'))).some(name => /\.brs$/i.test(name));
    const choices = [...projects, ...(staged ? ['staged manifest'] : [])];
    if (!config && choices.length === 1) {
      if (hsc) return generatedChannel(root, hsc);
      if (projects[0] === 'BrighterScript') return { kind: 'BrighterScript', path: join(root, 'bsconfig.json') };
      if (projects[0] === 'Roku project') return { kind: 'Roku project', path: join(root, 'rokudeploy.json') };
    }
    const issue = choices.length > 1 ? 'Ambiguous preview inputs' : 'Detected project';
    throw new PreviewInputError(
      issue +
        ' in ' +
        root +
        ': ' +
        choices.join(', ') +
        '. Pass bsconfig.json, rokudeploy.json, hsconfig-roku.json, the staged manifest or built ZIP explicitly. No build scripts were run.'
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

// Discovery and project builds share the same read boundary. Never follow a
// link or let a package mapping turn checkout metadata into an asset.
export function* channelFiles(root: string, prefix = ''): Generator<string> {
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
    if (!visible(entry.name)) continue;
    const name = prefix + entry.name;
    if (entry.name.includes('\\') || (!entry.isFile() && !entry.isDirectory()))
      throw new PreviewInputError('Expected a regular staged file or directory: ' + name);
    if (entry.isDirectory()) yield* channelFiles(root, name + '/');
    else if (
      !/^(?:(?:package(?:-lock)?|bsconfig|rokudeploy|hosanna|(?:hs|ts)config[^/]*)\.json|yarn\.lock|pnpm-lock\.yaml)$/i.test(
        entry.name
      ) &&
      !/\.(?:[cm]?js|sh|ps1|cmd|key|pem)$/i.test(entry.name) &&
      !/^roku-config.*\.ts$/i.test(entry.name)
    )
      yield name;
  }
}

export function readStagedChannel(root: string, resources?: string) {
  const files: Unzipped = Object.create(null);
  const workspace = new Map<string, string>();
  for (const path of channelFiles(root)) {
    const file = join(root, path);
    if (file === resources) continue;
    files[path] = readFileSync(file);
    if (/\.(?:brs|bs|xml|tsx?)$/i.test(path)) workspace.set(path, pathToFileURL(file).href);
  }
  return { files, workspace };
}
