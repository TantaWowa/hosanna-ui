// Compile real SDK sources out of tree. Do not vendor example applications or change their TSX.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const sdk = process.argv[2];
if (!sdk) throw new Error('Pass the path to a Roku rsg-sdk checkout');
const out = join(root, 'test-results/solid-anchors');
mkdirSync(out, { recursive: true });

for (const [example, component, title] of [
  ['baseline-app', 'baseline-app', 'Baseline App'],
  ['extends-example', 'ts-custom-button', 'Extends Example'],
]) {
  const app = resolve(sdk, 'examples', example);
  const entry = join(app, 'src/components', component + '.tsx');
  const build = mkdtempSync(join(out, example + '-'));
  const channel = join(build, 'channel');
  console.log('Compiling', entry, 'in', build);
  const run = (tool, ...args) => execFileSync(join(root, 'node_modules/.bin', tool), args, { cwd: build, stdio: 'inherit' });
  run('hst', 'generate:solid', entry, '--outDir', 'src/solid');
  for (const file of [
    'src/hosanna-solid/anchor.ts', 'src/hosanna-bridge-targets/common/sg-api.ts',
    'src/hosanna-bridge-core/brs-api.ts', 'src/hosanna-ui/globals.d.ts',
  ]) cpSync(join(root, file), join(build, file));
  cpSync(join(here, 'hsconfig.json'), join(build, 'hsconfig.json'));
  writeFileSync(join(build, 'tsconfig.json'), JSON.stringify({
    extends: join(root, 'tsconfig.roku.json'),
    compilerOptions: { rootDir: 'src', noResolve: false, paths: { '@hs-src/*': ['./src/*'] } },
    include: ['src/solid/*.ts', 'src/hosanna-ui/globals.d.ts'],
  }));
  run('hsc', '--project', 'hsconfig.json');

  cpSync(join(app, 'pkg/images'), join(channel, 'images'), { recursive: true });
  cpSync(join(here, 'Main.brs'), join(channel, 'source/Main.brs'));
  cpSync(join(app, 'src/compiled-components'), join(channel, 'components'), { recursive: true });
  cpSync(join(app, 'LICENSE'), join(channel, 'LICENSE'));
  writeFileSync(join(channel, 'manifest'), [
    'title=' + title, 'major_version=1', 'minor_version=0', 'build_version=0',
    'rsg_version=1.3', 'run_as_process=1', 'supports_input_launch=1', 'ui_resolutions=fhd', 'splash_color=0x000000FF', 'splash_min_time=1',
    'mm_icon_focus_hd=pkg:/images/app-icon-hd.png', 'mm_icon_focus_fhd=pkg:/images/app-icon-fhd.png',
    'splash_screen_hd=pkg:/images/splash_hd.jpg', '',
  ].join('\n'));
  const files = {};
  for (const file of readdirSync(channel, { withFileTypes: true, recursive: true })) {
    if (!file.isFile() || !/^(manifest|LICENSE)$|\.(brs|xml|png|jpg)$/.test(file.name)) continue;
    const path = join(file.parentPath, file.name);
    files[relative(channel, path).replaceAll('\\', '/')] = readFileSync(path);
  }
  const zip = join(out, example + '.zip');
  writeFileSync(zip, zipSync(files, { mtime: new Date(2000, 0, 1) }));
  console.log('Packaged', zip);
}
