// Keep beta dependencies, images, packages and generated operations outside the checkout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [workload, out, sdk] = process.argv.slice(2);
const { plan, changes } = JSON.parse(await readFile(workload, 'utf8'));
// A repeated key in a property bag would silently drop an intermediate value.
for (const ops of changes) {
  const fields = ops.filter(op => op.kind === 'set').map(op => op.uid + '.' + op.name);
  assert.equal(new Set(fields).size, fields.length, 'Replay requires distinct field writes within each step');
}
const base = import.meta.dirname;
const root = path.resolve(base, '../../..');
const json = (file, data) => writeFile(file, JSON.stringify(data));
await mkdir(out);
for (const mode of ['hsc', 'hermes', 'batched']) {
  const source = path.join(base, mode === 'batched' ? 'hermes' : mode);
  const dir = path.join(out, mode);
  const pkg = path.join(dir, 'pkg');
  await cp(path.join(base, 'app'), pkg, { recursive: true });
  await cp(path.join(base, mode, 'Driver.brs'), path.join(pkg, 'components/Driver.brs'));
  await json(path.join(pkg, 'plan.json'), plan);
  await mkdir(path.join(dir, 'src'));
  const run = (file, args) => execFileSync(file, args, { cwd: dir, stdio: 'inherit' });
  if (mode === 'hsc') {
    await writeFile(path.join(pkg, 'manifest'), 'title=Hosanna HSC replay\nmajor_version=1\nminor_version=0\nbuild_version=0\nui_resolutions=fhd\nrsg_version=1.3\nsplash_min_time=0\n');
    await json(path.join(pkg, 'ops.json'), changes);
    await cp(path.join(source, 'Replay.ts'), path.join(dir, 'src/Replay.ts'));
    await json(path.join(dir, 'tsconfig.json'), { compilerOptions: { target: 'es2020', strict: true, types: [] }, include: ['src/*.ts'] });
    await json(path.join(dir, 'hsconfig.json'), {
      isVirtualBuild: false, isWritingFiles: true, generateReflectionData: false,
      outDir: './compiled', files: ['src/**/*.ts'], tsConfig: './tsconfig.json', rootDir: '.', cwd: '.',
      transpileOptions: { indent: true, logLevel: 'off', optimizeExpressionLowering: true },
      buildFlags: { ROKU: true, DEV: false },
    });
    run(path.join(root, 'node_modules/.bin/hsc'), ['--project', './hsconfig.json']);
    const generated = await readFile(path.join(dir, 'compiled/src/Replay.brs'), 'utf8');
    if (/\bhs_\w+\(/.test(generated)) throw new Error('HSC output now requires the runtime');
    const driver = path.join(pkg, 'components/Driver.brs');
    await writeFile(driver, (await readFile(driver, 'utf8')) + '\n' + generated);
  } else {
    await symlink(path.resolve(sdk, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
    await cp(path.join(source, 'roku-config.ts'), path.join(dir, 'roku-config.ts'));
    await cp(path.join(source, 'direct.ts'), path.join(dir, 'src/direct.ts'));
    await cp(path.join(base, 'batched/pack.ts'), path.join(dir, 'src/pack.ts'));
    await cp(path.join(source, 'bootstrap.ts'), path.join(dir, 'src/bootstrap.ts'));
    await writeFile(path.join(dir, 'src/workload.ts'), 'export const batched = ' + (mode === 'batched') +
      ';\nexport const workload = ' + JSON.stringify(JSON.stringify({ plan, changes })) + ';\n');
    await json(path.join(dir, 'tsconfig.json'), {
      extends: '@roku-sdk/rsg-ts/tsconfig.json', compilerOptions: { rootDir: 'src', baseUrl: '.' }, include: ['src/**/*'],
    });
    await json(path.join(dir, 'package.json'), { name: mode + '-replay', private: true, type: 'module' });
    run(path.resolve(sdk, 'node_modules/.bin/rk'), ['build', '--local', '--release', '--no-drop-console', '--no-source-map']);
  }
}
