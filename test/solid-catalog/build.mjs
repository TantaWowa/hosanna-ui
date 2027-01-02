// Build directly from an external rsg-sdk checkout. Do not copy the applications into the SDK.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const [location, ...args] = process.argv.slice(2);
if (!location) throw new Error('Pass a Roku rsg-sdk checkout followed by one or more example names');
const external = args[0] === '--app';
if (external && (!args[1] || args[1].startsWith('--') || args.length > 3 ||
    (args[2] !== undefined && args[2] !== '--app-launch-beacon'))) {
  throw new Error('Expected --app <project-directory> [--app-launch-beacon]');
}
const selected = external ? ['external-app'] : args;
const sdk = resolve(location);
const examples = join(sdk, 'examples');
const dest = resolve(process.env.SOLID_OUTPUT ?? join(root, 'test-results/solid-catalog'));
mkdirSync(dest, { recursive: true });
const filesUnder = dir => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile()).map(f => join(f.parentPath, f.name)).sort();
const text = file => readFileSync(file, 'utf8');
const save = (file, value) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, undefined, 2) + '\n');
};
const examplesFiles = external ? [] : filesUnder(examples);
const entries = new Map(examplesFiles.filter(file => /\/src\/(?:[^/]+\/)?index\.tsx?$/.test(file) &&
  !file.includes('dcl/brs-dcl/')).map(file => [relative(examples, file).replace(/\/src\//, '/').replace(/\/index\.tsx?$/, ''), file]));
if (external) {
  const candidates = ['index.ts', 'index.tsx'].map(file => resolve(args[1], 'src', file)).filter(existsSync);
  if (candidates.length !== 1) throw new Error('Expected exactly one src/index.ts or src/index.tsx in ' + args[1]);
  entries.set('external-app', candidates[0]);
}
for (const file of examplesFiles) {
  if (!/\/roku-config-[\w-]+\.ts$/.test(file)) continue;
  const entry = text(file).match(/entryPoint:\s*["'](src\/index-[\w-]+\.tsx?)["']/)?.[1];
  if (!entry) continue;
  entries.set(relative(examples, dirname(file)) + '/' + basename(file, '.ts').slice('roku-config-'.length), join(dirname(file), entry));
}
const controls = new Map([['brightscript-only', 'brightscript-only'], ['dcl/brs-dcl', 'dcl/brs-dcl/pkg']]);
const platform = 'src/hosanna-bridge-targets/common/sg-api.ts';
const config = JSON.parse(text(join(here, '../solid-anchors/hsconfig.json')));

function archive(channel, id, metadata) {
  const contents = {};
  for (const file of filesUnder(channel)) {
    const key = relative(channel, file);
    if (!/^(manifest|LICENSE|licenses\/rsg-sdk\/LICENSE)$|\.(brs|xml|png|jpe?g|webp|gif|ttf|otf|wav|mp3|aac)$/i.test(key) &&
        ! /^(data|keyboards)\/.+\.(json|txt)$/i.test(key)) continue;
    contents[key] = readFileSync(file);
  }
  writeFileSync(join(dest, id + '.zip'), zipSync(contents, { mtime: new Date(2000, 0, 1) }));
  save(join(dest, id + '.json'), metadata);
  console.log('Packaged', id + '.zip');
}

// Prefer each upstream icon and splash. Some test entries omit the mandatory HD icon.
function artwork(channel, source = '') {
  const result = [];
  for (const match of source.matchAll(/^\s*((?:mm_icon_focus|splash_screen)_(?:f?hd)):\s*["']pkg:\/(images\/[\w.-]+)["']/gm)) {
    if (existsSync(join(channel, match[2]))) result.push(match[1] + '=pkg:/' + match[2]);
  }
  for (const size of ['hd', 'fhd']) {
    if (result.some(entry => entry.startsWith('mm_icon_focus_' + size + '='))) continue;
    const icon = 'images/app-icon-' + size + '.png';
    if (!existsSync(join(channel, icon))) cpSync(join(examples, 'baseline-app/pkg', icon), join(channel, icon));
    result.push('mm_icon_focus_' + size + '=pkg:/' + icon);
  }
  if (!result.some(entry => entry.startsWith('splash_screen_hd='))) {
    const splash = 'images/splash_hd.jpg';
    if (!existsSync(join(channel, splash))) cpSync(join(examples, 'baseline-app/pkg', splash), join(channel, splash));
    result.push('splash_screen_hd=pkg:/' + splash);
  }
  return result;
}

function compileControl(name) {
  const id = name.replaceAll('/', '-');
  const build = mkdtempSync(join(dest, id + '-'));
  const channel = join(build, 'channel');
  const folder = join(examples, controls.get(name));
  console.log('Building', name, 'in', build);
  const library = name === 'dcl/brs-dcl';
  for (const directory of library ? ['source', 'components', 'images'] : ['components', 'images']) {
    if (existsSync(join(folder, directory))) cpSync(join(folder, directory), join(channel, directory), { recursive: true });
  }
  cpSync(join(sdk, 'LICENSE'), join(channel, 'LICENSE'));
  let manifest = text(join(folder, 'manifest'));
  if (library) manifest += '\nhidden=1';
  else {
    // Run the uncompiled Scene in the same input-aware host as the Solid examples.
    save(join(channel, 'source/Main.brs'), text(join(here, 'Main.brs')).replaceAll('__SCENE__', 'MainScene'));
    manifest = manifest.replace(/^title=.*$/m, 'title=HSC ' + id) + '\nsupports_input_launch=1\n' + artwork(channel).join('\n');
  }
  save(join(channel, 'manifest'), manifest + '\nrsg_version=1.3\n');
  archive(channel, id, { name, build, control: true, inputs: [], requires: [] });
}

function compile(name) {
  if (controls.has(name)) return compileControl(name);
  const entry = entries.get(name);
  if (!entry) throw new Error('Unknown example ' + name);
  const pkg = external ? resolve(args[1]) : entry.slice(0, entry.indexOf('/src/'));
  const id = name.replaceAll('/', '-');
  const build = mkdtempSync(join(dest, id + '-'));
  const channel = join(build, 'channel');
  const generated = join(build, 'src/solid');
  console.log('Building', name, 'in', build);
  execFileSync(process.execPath, [join(root, 'packages/tools/dist/cli.js'), 'generate:solid', entry, '--project', '--source-map',
    '--outDir', generated], { cwd: build, stdio: 'inherit' });
  const project = JSON.parse(text(join(generated, 'solid-project.json')));
  const runtime = ['solid.ts', 'properties.ts', 'navigation.ts', 'bindings.ts'];
  if (project.requires.some(k => k.endsWith(':getDCLComponent') || k.endsWith(':getComponentLibraryFactory'))) runtime.push('libraries.ts');
  if (project.requires.includes('hosanna:device')) runtime.push('device.ts');
  if (project.requires.includes('hosanna:resources')) runtime.push('resources.ts');
  if (project.requires.includes('hosanna:fetch')) runtime.push('fetch.ts');
  if (project.requires.some(k => k.startsWith('@roku-sdk/slideshow'))) runtime.push('slideshow.ts');
  if (project.requires.some(k => k.startsWith('@roku-sdk/flex-grid'))) runtime.push('flex-grid.ts');
  const support = runtime.map(file => 'src/hosanna-solid/' + file);
  const asyncRuntime = project.requires.includes('hosanna:async');
  if (asyncRuntime) {
    support.push('src/hosanna-bridge-core/closure-pool.ts', 'src/hosanna-bridge-core/Promises.ts');
  }
  if (project.requires.includes('hosanna:date')) support.push('src/hosanna-bridge-core/hs-date.ts');
  // Promises.ts also declares PortPromise. Resolve its types without including
  // the renderer's timer service in the standalone BrightScript bundle.
  const promiseTypes = asyncRuntime
    ? ['src/hosanna-bridge-core/decorators.ts', 'src/hosanna-bridge-core/TimerService.ts'] : [];
  for (const file of [...support, ...promiseTypes, platform, 'src/hosanna-bridge-core/brs-api.ts',
    'src/hosanna-ui/globals.d.ts']) cpSync(join(root, file), join(build, file));
  const xml = project.anchors.map(anchor => 'solid/' + anchor.name + '.xml');
  // HSC needs the imported roLongInteger brand in its file list to keep
  // parameter reads in HsDate consistent with their BrightScript signatures.
  const typeFiles = project.requires.includes('hosanna:date') ? ['src/hosanna-bridge-core/brs-api.ts'] : [];
  const files = [...typeFiles, platform, ...support,
    ...project.files.map(file => 'src/solid/' + file), ...xml.map(file => 'src/' + file)];
  save(join(build, 'hsconfig.json'), { ...config, files,
    transpileOptions: { ...config.transpileOptions, ...project.transpileOptions },
    sourceGenerationOptions: { ...config.sourceGenerationOptions,
      xmlScriptTemplates: xml.map(path => ({ ...config.sourceGenerationOptions.xmlScriptTemplates[0], path })) } });
  save(join(build, 'tsconfig.json'), {
    extends: join(root, 'tsconfig.roku.json'),
    compilerOptions: { rootDir: 'src', noResolve: false, paths: { '@hs-src/*': ['./src/*'] } },
    include: ['src/solid/**/*.ts', 'src/hosanna-ui/globals.d.ts', ...support],
    exclude: [], // The framework excludes index.ts barrels. Here index.ts is an application entry.
  });
  execFileSync(join(root, 'node_modules/.bin/hsc'), ['--project', 'hsconfig.json'], { cwd: build, stdio: 'inherit' });
  const copy = (from, to) => {
    if (existsSync(from)) cpSync(from, join(channel, to), { recursive: true });
  };
  // The local preview can follow HSC's embedded TS through these sidecars.
  // archive() packages only the channel files allowed above.
  for (const file of project.files) copy(join(generated, file + '.map'), 'src/solid/' + file + '.map');
  if (asyncRuntime) {
    cpSync(join(root, 'src/hosanna-bridge-targets/roku/solid/HsSolidAsync.brs.template'),
      join(channel, 'components/solid/HsSolidAsync.brs'));
  }
  if (project.requires.includes('hosanna:fetch')) {
    // Ordinary Hosanna projects glob src/**/*.xml and src/**/*.brs. Only
    // materialize this Task in a standalone Solid channel that requests it.
    for (const file of ['HsSolidFetch.xml', 'HsSolidFetch.brs']) {
      cpSync(join(root, 'src/hosanna-bridge-targets/roku/solid', file + '.template'), join(channel, 'components/solid-fetch', file));
    }
  }
  copy(join(pkg, 'pkg/data'), 'data');
  copy(join(pkg, 'pkg/fonts'), 'fonts');
  copy(join(pkg, 'pkg/images'), 'images');
  copy(join(pkg, 'pkg/components'), 'components');
  copy(join(pkg, 'src/compiled-components'), 'components');
  if (external) {
    // Attribute the SDK components separately from the application's own license.
    copy(join(pkg, 'LICENSE'), 'LICENSE');
    copy(join(sdk, 'LICENSE'), 'licenses/rsg-sdk/LICENSE');
  } else copy(existsSync(join(pkg, 'LICENSE')) ? join(pkg, 'LICENSE') : join(sdk, 'LICENSE'), 'LICENSE');
  for (const file of filesUnder(join(pkg, 'src'))) {
    if (/\.(png|webp|jpe?g|ttf|otf|gif|wav|mp3|aac)$/i.test(file)) copy(file, (/\.[ot]tf$/i.test(file) ? 'fonts/' : 'images/') + basename(file));
  }
  const components = join(sdk, 'packages/components/src/xml-components');
  if (project.requires.includes('hosanna:glyphs')) {
    const glyphs = {};
    const constants = text(join(sdk, 'packages/components/src/glyphs.ts'));
    for (const match of constants.matchAll(/^export const (\w+) = ("[^"]*");/gm)) glyphs[match[1]] = JSON.parse(match[2]);
    save(join(channel, 'data/roku-glyphs.json'), glyphs);
  }
  for (const key of project.requires) {
    if (key.startsWith('@roku-sdk/components/kdfs:')) {
      const file = key.split(':')[1] + '.keyboard.json';
      copy(join(components, 'keyboards', file), 'keyboards/' + file);
    }
  }
  if (project.requires.includes('@roku-sdk/components:BoundingTracker')) copy(join(components, 'bounding-tracker'), 'components/bounding-tracker');
  if (project.requires.some(k => /:(CustomKeyboard|Dynamic(KeyGrid|Keyboard|MiniKeyboard|PinPad))$/.test(k))) {
    for (const file of readdirSync(join(components, 'keyboards'))) {
      if (/\.(xml|brs)$/i.test(file)) copy(join(components, 'keyboards', file), 'components/keyboards/' + file);
    }
  }
  if (project.requires.includes('@roku-sdk/components:ListPanel')) copy(join(components, 'managed-list-panel'), 'components/managed-list-panel');
  if (project.requires.some(k => k.endsWith(':KeyHandler'))) copy(join(components, 'keyhandler'), 'components/keyhandler');
  if (project.requires.some(k => /:Focusable(Group)?$/.test(k))) copy(join(components, 'focus'), 'components/focus');
  if (project.anchors.some(a => a.base === 'FocusBoundaryBaseShim')) {
    copy(join(sdk, 'packages/navigation/src/focus-boundary/xml-components/focus-boundary-base'), 'components/solid-focus');
  }
  const scenes = filesUnder(join(channel, 'components')).filter(file => file.endsWith('.xml')).map(file =>
    text(file).match(/<component\s+name\s*=\s*["']([^"']+)["'][^>]*extends\s*=\s*["']Scene["']/i)?.[1]).filter(Boolean);
  const configFile = join(pkg, 'roku-config.ts');
  const upstreamConfig = existsSync(configFile) ? text(configFile) : '';
  const library = upstreamConfig.match(/sg_component_libs_provided:\s*["']([\w-]+)["']/)?.[1];
  if (library && !scenes.length) {
    save(join(channel, 'manifest'), ['title=' + library, 'major_version=1', 'minor_version=0', 'build_version=1',
      'rsg_version=1.3', 'ui_resolutions=fhd', 'sg_component_libs_provided=' + library, 'hidden=1', ''].join('\n'));
    return archive(channel, id, { name, build, library, ...project });
  }
  if (scenes.length !== 1) throw new Error(name + ' expected one upstream scene, found ' + scenes.join(', '));
  let host = text(join(here, 'Main.brs')).replaceAll('__SCENE__', scenes[0]);
  if (external && args[2] === '--app-launch-beacon') {
    const launch = /^ *scene\.signalBeacon\("AppLaunchComplete"\) *\r?\n/m;
    if (!launch.test(host)) throw new Error('Missing launch signal in the catalog host');
    host = host.replace(launch, '');
  }
  save(join(channel, 'source/Main.brs'), host);
  const images = artwork(channel, upstreamConfig);
  const resolution = upstreamConfig.match(/ui_resolutions:\s*["'](hd|fhd)["']/)?.[1];
  const baseManifest = join(pkg, 'pkg/manifest');
  const libraries = existsSync(baseManifest) ? text(baseManifest).match(/^dcl_channel_ids=[\w:,-]+/m) : undefined;
  save(join(channel, 'manifest'), [
    'title=HSC ' + id, 'major_version=1', 'minor_version=0', 'build_version=1', 'rsg_version=1.3', 'run_as_process=1',
    'supports_input_launch=1', 'ui_resolutions=' + (resolution ?? 'fhd'), 'uri_resolution_autosub=*,sd,hd,fhd', 'splash_color=0x000000FF',
    'splash_min_time=1', ...images, ...libraries ?? [], '',
  ].join('\n'));
  archive(channel, id, { name, build, scene: scenes[0], ...project });
}

const all = [...entries.keys(), ...controls.keys()].sort();
if (selected[0] === '--list') console.log(all.join('\n'));
else for (const name of selected.length ? selected : all) {
  try { compile(name); } catch (error) {
    console.error('Build failed', name, error.message);
    process.exitCode = 1;
  }
}
