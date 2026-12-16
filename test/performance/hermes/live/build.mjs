import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { bundleScreen } from './compile-screen.mjs';

const here = import.meta.dirname;
const repo = path.resolve(here, '../../../..');
const [output, sdk, option] = process.argv.slice(2);
const samples = option === '--samples';
if (!output || !sdk || process.argv.length !== (samples ? 5 : 4)) throw new Error('Supply a new external output directory and the Roku SDK directory, optionally --samples');
const dir = path.resolve(output);
if (dir.startsWith(repo + '/') || dir === repo) throw new Error('Keep all build output outside the repository');
const hsc = path.join(dir, 'hsc');
const pkg = path.join(hsc, 'platforms/roku/src');
const scenePath = 'components/hosanna-ui/app-roku/HosannaApp.xml';
const run = (cwd, exe, ...args) => execFileSync(exe, args, { cwd, stdio: 'inherit' });

await mkdir(dir);
await mkdir(hsc);
await cp(path.resolve(here, '../../app'), hsc, {recursive: true, filter: file =>
  !['dist', 'node_modules', 'src-generated', 'test-results', 'app-src', 'src'].includes(path.basename(file)) });
await cp(path.resolve(here, '../../app/platforms/roku/src/manifest'), path.join(pkg, 'manifest'));
await symlink(path.join(repo, 'node_modules'), path.join(hsc, 'node_modules'), 'dir');
await cp(path.join(repo, 'src'), path.join(hsc, 'src'), {recursive: true});
await cp(path.join(here, 'app'), path.join(hsc, 'src/live'), {recursive: true});
const stageAssets = samples ? await (await import('./samples/stage.mjs')).stageSamples(path.join(repo, 'rigs'), dir) : undefined;
run(hsc, 'npx', '--no-install', 'hst', 'generate:all', '--rootFolder', './src');
run(hsc, 'npx', '--no-install', 'hst', 'build', 'roku', 'prod', 'device', '--shape-delivery', 'embedded',
  '--font-delivery', 'embedded', '--hsc-project', 'platforms/hsconfig-roku.prod.json',
  '--source-root', './platforms/roku/src', '--non-interactive');
if (stageAssets) await stageAssets(pkg);
await cp(path.join(hsc, 'src/live/sky.json'), path.join(pkg, 'sky.json'));
await writeFile(path.join(pkg, 'live-title.txt'), samples ? 'mixed' : 'THE NIGHT SKY');

async function host(dest, driver) {
  const main = await readFile(path.join(here, '../app/source/Main.brs'), 'utf8');
  await writeFile(path.join(dest, 'source/main.brs'), main.replace('ReplayScene', 'LiveScene'));
  const scene = await readFile(path.join(here, 'host/LiveScene.xml'), 'utf8');
  const generated = await readFile(path.join(pkg, scenePath), 'utf8');
  const scripts = driver === 'Hsc' ? [...new Set(generated.match(/<script [^>]+\/>/g))] :
    ['<script type="text/brightscript" uri="pkg:/components/TaskBridge.brs"/>'];
  scripts.push('<script type="text/brightscript" uri="pkg:/components/Driver.brs"/>');
  if (driver === 'Hermes') await cp(path.join(here, 'task/TaskBridge.brs'), path.join(dest, 'components/TaskBridge.brs'));
  await writeFile(path.join(dest, 'components/LiveScene.xml'), scene.replace('<!-- DRIVER -->', scripts.join('\n')));
  const common = await readFile(path.join(here, 'host/LiveScene.brs'), 'utf8');
  const check = await readFile(path.join(here, samples ? 'samples/Check.brs' : 'host/SkyCheck.brs'), 'utf8');
  await writeFile(path.join(dest, 'components/LiveScene.brs'), common + '\n' + check);
  await cp(path.join(here, 'host', driver + '.brs'), path.join(dest, 'components/Driver.brs'));
}
await host(pkg, 'Hsc');

// Type-check the source before esbuild erases types. The SDK then checks the
// anchor entry point separately in its own runtime type environment.
const base = JSON.parse(await readFile(path.join(hsc, 'tsconfig.json'), 'utf8'));
const rokuConfig = JSON.parse(await readFile(path.join(hsc, 'tsconfig.roku.json'), 'utf8'));
const sdkRequire = createRequire(path.resolve(sdk, 'package.json'));
base.compilerOptions.baseUrl = hsc;
base.compilerOptions.types = [];
Object.assign(base.compilerOptions.paths, rokuConfig.compilerOptions.paths, {
  '@roku-sdk/interfaces/tm/v1': [sdkRequire.resolve('@roku-sdk/interfaces/tm/v1')],
});
base.include = ['src/live/**/*', 'src/**/*.d.ts', path.join(here, 'renderer/Runtime.ts')];
base.exclude = [];
await writeFile(path.join(hsc, 'tsconfig.live.json'), JSON.stringify(base));
run(hsc, path.join(repo, 'node_modules/.bin/tsc'), '--noEmit', '-p', 'tsconfig.live.json');

const flags = JSON.parse(await readFile(path.join(hsc, 'platforms/hsconfig-roku.prod.json'), 'utf8')).buildFlags;
// __ROKU__ selects HSC-only BrightScript intrinsics. Use the TS bodies with
// the Roku service map. No DOM or browser SceneGraph implementation.
const define = { __PROD__: 'true', window: 'undefined', __LIVE_SYSTEM_FONT_SIZES__: String(samples) };
for (const name in flags) define['__' + name + '__'] = 'false';
const js = path.join(dir, 'hermes');
await mkdir(path.join(js, 'src'), {recursive: true});
const { source } = await bundleScreen({
  entryPoints: [path.join(here, 'renderer/Runtime.ts')],
  tsconfig: path.join(hsc, 'tsconfig.roku.json'), define,
});
await writeFile(path.join(js, 'src/screen.js'), source);

await symlink(path.resolve(sdk, 'node_modules'), path.join(js, 'node_modules'), 'dir');
await cp(path.join(here, 'renderer/roku-config.ts'), path.join(js, 'roku-config.ts'));
await cp(path.join(here, 'renderer/bootstrap.ts'), path.join(js, 'src/bootstrap.ts'));
await writeFile(path.join(js, 'tsconfig.json'), JSON.stringify({
  extends: '@roku-sdk/rsg-ts/tsconfig.json',
  compilerOptions: { rootDir: 'src', baseUrl: '.', allowJs: true }, include: ['src/**/*'],
}));
await writeFile(path.join(js, 'package.json'), JSON.stringify({name:'hosanna-live',private:true,type:'module'}));
const dest = path.join(js, 'pkg');
await cp(pkg, dest, {recursive:true, filter: file => !file.endsWith(scenePath)});
await host(dest, 'Hermes');
if (samples) await cp(path.join(here, 'samples/LiveLabel.xml'), path.join(dest, 'components/LiveLabel.xml'));
run(js, path.resolve(sdk, 'node_modules/.bin/rk'), 'build', '--local', '--release', '--no-drop-console', '--no-source-map');
