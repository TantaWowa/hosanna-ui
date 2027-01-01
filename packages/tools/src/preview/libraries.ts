import { strFromU8, unzipSync, type Unzipped } from 'fflate';
import { PreviewCompiler } from './compiler';
import { compileComponents } from './components';

// Compile trusted local archives alongside the host. Each closure has its
// own script identifiers, manifest flags and package-relative imports.
// A broken library fails when requested without preventing the host launch.
export function compileLibraries(assets: Unzipped) {
  let functions = 0;
  const entries: string[] = [];
  const providers = new Map<string, string>();
  for (const [path, bytes] of Object.entries(assets)) {
    if (!/\.zip(?:[?#].*)?$/i.test(path)) continue;
    const uri = /^https?:\/\//i.test(path) ? path : 'pkg:/' + path;
    const key = 'files[' + JSON.stringify(uri) + ']';
    try {
      let size = 0;
      const files = unzipSync(bytes, {
        filter(entry) {
          if (!/^(manifest|components\/.*\.xml|.*\.brs)$/i.test(entry.name)) return false;
          size += entry.originalSize;
          if (size > 128 * 1024 * 1024) throw Error('Component library scripts exceed 128 MiB');
          return true;
        },
      });
      const manifest = files.manifest && strFromU8(files.manifest);
      const namespace = manifest && /^sg_component_libs_provided=([^\r\n]+)/im.exec(manifest)?.[1].trim();
      if (!namespace || /[:,\s]/.test(namespace)) throw Error('Expected sg_component_libs_provided in manifest');
      const compiler = new PreviewCompiler(manifest, true);
      const components = compileComponents(files, compiler, namespace);
      if (!components.count) throw Error('Expected XML components under components/');
      // Two local URIs can supply the same package. Share the compiled
      // definitions, but let each loader and each instance own its state.
      const code = '(()=>{' + compiler.code + '\nreturn ' + components.code + ';})()';
      const previous = providers.get(code);
      entries.push(key + '=' + (previous ?? code));
      if (!previous) {
        providers.set(code, key);
        functions += compiler.functions;
      }
      delete assets[path];
    } catch (error) {
      entries.push(key + '={error:' + JSON.stringify((error as Error).message) + '}');
    }
  }
  const code = entries.length ? '(()=>{const files={};' + entries.join(';') + ';return files;})()' : '{}';
  return { code, functions };
}
