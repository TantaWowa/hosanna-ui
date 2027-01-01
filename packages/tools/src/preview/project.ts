import { lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AstEditor, DiagnosticSeverity, isXmlFile, Program, util, type BsConfig } from 'brighterscript';
import { strFromU8, strToU8, type Unzipped } from 'fflate';
import { DefaultFiles, RokuDeploy } from 'roku-deploy/dist/RokuDeploy';
import { flattenDiagnosticMessageText, parseConfigFileTextToJson } from 'typescript';
import type { ComponentSource } from './components';
import { PreviewCompileError } from './diagnostics';
import { channelFiles, PreviewInputError } from './input';
import type { ProjectMap } from './upstream';

interface Project {
  files: Unzipped;
  workspace: Map<string, string>;
  maps: Map<string, ProjectMap>;
  originalXml: Map<string, ComponentSource>;
  diagnostics: string[];
}

function inside(root: string, path: string) {
  const name = relative(root, path);
  if (isAbsolute(name) || name === '..' || name.startsWith('..' + sep))
    throw new PreviewInputError('Path outside the selected project: ' + path);
  return name;
}

function checkedPath(root: string, path: string) {
  const name = inside(root, path);
  let folder = root;
  for (const segment of name.split(sep)) {
    folder = join(folder, segment);
    if (lstatSync(folder).isSymbolicLink()) throw new PreviewInputError('Unsafe project link: ' + name);
  }
  return name;
}

// Read JSON with comments without asking a build runner to discover or load
// modules. Check every inherited config before looking for application files.
function configFor(root: string, path: string, configs: Set<string>): BsConfig {
  const name = checkedPath(root, path);
  if (!lstatSync(path).isFile()) throw new PreviewInputError('Expected a project configuration file: ' + name);
  if (configs.has(path)) throw new PreviewInputError('Circular project configuration: ' + name);
  configs.add(path);
  const source = readFileSync(path, 'utf8');
  const { config, error } = parseConfigFileTextToJson(path, source);
  if (error) {
    const start = error.file?.getLineAndCharacterOfPosition(error.start ?? 0);
    // A configuration line may contain deployment credentials.
    const at = start ? ':' + (start.line + 1) + ':' + (start.character + 1) : '';
    throw new PreviewInputError(
      pathToFileURL(path).href + at + ' ' + flattenDiagnosticMessageText(error.messageText, ' ')
    );
  }
  if (!config || typeof config !== 'object' || Array.isArray(config))
    throw new PreviewInputError('Expected a JSON object in ' + path);
  for (const key of ['plugins', 'require', 'hooks', 'scripts', 'beforeBuild', 'afterBuild']) {
    const value = config[key];
    if (value !== undefined && !(Array.isArray(value) && !value.length))
      throw new PreviewInputError(
        `Unsupported project hook "${key}" in ${name}. Build separately and select the staged manifest or ZIP.`
      );
  }
  const dir = dirname(path);
  const parent = config.extends ? configFor(root, resolve(dir, config.extends), configs) : {};
  if (config.rootDir) config.rootDir = resolve(dir, config.rootDir);
  if (config.cwd) config.cwd = resolve(dir, config.cwd);
  return { ...parent, ...config };
}

function packagePath(name: string) {
  const value = name.replaceAll('\\', '/');
  if (value.includes(':') || value.split('/').some(part => !part || part.startsWith('.') || part === 'node_modules'))
    throw new PreviewInputError('Unsafe package path: ' + name);
  return value;
}

function mappedFiles(root: string, rootDir: string, config: BsConfig, configs: Set<string>) {
  const folder = checkedPath(root, rootDir);
  if (!lstatSync(rootDir).isDirectory()) throw new PreviewInputError('Expected a project directory: ' + rootDir);
  const patterns = config.files ?? DefaultFiles;
  if (!Array.isArray(patterns)) throw new PreviewInputError('Expected an array of project files.');
  const deploy = new RokuDeploy();
  const entries = deploy.normalizeFilesArray(patterns);
  const pattern = (entry: (typeof entries)[number]) => (typeof entry === 'string' ? entry : entry.src);
  const exclusion = (entry: (typeof entries)[number]) => pattern(entry).startsWith('!');
  for (const entry of entries) {
    const src = pattern(entry).replace(/^!/, '');
    if (isAbsolute(src)) throw new PreviewInputError('Expected a relative project file pattern: ' + src);
    inside(root, resolve(rootDir, src));
    if (typeof entry !== 'string' && entry.dest) packagePath(entry.dest.replace(/[/\\]+$/, ''));
  }

  // roku-deploy's directory globber follows links and writes a case-sensitivity
  // probe. Apply its mapping rules only to regular files enumerated by HST.
  // Keep the checkout name (possibly containing glob syntax) out of patterns.
  const anchor = join(parse(root).root, 'project', ...folder.split(sep).map(() => 'dir'));
  const candidates = Array.from(channelFiles(root), name => join(root, name)).filter(src => !configs.has(src));
  const selected = new Map<string, string>();
  for (const [index, entry] of entries.entries()) {
    if (exclusion(entry)) continue;
    // Later exclusions filter earlier matches. A source can supply multiple
    // assets and the last included mapping wins for a given destination.
    const filters = [entry, ...entries.slice(index + 1).filter(exclusion)];
    for (const src of candidates) {
      const dest = deploy.getDestPath(resolve(anchor, relative(rootDir, src)), filters, anchor);
      if (dest) selected.set(packagePath(dest), src);
    }
  }
  if (!selected.has('manifest')) throw new PreviewInputError('Expected project files to include a manifest.');
  return selected;
}

// HST owns map composition. Program.transpile and getTranspiledFileContents
// follow sourceMappingURL comments on disk, including absolute host paths.
// Use the built-in AST transforms and file emitter without that I/O.
function emit(program: Program, path: string) {
  const file = program.getFile(path);
  const editor = new AstEditor();
  try {
    program.plugins.emit('beforeFileTranspile', { program, file, outputPath: path, editor });
    if (editor.hasChanges) editor.setProperty(file, 'needsTranspiled', true);
    return file.transpile();
  } finally {
    editor.undoAll();
  }
}

async function transpile(program: Program, selected: Map<string, string>, project: Project) {
  const { files, workspace, maps, originalXml } = project;
  program.loadManifest({ src: selected.get('manifest')!, dest: 'manifest' });
  if (program.options.manifest?.bs_const) {
    const flags = 'bs_const=' + program.getManifest().get('bs_const');
    const text = strFromU8(files.manifest);
    const field = /^bs_const=[^\r\n]*/im;
    files.manifest = strToU8(field.test(text) ? text.replace(field, () => flags) : text + '\n' + flags);
  }

  for (const [dest, src] of selected) {
    if (/\.(?:bs|brs)$/i.test(dest) || /^components\/.*\.xml$/i.test(dest))
      program.setFile({ src, dest }, strFromU8(files[dest]));
  }
  program.validate();
  for (const diagnostic of program.getDiagnostics()) {
    const { srcPath, fileContents } = diagnostic.file;
    const issue = util.toDiagnostic(diagnostic, srcPath);
    if (issue.severity !== DiagnosticSeverity.Error) {
      const { line, character } = issue.range.start;
      project.diagnostics.push(
        `${pathToFileURL(srcPath).href}:${line + 1}:${character + 1} BS${issue.code}: ${issue.message}`
      );
      continue;
    }
    throw new PreviewCompileError(
      { path: srcPath, url: pathToFileURL(srcPath).href, source: fileContents },
      'BS' + issue.code + ': ' + issue.message,
      issue.range
    );
  }

  for (const file of Object.values(program.files)) {
    const path = file.pkgPath.replaceAll('\\', '/');
    if (/\.d\.bs$/i.test(path) || (program.options.pruneEmptyCodeFiles && file.canBePruned)) {
      delete files[path];
      workspace.delete(path);
      continue;
    }
    if (/\.brs$/i.test(path) && !file.needsTranspiled) continue;
    const dest = path.replace(/\.bs$/i, '.brs');
    if (dest !== path && Object.hasOwn(files, dest)) throw new PreviewInputError('Duplicate project output: ' + dest);
    const emitted = emit(program, path);
    // Only HST needs the generated map. Drop the emitter's trailing reference
    // without shifting a single program location or touching supplied ZIPs.
    const code = emitted.code.replace(/\r?\n(?:'|<!--)\/\/# sourceMappingURL=\.\/[^\r\n]+$/, '');
    const map = emitted.map;
    if (isXmlFile(file)) {
      // XML emission may reformat tags and auto-import scripts. Preserve the
      // original CDATA ranges instead of the emitter's line-only mapping.
      const bodies = file.ast.component.scripts.flatMap(s => (s.cdata ? [s.cdata] : []));
      if (bodies.length) originalXml.set(path, { text: file.fileContents, bodies });
      files[path] = strToU8(code);
      continue;
    }
    const source = { path, text: file.fileContents, url: workspace.get(path)! };
    delete files[path];
    workspace.delete(path);
    files[dest] = strToU8(code);
    maps.set(dest, { source, map: JSON.parse(map.toString()) });
  }
  const helper = packagePath(program.bslibPkgPath);
  if (!Object.hasOwn(files, helper) && !program.hasFile(helper)) {
    const temp = mkdtempSync(join(tmpdir(), 'hst-bslib-'));
    try {
      await util.copyBslibToStaging(temp);
      files[helper] = readFileSync(join(temp, 'source/bslib.brs'));
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
}

export async function buildProject(path: string) {
  try {
    const root = dirname(path);
    const configs = new Set<string>();
    const config = configFor(root, path, configs);
    const rootDir = config.rootDir ?? config.cwd ?? root;
    if (config.bslibDestinationDir) packagePath(config.bslibDestinationDir);
    const selected = mappedFiles(root, rootDir, config, configs);
    const project: Project = {
      files: Object.create(null),
      workspace: new Map(),
      maps: new Map(),
      originalXml: new Map(),
      diagnostics: [],
    };
    for (const [dest, src] of selected) {
      project.files[dest] = readFileSync(src);
      if (/\.(?:brs|bs|xml|tsx?)$/i.test(dest)) project.workspace.set(dest, pathToFileURL(src).href);
    }
    if (path.endsWith('bsconfig.json')) {
      const program = new Program({ ...config, cwd: root, rootDir, sourceMap: true, logLevel: 'off' });
      try {
        await transpile(program, selected, project);
      } finally {
        program.dispose();
      }
    }
    return project;
  } catch (error) {
    if (error instanceof PreviewCompileError || error instanceof PreviewInputError) throw error;
    throw new PreviewInputError('Could not build ' + path + ': ' + (error instanceof Error ? error.message : error));
  }
}
