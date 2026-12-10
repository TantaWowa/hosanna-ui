import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  changedProjectFiles,
  loadProjectActionConfig,
  matchesProjectPath,
  runSelectedNpmActions,
  selectProjectActions,
  writeProjectActionGitHubOutputs,
} from './project-actions.js';

describe('project actions', () => {
  const temporaryDirectories: string[] = [];
  afterEach(() => temporaryDirectories.splice(0).forEach(directory => fs.rmSync(directory, { recursive: true, force: true })));

  const config = {
    prScopeRules: [{
      name: 'collection view performance check',
      globs: ['src/hosanna-list/**', 'src/**/BaseView.ts'],
      actions: [{ kind: 'npm', command: 'regression:collectionView' }],
    }],
  };

  it('matches recursive and filename globs', () => {
    expect(matchesProjectPath('src/hosanna-list/layout/Base.ts', 'src/hosanna-list/**')).toBe(true);
    expect(matchesProjectPath('src/ui/BaseView.ts', 'src/**/BaseView.ts')).toBe(true);
    expect(matchesProjectPath('test/BaseView.ts', 'src/**/BaseView.ts')).toBe(false);
  });

  it('selects and deduplicates actions with evidence', () => {
    const selection = selectProjectActions(config, 'prScopeRules', [
      'src/hosanna-list/CollectionView.ts',
      'src/hosanna-list/CollectionView.ts',
    ]);
    expect(selection.matchedRules[0].matchedFiles).toEqual(['src/hosanna-list/CollectionView.ts']);
    expect(selection.actions).toEqual([{ kind: 'npm', command: 'regression:collectionView' }]);
  });

  it('returns no actions for unrelated changes', () => {
    expect(selectProjectActions(config, 'prScopeRules', ['README.md']).actions).toEqual([]);
  });

  it('preserves declaration order while deduplicating identical actions', () => {
    const selection = selectProjectActions({
      prScopeRules: [
        { name: 'first', globs: ['src/**'], actions: [{ kind: 'npm', command: 'test:first' }, { kind: 'npm', command: 'test:shared' }] },
        { name: 'second', globs: ['src/**'], actions: [{ kind: 'npm', command: 'test:shared' }, { kind: 'npm', command: 'test:second' }] },
      ],
    }, 'prScopeRules', ['src/file.ts']);
    expect(selection.matchedRules.map(rule => rule.name)).toEqual(['first', 'second']);
    expect(selection.actions.map(action => action.command)).toEqual(['test:first', 'test:shared', 'test:second']);
  });

  it('rejects unsafe globs and malformed actions', () => {
    expect(() => selectProjectActions({ prScopeRules: [{ name: 'bad', globs: ['../src/**'], actions: [{ kind: 'npm', command: 'x' }] }] }, 'prScopeRules', [])).toThrow('unsafe glob');
    expect(() => selectProjectActions({ prScopeRules: [{ name: 'bad', globs: ['src/**'], actions: [{ kind: 'skill', name: 'x' }] }] }, 'prScopeRules', [])).toThrow('must be an npm action');
  });

  it('runs selected npm scripts without a shell', () => {
    const runner = vi.fn().mockReturnValue({ status: 0 });
    const selection = selectProjectActions(config, 'prScopeRules', ['src/hosanna-list/CollectionView.ts']);
    runSelectedNpmActions(selection, '/project', runner);
    expect(runner).toHaveBeenCalledWith('npm', ['run', 'regression:collectionView'], { cwd: '/project', stdio: 'inherit' });
  });

  it('loads rules from hst.json without reading hosanna.json', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-project-actions-config-'));
    temporaryDirectories.push(directory);
    fs.writeFileSync(path.join(directory, 'hosanna.json'), JSON.stringify({ prScopeRules: [] }));
    fs.writeFileSync(path.join(directory, 'hst.json'), JSON.stringify(config));
    expect(loadProjectActionConfig(directory)).toEqual(config);
  });

  it('reports a missing hst.json clearly', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-project-actions-missing-'));
    temporaryDirectories.push(directory);
    expect(() => loadProjectActionConfig(directory)).toThrow('No hst.json found');
  });

  it('writes stable GitHub outputs', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-project-actions-'));
    temporaryDirectories.push(directory);
    const output = path.join(directory, 'output.txt');
    const selection = selectProjectActions(config, 'prScopeRules', ['src/hosanna-list/CollectionView.ts']);
    writeProjectActionGitHubOutputs(output, selection);
    expect(fs.readFileSync(output, 'utf8')).toContain('matched=true');
    expect(fs.readFileSync(output, 'utf8')).toContain('collection view performance check');
  });

  it('includes both paths for renamed files', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-project-actions-git-'));
    temporaryDirectories.push(directory);
    const run = (args: string[]) => {
      const result = spawnSync('git', args, { cwd: directory, encoding: 'utf8' });
      if (result.status !== 0) throw new Error(result.stderr);
      return result.stdout.trim();
    };
    run(['init']);
    run(['config', 'user.email', 'test@example.com']);
    run(['config', 'user.name', 'Test']);
    fs.writeFileSync(path.join(directory, 'before.ts'), 'same\n');
    run(['add', '.']);
    run(['commit', '-m', 'before']);
    const base = run(['rev-parse', 'HEAD']);
    fs.renameSync(path.join(directory, 'before.ts'), path.join(directory, 'after.ts'));
    run(['add', '-A']);
    run(['commit', '-m', 'rename']);
    expect(changedProjectFiles(base, 'HEAD', directory)).toEqual(['before.ts', 'after.ts']);
  });
});
