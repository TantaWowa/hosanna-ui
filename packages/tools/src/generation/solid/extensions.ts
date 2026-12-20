// hs:exclude-from-platform roku
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as ts from 'typescript';

export interface SolidExtension {
  name: string;
  directory: string;
  entry: string;
  source: boolean;
  bindings: Map<string, string>;
  requires: string[];
}

export type SolidExtensions = ReadonlyMap<string, SolidExtension>;

/** Only the app's generated string enums are visible to a hosted Task consumer. */
export const taskCommands = '@hs-generated-async/AsyncManagerCommands';

export function resolveExtensionEntry(name: string, from: string) {
  return ts.resolveModuleName(name, from, {
    moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.Preserve, preserveSymlinks: true,
  }, ts.sys).resolvedModule?.resolvedFileName;
}

export function extensionInput(extension: SolidExtension, file: string) {
  return 'extensions/' + extension.name + '/' + path.relative(extension.directory, file).replaceAll('\\', '/');
}

export function runtimeExports(file: string, program = ts.createProgram([file], { noLib: true, noResolve: true, types: [] })) {
  const source = program.getSourceFile(file);
  const checker = program.getTypeChecker();
  const module = source && checker.getSymbolAtLocation(source);
  return new Set(module ? checker.getExportsOfModule(module)
    .filter(symbol => symbol.flags & (ts.SymbolFlags.Value | ts.SymbolFlags.Alias)).map(symbol => symbol.name) : []);
}

// Read metadata only. A package cannot execute code in the generator or supply
// a second implementation just for type checking. Its public TSX is the input.
export function loadSolidExtensions(project: string, names: string[] = []): SolidExtensions {
  const extensions = new Map<string, SolidExtension>();
  const registered = new Map<string, string>();
  const modules = new Map<string, Set<string>>();
  const app = path.join(project, 'package.json');
  const resolver = createRequire(app);
  for (const name of names) {
    if (extensions.has(name)) throw new Error('Duplicate solid-extensions entry ' + name);
    const directory = resolver.resolve.paths(name)?.map(folder => path.join(folder, name))
      .find(folder => fs.existsSync(path.join(folder, 'package.json')));
    if (!directory) throw new Error('Solid extension ' + name + ' is missing. Install it in the app or remove it from solid-extensions.');
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
    const bindings = manifest?.hosannaSolid?.bindings;
    if (manifest?.name !== name || !bindings || typeof bindings !== 'object' || Array.isArray(bindings) || !Object.keys(bindings).length) {
      throw new Error('Expected ' + name + '/package.json to declare its name and hosannaSolid.bindings');
    }
    const { requires = [] } = manifest.hosannaSolid;
    if (!Array.isArray(requires) || requires.some(item => typeof item !== 'string')) {
      throw new Error(name + ' hosannaSolid.requires must be an array of extension names');
    }
    const entry = resolveExtensionEntry(name, app);
    // Only the Hosanna declarations package can bind directly to SDK modules.
    const source = name !== '@tantawowa/hosanna-solid';
    if (!entry || !entry.startsWith(directory + path.sep) ||
      !fs.realpathSync(entry).startsWith(fs.realpathSync(directory) + path.sep) ||
      (source ? !/\.tsx?$/.test(entry) || entry.endsWith('.d.ts') : !entry.endsWith('.d.ts'))) {
      throw new Error(name + ' must expose a public ' + (source ? '.ts or .tsx source' : '.d.ts declaration') + ' entry in package.json');
    }
    const targets = new Map<string, string>();
    for (const [key, target] of Object.entries(bindings)) {
      const previous = registered.get(key.toLowerCase());
      if (previous) throw new Error('Conflicting Solid binding ' + key + ' in ' + previous + ' and ' + name);
      if (!/^[a-zA-Z_]\w*$/.test(key) || typeof target !== 'string') throw new Error('Invalid Solid binding ' + name + ' ' + key);
      if (source) {
        const expected = './' + path.relative(directory, entry).replaceAll('\\', '/');
        if (target !== expected) throw new Error(name + ' binding ' + key + ' must use its public source ' + expected);
      } else {
        // A public JSX name can be a BrightScript keyword (e.g. Tab).
        if (!/^@hs-src\/hosanna-solid\/[\w-]+(?:#[a-zA-Z_]\w*)?$/.test(target)) throw new Error('Invalid Hosanna Solid module ' + target);
        const [module, exported = key] = target.split('#');
        const file = path.join(project, 'src', module.slice('@hs-src/'.length) + '.ts');
        if (!modules.has(file)) modules.set(file, runtimeExports(file));
        if (!modules.get(file)!.has(exported)) {
          throw new Error(name + ' binding ' + key + ' requires ' + target + '. Run hst sdk:install with a matching framework.');
        }
      }
      registered.set(key.toLowerCase(), name);
      targets.set(key, target);
    }
    extensions.set(name, { name, directory, entry, source, bindings: targets, requires });
  }
  for (const extension of extensions.values()) {
    for (const name of extension.requires) {
      if (!extensions.has(name)) throw new Error(extension.name + ' requires ' + name + '. Install it and add it to solid-extensions.');
    }
  }
  return extensions;
}
