import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

describe('hsconfig static asset staging', () => {
  let cwd: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-hsconfig-static-'));
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function write(relativePath: string, contents: string): void {
    const filePath = path.join(cwd, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents, 'utf8');
  }

  it('copies configured static files with glob and negative staticFiles excludes', async () => {
    write('assets/meta/app.config.json', '{}');
    write('assets/images/kept/hero.png', 'hero');
    write('assets/images/drop/debug.png', 'drop');
    write('assets/fonts/app.ttf', 'font');
    write('manifest', 'title=Demo');
    write('platforms/hsconfig-roku.dev.json', JSON.stringify({
      cwd: '..',
      rootDir: '..',
      outDir: 'build/roku',
      staticFiles: [
        { src: 'assets/meta', dest: 'meta' },
        { src: ['assets/images/**'], dest: 'assets/images' },
        { src: 'assets/fonts', dest: 'assets/fonts' },
        'manifest',
        'missing-literal',
        '!assets/images/drop/**',
      ],
    }, null, 2));

    const { stageHsconfigStaticFiles } = await import('./hsconfig-static-assets');
    const result = stageHsconfigStaticFiles({
      cwd,
      hsconfig: 'platforms/hsconfig-roku.dev.json',
    });

    expect(result.staged).toBe(true);
    expect(result.operations.map(operation => path.relative(cwd, operation.dest)).sort()).toEqual([
      'build/roku/assets/fonts/app.ttf',
      'build/roku/assets/images/kept/hero.png',
      'build/roku/manifest',
      'build/roku/meta/app.config.json',
    ]);
    expect(fs.readFileSync(path.join(cwd, 'build/roku/assets/images/kept/hero.png'), 'utf8')).toBe('hero');
    expect(fs.existsSync(path.join(cwd, 'build/roku/assets/images/drop/debug.png'))).toBe(false);
    expect(fs.existsSync(path.join(cwd, 'build/roku/missing-literal'))).toBe(false);
  });

  it('returns unstaged when no hsconfig is selected', async () => {
    const { stageHsconfigStaticFiles } = await import('./hsconfig-static-assets');

    expect(stageHsconfigStaticFiles({ cwd, hsconfig: null })).toEqual({
      staged: false,
      operations: [],
    });
  });

  it('removes old HSC bundles when disabling a Solid extension shrinks the build', async () => {
    const { cleanHsconfigGeneratedOutputs } = await import('./hsconfig-static-assets');
    const hsconfig = 'platforms/hsconfig-roku.json';
    const source = 'platforms/roku/src/source';
    const generated = '\nfunction __hs_m_create_Meter_361()\nend function';
    const extension = 'src-generated/runtime/solid/extensions/@example/meter/index.ts';
    const map = JSON.stringify({ version: 3, sources: [extension] });
    const config = {
      cwd: '..', rootDir: '..', outDir: 'platforms/roku/src/components',
      sourceGenerationOptions: { sourceMode: 'bundle', bundlePath: '../source', bundleFileTemplate: 'source_${index}.brs' },
    };
    write(hsconfig, JSON.stringify(config));
    write(extension, 'export const Meter = () => 0;');
    write(source + '/source_17.brs', generated);
    write(source + '/source_17.brs.map', map);
    write(source + '/main.brs', 'sub main()\nend sub');
    write(source + '/source_1.brs', 'authored');
    write(source + '/source_1.brs.map', map);
    write(source + '/source_2.brs', generated);
    write(source + '/source_3.brs', generated);
    write(source + '/source_3.brs.map', JSON.stringify({ version: 3, sources: ['src/app/App.ts'] }));
    expect(cleanHsconfigGeneratedOutputs({ cwd, hsconfig }).cleaned).toEqual([]);
    fs.unlinkSync(path.join(cwd, extension));
    const result = cleanHsconfigGeneratedOutputs({ cwd, hsconfig });
    expect(result.cleaned).toEqual([source + '/source_17.brs', source + '/source_17.brs.map']);
    expect(fs.readdirSync(path.join(cwd, source)).sort()).toEqual([
      'main.brs', 'source_1.brs', 'source_1.brs.map', 'source_2.brs', 'source_3.brs', 'source_3.brs.map',
    ]);

    fs.symlinkSync('source', path.join(cwd, 'platforms/roku/src/linked'), 'dir');
    config.sourceGenerationOptions.bundlePath = '../linked';
    write(hsconfig, JSON.stringify(config));
    write(source + '/source_2.brs.map', map);
    expect(cleanHsconfigGeneratedOutputs({ cwd, hsconfig }).cleaned).toEqual([]);
    expect(fs.existsSync(path.join(cwd, source, 'source_2.brs'))).toBe(true);
  });

  it('cleans generated compiler output and directory static destinations before a build', async () => {
    write('assets/client1/current.png', 'current');
    write('src/roku/main.brs', 'sub main()\nend sub');
    write('platforms/roku/src/components/stale.brs', 'stale component');
    write('platforms/roku/src/assets/client1/logos/stale-icon.png', 'stale icon');
    write('platforms/roku/src/source/main.brs', 'tracked main');
    write('platforms/hsconfig-roku.prod.json', JSON.stringify({
      cwd: '..',
      rootDir: '..',
      outDir: 'platforms/roku/src/components',
      staticFiles: [
        { src: 'assets/client1', dest: '../assets/client1' },
        { src: 'src/roku/main.brs', dest: '../source/main.brs' },
      ],
    }, null, 2));

    const { cleanHsconfigGeneratedOutputs } = await import('./hsconfig-static-assets');
    const result = cleanHsconfigGeneratedOutputs({
      cwd,
      hsconfig: 'platforms/hsconfig-roku.prod.json',
    });

    expect(result.cleaned).toEqual(expect.arrayContaining([
      'platforms/roku/src/components',
      'platforms/roku/src/assets/client1',
    ]));
    expect(result.cleaned).toHaveLength(2);
    expect(result.skipped).toEqual([]);
    expect(fs.existsSync(path.join(cwd, 'platforms/roku/src/components'))).toBe(false);
    expect(fs.existsSync(path.join(cwd, 'platforms/roku/src/assets/client1'))).toBe(false);
    expect(fs.readFileSync(path.join(cwd, 'platforms/roku/src/source/main.brs'), 'utf8')).toBe('tracked main');
  });

  it('uses an explicit output directory instead of the hsconfig output directory', async () => {
    write('platforms/roku/src/components/canonical.brs', 'canonical');
    write('.hosanna-tools/build/roku-dev/roku/src/components/isolated.brs', 'isolated');
    write('platforms/hsconfig-roku.dev.json', JSON.stringify({
      cwd: '..',
      rootDir: '..',
      outDir: 'platforms/roku/src/components',
    }, null, 2));

    const { cleanHsconfigGeneratedOutputs } = await import('./hsconfig-static-assets');
    const result = cleanHsconfigGeneratedOutputs({
      cwd,
      hsconfig: 'platforms/hsconfig-roku.dev.json',
      outDir: '.hosanna-tools/build/roku-dev/roku/src/components',
    });

    expect(result.cleaned).toEqual(['.hosanna-tools/build/roku-dev/roku/src/components']);
    expect(fs.existsSync(path.join(cwd, '.hosanna-tools/build/roku-dev/roku/src/components'))).toBe(false);
    expect(fs.existsSync(path.join(cwd, 'platforms/roku/src/components/canonical.brs'))).toBe(true);
  });

  it('preserves an exact-copy destination when its source file is missing', async () => {
    write('platforms/roku/src/source/main.brs', 'tracked main');
    write('platforms/hsconfig-roku.prod.json', JSON.stringify({
      cwd: '..',
      rootDir: '..',
      outDir: 'platforms/roku/src/components',
      staticFiles: [
        { src: 'src/roku/missing-main.brs', dest: '../source/main.brs' },
      ],
    }, null, 2));

    const { cleanHsconfigGeneratedOutputs } = await import('./hsconfig-static-assets');
    const result = cleanHsconfigGeneratedOutputs({
      cwd,
      hsconfig: 'platforms/hsconfig-roku.prod.json',
    });

    expect(result.cleaned).toEqual([]);
    expect(result.skipped).toEqual([]);
    expect(fs.readFileSync(path.join(cwd, 'platforms/roku/src/source/main.brs'), 'utf8')).toBe('tracked main');
  });

  it('skips cleanup targets outside the project and targets that could erase the Roku source root', async () => {
    write('assets/client1/current.png', 'current');
    write('platforms/roku/src/components/stale.brs', 'stale component');
    write('platforms/hsconfig-roku.prod.json', JSON.stringify({
      cwd: '..',
      rootDir: '..',
      outDir: 'platforms/roku/src/components',
      staticFiles: [
        { src: 'assets/client1', dest: '..' },
        { src: ['assets/client1/**'], dest: '../../../../../outside-project' },
      ],
    }, null, 2));

    const { cleanHsconfigGeneratedOutputs } = await import('./hsconfig-static-assets');
    const result = cleanHsconfigGeneratedOutputs({
      cwd,
      hsconfig: 'platforms/hsconfig-roku.prod.json',
    });

    expect(result.cleaned).toEqual(['platforms/roku/src/components']);
    expect(result.skipped).toEqual(expect.arrayContaining([
      'platforms/roku/src',
      '../outside-project',
    ]));
  });
});
