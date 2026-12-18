import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { bundleApp, layerRoot, type HermesOptions } from './bundle.js';

export function rendererManifest(source: string, optimizeOnDevice = false): string {
  if (/^\s*ts_path\s*=/im.test(source)) throw new Error('Expected a native HSC input package');
  if (!/^\s*title\s*=/im.test(source)) throw new Error('Expected a Roku package manifest');
  const lines = source.trimEnd().split(/\r?\n/)
    .filter(line => !/^\s*(rsg_version|enable_hermes_optimization)\s*=/i.test(line));
  lines.push('rsg_version=2.0', 'ts_path=pkg:/source/compiled/index.js');
  if (optimizeOnDevice) lines.push('enable_hermes_optimization=1');
  return lines.join('\n') + '\n';
}

function inside(dir: string, file: string) {
  const relative = path.relative(dir, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function checkPaths(options: HermesOptions) {
  const input = await realpath(options.input);
  const parent = await realpath(path.dirname(options.output));
  const output = path.join(parent, path.basename(options.output));
  // Keep experimental output out of subsequent native builds, including assets/**.
  // A symlink can lead back into the project or out to the linked framework.
  const project = await realpath(options.project);
  const sdkSource = path.resolve(await realpath(layerRoot(options.project)), '../../..');
  if (inside(input, output) || inside(options.project, path.resolve(options.output)) ||
      inside(project, output) || inside(sdkSource, output)) {
    throw new Error('Choose a new output outside the application, framework source and native package');
  }
  const entries = await readdir(input, { recursive: true, withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) throw new Error('Use a materialized HSC build without symlinks');
    if (/^(HosannaHermes\.brs|HosannaLabel\.xml|HosannaRenderer\.xml)$/i.test(entry.name)) {
      throw new Error('Renderer file already exists in the native package: ' + entry.name);
    }
  }
  return { input, output };
}

function table(name: string, values: string[]) {
  if (values.some(item => /["\r\n]/.test(item))) throw new Error('Invalid value in ' + name);
  return '\nfunction ' + name + '()\n    return [' + values.map(s => '"' + s + '"').join(',') + ']\nend function\n';
}

async function sceneFiles(source: string) {
  const files = await readdir(path.join(source, 'components'), { recursive: true });
  const scenes: string[] = [];
  const services: string[] = [];
  let tasks = 0;
  for (const file of files.filter(name => /\.xml$/i.test(name))) {
    const full = path.join(source, 'components', file);
    const xml = await readFile(full, 'utf8');
    const header = xml.replace(/<!--[\s\S]*?-->/g, '').match(/<component\s+[^>]+>/i)?.[0] ?? '';
    const name = header.match(/\bname\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!name) continue;
    if (/^(HosannaRenderer|HosannaLabel)$/i.test(name)) throw new Error('Renderer component already exists: ' + name);
    const parent = header.match(/\bextends\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (name === 'HosannaApp' && parent === 'scene') scenes.push(full);
    if (name === 'AsyncManagerTask' && parent === 'task') tasks++;
    if (parent === 'node') services.push(name);
  }
  if (scenes.length !== 1) throw new Error('Expected exactly one HosannaApp Scene in the HSC package');
  if (tasks !== 1) throw new Error('Expected the native AsyncManagerTask in the HSC package');
  return { scene: scenes[0], services };
}

async function compile(options: HermesOptions, dir: string) {
  const modules = path.resolve(options.sdk, 'node_modules');
  const root = layerRoot(options.project);
  const source = await bundleApp(options);
  await mkdir(path.join(dir, 'src'));
  await symlink(modules, path.join(dir, 'node_modules'), 'dir');
  await writeFile(path.join(dir, 'src/app.js'), source);
  await cp(path.join(root, 'app.d.ts.template'), path.join(dir, 'src/app.d.ts'));
  await cp(path.join(root, 'bootstrap.ts.template'), path.join(dir, 'src/bootstrap.ts'));
  await writeFile(path.join(dir, 'tsconfig.json'), JSON.stringify({
    extends: '@roku-sdk/rsg-ts/tsconfig.json',
    compilerOptions: { rootDir: 'src', baseUrl: '.' }, include: ['src/**/*.ts'],
  }));
  await writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'hosanna-frontend', private: true, type: 'module' }));
  await writeFile(path.join(dir, 'roku-config.ts'), 'export default ' + JSON.stringify({
    app: { compat: false, entryPoint: 'src/bootstrap.ts', manifestEntries: {
      title: 'Hosanna', major_version: 1, minor_version: 0, build_version: 0,
      ui_resolutions: 'fhd', rsg_version: '2.0',
    } },
  }));
  execFileSync(path.join(modules, '.bin/rk'), ['build', '--local', '--release', '--no-drop-console', '--no-source-map'],
    { cwd: dir, stdio: 'inherit' });
  return path.join(dir, 'dist-build/pkg-dir/source/compiled/index.js');
}

/** Stage an independent developer package. Never patch the input or alter a regular hst build. */
export async function stageHermes(options: HermesOptions) {
  const { input, output } = await checkPaths(options);
  const manifest = rendererManifest(await readFile(path.join(input, 'manifest'), 'utf8'), options.optimizeOnDevice);
  const { scene, services } = await sceneFiles(input);
  const metadata = (await readdir(path.join(input, 'assets/meta'), { recursive: true }))
    .filter(file => file.endsWith('.json')).map(file => 'pkg:/assets/meta/' + file);
  const root = layerRoot(options.project);
  const host = await readFile(path.join(root, 'HosannaHermes.brs.template'), 'utf8');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'hosanna-roku-'));
  let owned = false;
  try {
    await mkdir(output);
    owned = true;
    const script = await compile(options, dir);
    await cp(input, output, { recursive: true, filter: file => file !== scene && file !== path.join(input, 'manifest') });
    await mkdir(path.join(output, 'source/compiled'));
    await cp(script, path.join(output, 'source/compiled/index.js'));
    await cp(path.join(root, 'HosannaApp.xml.template'), path.join(output, path.relative(input, scene)));
    await cp(path.join(root, 'HosannaLabel.xml.template'), path.join(output, 'components/HosannaLabel.xml'), {
      force: false, errorOnExist: true,
    });
    await writeFile(path.join(output, 'components/HosannaHermes.brs'),
      host + table('readHosannaMetadataPaths', metadata) + table('readHosannaServiceTypes', services), { flag: 'wx' });
    await writeFile(path.join(output, 'manifest'), manifest, { flag: 'wx' });
  } catch (error) {
    if (owned) await rm(output, { recursive: true, force: true });
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
