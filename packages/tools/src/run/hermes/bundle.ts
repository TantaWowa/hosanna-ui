import { access, readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { groupBindings } from './bindings.js';
import { resolveLazyInjectFromHsconfig, transformEagerInjectSource } from '../../vite-inject.js';

export interface HermesOptions {
  project: string;
  input: string;
  sdk: string;
  entry: string;
  factory: boolean;
  diagnostics: boolean;
  optimizeOnDevice?: boolean;
  output: string;
}

interface LayerPlugin {
  onResolve(options: { filter: RegExp }, resolve: () => { path: string }): void;
  onLoad(options: { filter: RegExp }, load: (args: { path: string }) => Promise<{ contents: string; loader: string } | undefined>): void;
}

function classRegistry(map: Record<string, string>): string {
  const imports: string[] = [];
  const keys = Object.entries(map).map(([key, value], index) => {
    const [file, name] = value.split(',');
    if (!file || !name || !/^[\w$]+$/.test(name)) throw new Error('Invalid classMap entry for ' + key);
    imports.push('import { ' + name + ' as View' + index + ' } from ' + JSON.stringify(file));
    return JSON.stringify(key) + ': View' + index;
  });
  return imports.join(';\n') + ';\nexport const classes = {' + keys.join(',') + '};';
}

export function layerRoot(project: string) {
  return path.resolve(project, 'src/hosanna-bridge-targets/roku/hermes');
}

// Resolve references in the same packaged config as the font. A brand may
// use a different face for the same key, so keep every available variant.
function fontUri(config: unknown, uri: string): string | undefined {
  const seen = new Set<string>();
  while (uri.startsWith('~')) {
    if (seen.has(uri)) return undefined;
    seen.add(uri);
    let value: unknown = config;
    for (const part of uri.slice(1).split('.')) {
      if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, part)) return undefined;
      value = (value as Record<string, unknown>)[part];
    }
    if (typeof value !== 'string') return undefined;
    uri = value;
  }
  return uri;
}

// A newly created TM Font cannot be measured until a transaction has
// committed. Resolve packaged font keys before the first screen mounts.
export async function packageResources(input: string) {
  const meta = path.join(input, 'assets/meta');
  const classes: Record<string, string> = Object.create(null);
  const keys = new Set<string>();
  for (const file of await readdir(meta)) {
    if (!/^app\.config(?:\.[\w-]+)*\.json$/.test(file)) continue;
    const config = JSON.parse(await readFile(path.join(meta, file), 'utf8'));
    // A brand or TV overlay can contribute classes absent from the base
    // config. Keep one constructor per name regardless of enumeration order.
    for (const [name, spec] of Object.entries<string>(config.classMap ?? {})) {
      if (classes[name] && classes[name] !== spec) throw new Error('Ambiguous classMap entry for ' + name);
      classes[name] = spec;
    }
    for (const value of Object.values<string | { uri: string; size: number }>(config.theme?.fonts ?? {})) {
      const key = typeof value === 'string' ? value : fontUri(config, value?.uri ?? '') + ',' + value?.size;
      if (/^pkg:\/assets\/[^,]+,\s*\d+$/.test(key)) keys.add(key.replace(/,\s+/, ','));
    }
  }
  const found: string[] = [];
  for (const key of keys) {
    const file = key.split(',')[0].slice(5);
    if (file.split('/').includes('..')) continue;
    if (await access(path.join(input, file)).then(() => true, () => false)) found.push(key);
  }
  return { classes, fonts: found };
}

// Use the pointer names emitted by this exact HSC build. Module suffixes can
// change when the source graph changes. Never run a Task callback on the UI.
export async function taskPointers(input: string) {
  const result: Record<string, string> = Object.create(null);
  let canStopMain = false;
  let timerLoop = false;
  const pattern = /__hs_m_(\w+)\(\)\.__hs_getFunctionPointer\("(\w+)"\)/g;
  // HSC 1.61 also emits direct exported callbacks inside small records
  // and object literals. Only accept a forwarding wrapper for the Task field.
  const postProcess = /"postProcessFunction"\s*[:,]\s*hs_function_create\(function\(arguments\)\s+return __hs_m_(\w+)\(\)\.(\w+)\(arguments\[0\]\)\s+end function/g;
  for (const dir of ['source', 'components']) {
    const root = path.join(input, dir);
    for (const file of await readdir(root, { recursive: true })) {
      if (!file.endsWith('.brs')) continue;
      const code = await readFile(path.join(root, file), 'utf8');
      if (dir === 'source' && /^\s*(?:else\s+)?if\s+command\.command\s*=\s*"UseSceneClock"/im.test(code)) canStopMain = true;
      // All three loop definitions can be present. Check the selected call.
      if (dir === 'source' && /^\s*m\.runTimerDrivenLoop\(\)\s*$/im.test(code)) timerLoop = true;
      for (const [, module, name] of [...code.matchAll(pattern), ...code.matchAll(postProcess)]) {
        const pointer = module + '.' + name;
        if (result[name] && result[name] !== pointer) throw new Error('Ambiguous Task pointer ' + name);
        result[name] = pointer;
      }
    }
  }
  if (!canStopMain) throw new Error('Rebuild the native package with a Roku loop that handles UseSceneClock');
  if (!timerLoop) throw new Error('Hermes requires a native timer-loop build');
  return result;
}

/** Only this command resolves the JS layer. HSC never needs an SDK or a JS build flag. */
export async function bundleApp(options: HermesOptions): Promise<string> {
  const { project, input, sdk, diagnostics } = options;
  const root = layerRoot(project);
  const sdkRequire = createRequire(path.resolve(sdk, 'package.json'));
  const { build } = sdkRequire('esbuild');
  const [file, name] = options.entry.split('#');
  if (!file || !name || !/^[\w$]+$/.test(name)) throw new Error('Pass --entry path/to/module.ts#Export');
  const entry = path.resolve(project, file);
  const resources = await packageResources(input);
  const config = JSON.parse(await readFile(path.resolve(project, 'tsconfig.roku.json'), 'utf8'));
  // Only the opt-in layer uses Roku's type definitions. Resolve them from
  // the chosen SDK project, keeping consumer dependencies unchanged.
  const compilerOptions = {
    ...config.compilerOptions, baseUrl: project, useDefineForClassFields: false,
    paths: {
      ...config.compilerOptions.paths,
      '@hs-platform/RokuSdk': [sdkRequire.resolve('@roku-sdk/interfaces')],
      '@hs-platform/RokuTree': [sdkRequire.resolve('@roku-sdk/interfaces/tm/v1')],
    },
  };
  const lazyInject = resolveLazyInjectFromHsconfig(project);
  // These owners use the Roku flag for SceneGraph presentation, including
  // compiled nine-patch Posters and RTL text. Their bodies are plain TS.
  const nativePresentation = new Set([
    'lib/FragmentFocusStyle.ts', 'lib/MeasurementUtils.ts', 'lib/shapes/ShapeLoader.ts',
    'views/lib/ViewFragmentProvider.ts', 'views/primitives/Shape.ts', 'views/primitives/Label.ts',
  ].map(file => path.resolve(project, 'src/hosanna-ui', file)));
  const layers = {
    name: 'hosanna-roku-ui',
    setup(builder: LayerPlugin) {
      builder.onResolve({ filter: /^@hs-platform\/PlatformAppInitializer$/ }, () => ({
        path: path.join(root, 'AppInitializer.mts'),
      }));
      builder.onResolve({ filter: /^@hs-src\/hosanna-bridge-lib\/decorators$/ }, () => ({
        path: path.join(root, 'decorators.mts'),
      }));
      // The generated command registry and all handler implementations are owned by HSC.
      builder.onResolve({ filter: /^@hs-generated-async\/AsyncManager-generated-map$/ }, () => ({
        path: path.join(root, 'Task.mts'),
      }));
      builder.onLoad({ filter: /\.tsx?$/ }, async ({ path: filePath }) => {
        const source = await readFile(filePath, 'utf8');
        const result = source.includes('@inject') ? transformEagerInjectSource(source, { filePath, lazyInject }) : undefined;
        const presentation = nativePresentation.has(filePath);
        if (!presentation && !result) return;
        const contents = (presentation ? 'const __ROKU__ = true;\n' : '') + (result?.code ?? source);
        return { contents, loader: filePath.endsWith('.tsx') ? 'tsx' : 'ts' };
      });
    },
  };
  // __ROKU__ selects BrightScript intrinsics. The JS build uses the same Roku service
  // map with the TypeScript method bodies, independent of the browser emulator.
  const define: Record<string, string> = {
    __PROD__: 'true', __DEV__: 'false', __WEB__: 'false', __ROKU__: 'false', window: 'undefined',
    __ROKU_RENDER_LOOP_EVENT__: 'false', __ROKU_RENDER_LOOP_MAIN_THREAD__: 'false',
    __REMOTE_DEBUG_SCREEN_RECORDING__: 'false', __REMOTE_DEBUG_CV_RECORDING__: 'false',
    __REMOTE_LOGGING__: 'false', __PERF_TRACE_CV__: 'false', __PERF_LOG_CV__: 'false',
    __SCROLL_JANK_TELEMETRY__: 'false', __HERMES_DIAGNOSTICS__: String(diagnostics),
    hosannaNativeTaskPointers: JSON.stringify(await taskPointers(input)),
    hosannaPackagedFontKeys: JSON.stringify(resources.fonts),
  };
  if (diagnostics) define['console.error'] = 'reportHosannaError';
  const source = [
    'import { ' + name + ' as Entry } from ' + JSON.stringify(entry),
    classRegistry(resources.classes),
    'export { start, intern } from "./Runtime.mts"',
    'export function createApp(scene, args) { return ' + (options.factory ? '' : 'new ') + 'Entry(scene, args); }',
  ].join(';\n');
  const result = await build({
    absWorkingDir: project,
    stdin: { contents: source, resolveDir: root, loader: 'ts' },
    write: false, bundle: true, format: 'esm', target: 'es2020', tsconfigRaw: { compilerOptions },
    plugins: [layers], define, preserveSymlinks: true, keepNames: true, minifySyntax: true,
    inject: diagnostics ? [path.join(root, 'diagnostics.mts')] : [],
    pure: ['console.debug', 'console.info', 'console.time', 'console.timeEnd', 'console.log'],
    supported: { 'import-meta': true },
    logLevel: 'silent',
  });
  return groupBindings(result.outputFiles[0].text);
}
