import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { bundleApp, layerRoot, packageResources, taskPointers, type HermesOptions } from './bundle.js';
import { rendererManifest, stageHermes } from './stage.js';

vi.mock('./bundle.js', async importOriginal => ({
  ...await importOriginal<typeof import('./bundle.js')>(),
  bundleApp: vi.fn(async () => 'export const classes = {};'),
}));
vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  execFileSync: vi.fn((_bin: string, _args: string[], options: { cwd: string }) => {
    const pathToScript = path.join(options.cwd, 'dist-build/pkg-dir/source/compiled');
    mkdirSync(pathToScript, { recursive: true });
    writeFileSync(path.join(pathToScript, 'index.js'), '/* renderer */');
  }),
}));

const manifest = 'title=Fixture\r\nrsg_version=1.0\r\nui_resolutions=fhd\r\n';
const app = 'components/app/HosannaApp.xml';
const task = 'components/jobs/AsyncManagerTask.xml';
const taskSource = 'source/task.brs';
const nativeFiles = {
  manifest,
  [app]: '<component name="HosannaApp" extends="Scene"/>',
  'source/loop.brs': 'm.runTimerDrivenLoop()\nsub route(command)\n  if command.command = "UseSceneClock" then return\nend sub',
  [task]: '<component name="AsyncManagerTask" extends="Task"/>',
  [taskSource]: 'sub HosannaTask_execute()\nend sub',
  'components/Service.xml': '<component name="Analytics" extends="Node"/>',
  'assets/meta/app.config.json': '{}',
};

describe('isolated Roku JS package', () => {
  let opts: HermesOptions;
  let temp: string;

  beforeEach(async () => {
    temp = await mkdtemp(path.join(os.tmpdir(), 'host-test-'));
    const project = path.join(temp, 'app');
    const input = path.join(project, 'device');
    const sdk = path.join(project, 'sdk');
    opts = { project, sdk, input, entry: 'src/Test.ts#Test', output: path.join(temp, 'other'), factory: false, diagnostics: false };
    await mkdir(path.join(sdk, 'node_modules'), { recursive: true });
    await mkdir(layerRoot(project), { recursive: true });
    for (const name of ['HosannaApp.xml', 'HosannaLabel.xml', 'HosannaHermes.brs', 'app.d.ts', 'bootstrap.ts']) {
      await writeFile(path.join(layerRoot(project), name + '.template'), 'Alternate ' + name);
    }
    for (const [key, text] of Object.entries(nativeFiles)) {
      await mkdir(path.dirname(path.join(input, key)), { recursive: true });
      await writeFile(path.join(input, key), text);
    }
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await rm(temp, { force: true, recursive: true });
  });

  async function snapshot(root: string) {
    const files = await readdir(root, { recursive: true, withFileTypes: true });
    return Object.fromEntries(await Promise.all(files.filter(file => file.isFile()).map(async file => {
      const name = path.join(file.parentPath, file.name);
      return [path.relative(root, name).split(path.sep).join('/'), await readFile(name, 'utf8')];
    })));
  }

  it('reads Task callbacks from the exact HSC package and refuses ambiguous names', async () => {
    const get = (id: number) => '__hs_m_Catalog_' + id + '().__hs_getFunctionPointer("mapRows")';
    await writeFile(path.join(opts.input, 'source/catalog.brs'), get(21));
    await writeFile(path.join(opts.input, 'components/Catalog.brs'), get(21));
    expect(await taskPointers(opts.input)).toEqual({ mapRows: 'Catalog_21.mapRows' });
    await writeFile(path.join(opts.input, 'components/Catalog.brs'), get(42));
    await expect(taskPointers(opts.input)).rejects.toThrow('Ambiguous Task pointer mapRows');
  });

  it('maps HSC 1.61 exported post-process wrappers in small records and object literals', async () => {
    const wrap = (fn: string) => `hs_function_create(function(arguments)
      return __hs_m_${fn}(arguments[0])
    end function, invalid, invalid, false, invalid, false, 2)`;
    await writeFile(path.join(opts.input, taskSource), [
      `args = hs_create_small_record("postProcessFunction", ${wrap('Rig_350().handle')})`,
      `options = { "postProcessFunction": ${wrap('Data_704().mapRows')} }`,
      `other = { "onClick": ${wrap('Screen_23().handle')} }`,
    ].join('\n'));
    expect(await taskPointers(opts.input)).toEqual({ handle: 'Rig_350.handle', mapRows: 'Data_704.mapRows' });
    await writeFile(path.join(opts.input, 'components/extra.brs'), '__hs_m_Other_2().__hs_getFunctionPointer("handle")');
    await expect(taskPointers(opts.input)).rejects.toThrow('Ambiguous Task pointer handle');
  });

  it.each(['runEventDrivenLoop', 'runMainThreadLoop'])('refuses %s even with the timer handler present', async loop => {
    await writeFile(path.join(opts.input, 'source/loop.brs'),
      nativeFiles['source/loop.brs'].replace('runTimerDrivenLoop', loop));
    await expect(taskPointers(opts.input)).rejects.toThrow('timer');
  });

  it('rejects stale HSC output that cannot hand off its main timer', async () => {
    await writeFile(path.join(opts.input, 'source/loop.brs'), 'settings = { UseSceneClock: "UseSceneClock" }');
    await expect(taskPointers(opts.input)).rejects.toThrow('UseSceneClock');
  });

  it('requires the native Scene and the existing AsyncManagerTask before compiling', async () => {
    const scene = path.join(opts.input, app);
    await writeFile(scene, '<component name="HosannaApp" extends="Group"/>');
    await expect(stageHermes(opts)).rejects.toThrow('HosannaApp Scene');
    await writeFile(scene, nativeFiles[app]);
    await rm(path.join(opts.input, task));
    await expect(stageHermes(opts)).rejects.toThrow('AsyncManagerTask');
    expect(bundleApp).not.toHaveBeenCalled();
    await expect(access(opts.output)).rejects.toThrow();
  });

  it('rejects a renderer component conflict even when the XML file is renamed', async () => {
    await writeFile(path.join(opts.input, 'components/Custom.xml'), '<component extends="Node" name="HosannaRenderer"/>');
    await expect(stageHermes(opts)).rejects.toThrow('HosannaRenderer');
    expect(bundleApp).not.toHaveBeenCalled();
  });

  it('discovers distinct theme fonts that exist in the device package', async () => {
    await mkdir(path.join(opts.input, 'assets/fonts'));
    await writeFile(path.join(opts.input, 'assets/fonts/Regular.otf'), 'fixture');
    const uri = 'pkg:/assets/fonts/Regular.otf';
    const fonts = {
      title: { uri, size: 32 }, alternate: uri + ', 32', body: uri + ',22',
      missing: 'pkg:/assets/fonts/Absent.otf,33', builtIn: 'font:LargeBoldSystemFont',
      invalid: 'pkg:/assets/../manifest,44',
      bodyAlias: { uri: '~appSettings.fonts.body', size: 24 },
      absent: { uri: '~appSettings.fonts.missing', size: 36 },
      loop: { uri: '~appSettings.fonts.loop', size: 42 },
    };
    const appSettings = { fonts: { body: '~appSettings.fonts.medium', medium: uri, loop: '~appSettings.fonts.loop' } };
    await writeFile(path.join(opts.input, 'assets/meta/app.config.fhd.json'), JSON.stringify({ appSettings, theme: { fonts } }));
    expect((await packageResources(opts.input)).fonts).toEqual([uri + ',32', uri + ',22', uri + ',24']);
  });

  it('includes supplementary views from TV and brand config layers without guessing on conflicts', async () => {
    const config = (file: string, classMap: Record<string, string>) =>
      writeFile(path.join(opts.input, 'assets/meta', file), JSON.stringify({ classMap }));
    const base = { Basic: './Basic,Basic' };
    const brand = { Hero: './Feed,Hero' };
    await config('app.config.json', base);
    await config('app.config.brand-name.tv.json', { ...base, ...brand });
    expect((await packageResources(opts.input)).classes).toEqual({ ...base, ...brand });
    await config('app.config.tv.json', { Hero: './Other,Hero' });
    await expect(packageResources(opts.input)).rejects.toThrow('Ambiguous classMap entry for Hero');
  });

  it('preserves the entire input and all HSC Task bytes across a switch', async () => {
    await stageHermes(opts);
    expect(await snapshot(opts.input)).toEqual(nativeFiles);
    const staged = await snapshot(opts.output);
    expect(staged[task]).toEqual(nativeFiles[task]);
    expect(staged[taskSource]).toEqual(nativeFiles[taskSource]);
    expect(staged[app]).toBe('Alternate HosannaApp.xml');
    expect(staged['source/compiled/index.js']).toBe('/* renderer */');
    expect(staged['components/HosannaHermes.brs']).toContain('"Analytics"');
    expect(staged['components/HosannaHermes.brs']).not.toContain('"AsyncManagerTask"');
    expect(staged.manifest).toBe('title=Fixture\nui_resolutions=fhd\nrsg_version=2.0\nts_path=pkg:/source/compiled/index.js\n');
    expect(execFileSync).toHaveBeenCalledOnce();
    expect(bundleApp).toHaveBeenCalledWith(opts);
    expect(() => rendererManifest(staged.manifest)).toThrow('native HSC');
  });

  it('requests on-device optimization only in the explicitly selected JS package', async () => {
    await stageHermes(opts);
    const plain = await snapshot(opts.output);
    const output = path.join(temp, 'optimized');
    await stageHermes({ ...opts, output, optimizeOnDevice: true });
    expect(await snapshot(output)).toEqual({
      ...plain,
      manifest: plain.manifest + 'enable_hermes_optimization=1\n',
    });
    expect(await snapshot(opts.input)).toEqual(nativeFiles);
  });

  it('does not inherit duplicate optimizer settings from the native manifest', () => {
    const input = manifest + ' enable_hermes_optimization = 0\r\nENABLE_HERMES_OPTIMIZATION=1\n';
    expect(rendererManifest(input)).toBe(rendererManifest(manifest));
    expect(rendererManifest(input, true)).toBe(rendererManifest(manifest) + 'enable_hermes_optimization=1\n');
  });

  it('blocks nested, linked and occupied destinations before building', async () => {
    const alias = path.join(temp, 'alias');
    await symlink(opts.input, alias, 'dir');
    const dependency = path.join(opts.project, 'external-source');
    const link = path.join(opts.project, 'src/hosanna-ui');
    await mkdir(dependency);
    await symlink(dependency, link, 'dir');
    const assets = path.join(opts.project, 'assets');
    await mkdir(assets);
    const assetsAlias = path.join(temp, 'assets-alias');
    await symlink(assets, assetsAlias, 'dir');
    for (const dir of [opts.input, alias, path.join(opts.project, 'src'), link, assets, assetsAlias]) {
      await expect(stageHermes({ ...opts, output: path.join(dir, 'other') })).rejects.toThrow('outside');
    }
    await mkdir(opts.output);
    await writeFile(path.join(opts.output, 'existing'), 'untouched');
    await expect(stageHermes(opts)).rejects.toThrow(/EEXIST/);
    expect(await snapshot(opts.output)).toEqual({ existing: 'untouched' });
    expect(bundleApp).not.toHaveBeenCalled();
    expect(await snapshot(opts.input)).toEqual(nativeFiles);
  });

  it('fails closed on missing or duplicate scenes and never writes into a linked source', async () => {
    const file = path.join(opts.input, app);
    await writeFile(file, '<component name="Other" extends="Scene"/>');
    await expect(stageHermes(opts)).rejects.toThrow('exactly one');
    await writeFile(file, nativeFiles[app]);
    const other = path.join(opts.input, 'components/Other.xml');
    await writeFile(other, nativeFiles[app]);
    await expect(stageHermes(opts)).rejects.toThrow('exactly one');
    await rm(other);
    await symlink(path.join(opts.project, 'src'), path.join(opts.input, 'components/linked'), 'dir');
    await expect(stageHermes(opts)).rejects.toThrow('symlinks');
    expect(bundleApp).not.toHaveBeenCalled();
  });

  it('cleans only its new package on build failure', async () => {
    vi.mocked(bundleApp).mockRejectedValueOnce(new Error('compile failed'));
    await expect(stageHermes(opts)).rejects.toThrow('compile failed');
    await expect(access(opts.output)).rejects.toThrow(/ENOENT/);
    expect(await snapshot(opts.input)).toEqual(nativeFiles);
  });
});
