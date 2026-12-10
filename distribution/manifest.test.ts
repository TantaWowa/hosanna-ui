import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { matchFiles } from '../scripts/source-artifact-manifest.mjs';

interface SourceDistributionManifest {
  fullSource: {
    artifact: string;
    include: string[];
    exclude: string[];
    forceInclude?: string[];
  };
}

const readManifest = (): SourceDistributionManifest =>
  JSON.parse(readFileSync(resolve(process.cwd(), 'distribution/manifest.json'), 'utf8')) as SourceDistributionManifest;

describe('Roku and browser emulator source distribution', () => {
  it('selects runtime source, generation inputs and Roku/browser hosts from an explicit allowlist', () => {
    const { fullSource } = readManifest();
    expect(fullSource.artifact).toBe('npm-sdk');
    expect(fullSource.include).not.toContain('**');
    const candidates = [
      'src/hosanna-ui/views/View.ts',
      'src/hosanna-ui/lib/test-utils.ts',
      'src/hosanna-bridge-targets/roku/main.brs',
      'src/hosanna-bridge-targets/web/sg/WebSGVideo.ts',
      'public/device-chrome/v1/tv-16x9.svg',
      'platforms/roku/DebugTools/TrackerTask.xml',
      'hosanna-consumer-dependencies.json',
      'scripts/postprocess-core-imports.mjs',
      'tsconfig.browser.json',
      'LICENSE',
    ];
    expect(matchFiles(candidates, fullSource.include, fullSource.exclude)).toEqual(candidates);
    expect(matchFiles([
      'src/hosanna-ui/views/View.test.ts', 'src/__test__/fixture.ts',
      'packages/tools/src/cli.ts',
      'extensions/vscode/package.json', 'plugins/private.md', '.github/workflows/ci.yml',
      'distribution/keygen-config.json', 'package-lock.json', 'assets/client.png',
    ], fullSource.include, fullSource.exclude)).toEqual([]);
  });

  it('excludes the private rig app and its automation from the resolved npm SDK', () => {
    const manifest = readManifest();
    const repositoryFiles = execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard'],
      { encoding: 'utf8' },
    ).split('\n').filter(Boolean);
    const privateRigFiles = repositoryFiles.filter((file) =>
      file.startsWith('rigs/') || file.startsWith('test/rigs/'));

    expect(privateRigFiles.length).toBeGreaterThan(0);
    expect(privateRigFiles.some((file) => file.startsWith('rigs/'))).toBe(true);
    expect(privateRigFiles.some((file) => file.startsWith('test/rigs/'))).toBe(true);

    const resolvedFiles = new Set(matchFiles(
      repositoryFiles,
      manifest.fullSource.include,
      manifest.fullSource.exclude,
      manifest.fullSource.forceInclude,
    ));

    expect(privateRigFiles.filter((file) => resolvedFiles.has(file))).toEqual([]);
  });
});
