import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  cancelFileWatcher,
  cleanupSourceMaps,
  createSourceNodes,
  getOriginalPosition,
  getRokuPosition
} from './sourceMapUtils';

const { SourceMapGenerator } = require('source-map');
const originalWorkspaceFolders = vscode.workspace.workspaceFolders;

interface SourceMapFixture {
  buildFolder: string;
  brsPath: string;
  projectRoot: string;
  sourcePath: string;
}

const fixtureRoots: string[] = [];

async function createFixture(options: {
  buildFolder: string;
  rawSource: (projectRoot: string) => string;
  sourceRelativePath: string;
  sourceRoot?: string;
}): Promise<SourceMapFixture> {
  const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'hosanna-source-map-'));
  fixtureRoots.push(projectRoot);

  const buildPath = path.join(projectRoot, options.buildFolder);
  const brsPath = path.join(buildPath, 'source_0.brs');
  const sourcePath = path.join(projectRoot, options.sourceRelativePath);
  await fs.mkdir(buildPath, { recursive: true });
  await fs.mkdir(path.dirname(sourcePath), { recursive: true });
  await fs.writeFile(brsPath, 'function generated()\nend function\n');
  await fs.writeFile(sourcePath, 'export function original() {}\n');

  const generator = new SourceMapGenerator({
    file: path.basename(brsPath),
    sourceRoot: options.sourceRoot
  });
  generator.addMapping({
    generated: { line: 1, column: 0 },
    original: { line: 1, column: 0 },
    source: options.rawSource(projectRoot)
  });
  await fs.writeFile(`${brsPath}.map`, generator.toString());

  return { buildFolder: options.buildFolder, brsPath, projectRoot, sourcePath };
}

async function expectRoundTrip(fixture: SourceMapFixture): Promise<void> {
  (vscode.workspace.workspaceFolders as any) = [{
    uri: { fsPath: fixture.projectRoot },
    name: 'source-map-fixture',
    index: 0
  }];

  await createSourceNodes(fixture.buildFolder, { hintFilePath: fixture.sourcePath });

  const original = await getOriginalPosition(fixture.brsPath, 0, 0);
  expect(original).not.toBeNull();
  expect(original?.source).toBe(fixture.sourcePath);
  expect(original?.line).toBe(1);
  expect(original?.column).toBe(0);

  const generated = await getRokuPosition(fixture.sourcePath, 0, 0);
  expect(generated).not.toBeNull();
  expect(generated?.source).toBe(fixture.brsPath);
  expect(generated?.line).toBe(1);
  expect(generated?.column).toBe(0);
}

afterEach(async () => {
  cancelFileWatcher();
  cleanupSourceMaps();
  (vscode.workspace.workspaceFolders as any) = originalWorkspaceFolders;
  await Promise.all(fixtureRoots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

describe('source map navigation integration', () => {
  it('round-trips an Client1-shaped portable sourceRoot map', async () => {
    const fixture = await createFixture({
      buildFolder: 'platforms/roku/src/source',
      sourceRelativePath: 'src/Client1ActionManager.ts',
      sourceRoot: '../../../..',
      rawSource: () => 'src/Client1ActionManager.ts'
    });

    await expectRoundTrip(fixture);
  });

  it('preserves legacy relative source navigation without sourceRoot', async () => {
    const fixture = await createFixture({
      buildFolder: 'src/components',
      sourceRelativePath: 'src/components/Button.ts',
      rawSource: () => 'Button.ts'
    });

    await expectRoundTrip(fixture);
  });

  it('preserves absolute source navigation without sourceRoot', async () => {
    const fixture = await createFixture({
      buildFolder: 'src/components',
      sourceRelativePath: 'src/components/Absolute.ts',
      rawSource: (projectRoot) => path.join(projectRoot, 'src/components/Absolute.ts')
    });

    await expectRoundTrip(fixture);
  });
});
