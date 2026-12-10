import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { collectEnvironmentReport, formatEnvironmentDetails, formatEnvironmentSummary } from './EnvironmentPreflight';

const FRAMEWORK = '@tantawowa/hosanna-ui';
const tempDirs: string[] = [];

async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value));
}

async function createWorkspace(config: Record<string, unknown> = {}) {
  const projectPath = await fs.mkdtemp(path.join(os.tmpdir(), 'hosanna-preflight-'));
  tempDirs.push(projectPath);
  const workspacePath = path.join(projectPath, 'platforms', 'roku');
  const packageRoot = path.join(projectPath, 'node_modules', FRAMEWORK);
  await fs.mkdir(workspacePath, { recursive: true });
  await fs.mkdir(path.join(packageRoot, 'src/hosanna-ui'), { recursive: true });
  await fs.mkdir(path.join(packageRoot, 'src/hosanna-bridge-core'), { recursive: true });
  await writeJson(path.join(projectPath, 'hosanna.json'), config);
  await writeJson(path.join(projectPath, 'package.json'), { name: 'app', devDependencies: { [FRAMEWORK]: '2.0.0' } });
  await writeJson(path.join(packageRoot, 'package.json'), { name: FRAMEWORK, version: '2.0.0' });
  await fs.symlink(path.relative(projectPath, packageRoot), path.join(projectPath, 'hosanna-ui'), 'dir');
  return { projectPath, workspacePath, packageRoot };
}

describe('EnvironmentPreflight', () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map(tempDir => fs.rm(tempDir, { recursive: true, force: true })));
  });

  it('accepts an npm source package without a Git checkout', async () => {
    const { workspacePath, packageRoot } = await createWorkspace();
    const report = await collectEnvironmentReport(workspacePath);
    expect(report.issues).toEqual([]);
    expect(report.hosannaUiPath).toBe(packageRoot);
    expect(report.frameworkSource).toBe('npm');
    expect(formatEnvironmentSummary(report)).toBe('Hosanna UI environment OK (npm 2.0.0).');
    expect(formatEnvironmentDetails(report)).toContain('Framework version: 2.0.0');
  });

  it('reports a missing npm package even when a legacy source directory exists', async () => {
    const { projectPath, workspacePath, packageRoot } = await createWorkspace();
    await fs.unlink(path.join(projectPath, 'hosanna-ui'));
    await fs.rename(packageRoot, path.join(projectPath, 'hosanna-ui'));
    const report = await collectEnvironmentReport(workspacePath);
    expect(report.frameworkSource).toBe('missing');
    expect(report.issues.map(issue => issue.id)).toEqual(['framework-package']);
    expect(report.issues[0].message).toContain('npm ci');
  });

  it('reports a missing package declaration', async () => {
    const { projectPath, workspacePath } = await createWorkspace();
    await writeJson(path.join(projectPath, 'package.json'), { name: 'app' });
    const report = await collectEnvironmentReport(workspacePath);
    expect(report.issues[0].message).toContain('must be declared');
  });

  it('reports missing or incorrect compatibility links', async () => {
    const { projectPath, workspacePath } = await createWorkspace();
    await fs.unlink(path.join(projectPath, 'hosanna-ui'));
    await fs.symlink('wrong-package', path.join(projectPath, 'hosanna-ui'), 'dir');
    const report = await collectEnvironmentReport(workspacePath);
    expect(report.issues.map(issue => issue.id)).toEqual(['framework-link']);
    expect(report.issues[0].message).toContain('hst sdk:install');
  });

  it('supports local npm-linked framework development', async () => {
    const { projectPath, workspacePath, packageRoot } = await createWorkspace();
    const localPackage = path.join(projectPath, 'local-package');
    await fs.rename(packageRoot, localPackage);
    await fs.symlink(path.relative(path.dirname(packageRoot), localPackage), packageRoot, 'dir');
    const report = await collectEnvironmentReport(workspacePath);
    expect(report.hosannaUiPath).toBe(packageRoot);
    expect(report.issues).toEqual([]);
  });

  it('recognizes the framework source repository without branch or dirty-tree restrictions', async () => {
    const { projectPath, workspacePath, packageRoot } = await createWorkspace();
    await fs.rename(path.join(packageRoot, 'src'), path.join(projectPath, 'src'));
    await writeJson(path.join(projectPath, 'package.json'), { name: FRAMEWORK, private: true, version: '2.0.0' });
    await fs.mkdir(path.join(projectPath, '.git'));
    await fs.writeFile(path.join(projectPath, '.git/HEAD'), 'ref: refs/heads/feature/my-work');
    const report = await collectEnvironmentReport(workspacePath);
    expect(report.frameworkSource).toBe('source');
    expect(report.hosannaUiPath).toBe(projectPath);
    expect(report.issues).toEqual([]);
    expect(formatEnvironmentSummary(report)).toBe('Hosanna UI environment OK (framework source checkout).');
  });

  it('directs old branch, SDK-version, distribution, and local-source fields to the app migration', async () => {
    const { workspacePath } = await createWorkspace({ branch: 'main', 'sdk-version': '1.0.0', distribution: 'keygen', 'local-sdk-path': '../framework' });
    const report = await collectEnvironmentReport(workspacePath);
    expect(report.issues.map(issue => issue.id)).toEqual(['legacy-framework-config']);
    expect(report.issues[0].message).toContain('hst sdk:migrate');
    expect(report.issues[0].message).toContain('local-sdk-path');
    expect(formatEnvironmentDetails(report)).not.toContain('Expected branch');
  });

  it('does not run the preflight outside a Hosanna project', async () => {
    const workspacePath = await fs.mkdtemp(path.join(os.tmpdir(), 'non-hosanna-workspace-'));
    tempDirs.push(workspacePath);
    const report = await collectEnvironmentReport(workspacePath);
    expect(report.issues).toEqual([]);
    expect(formatEnvironmentSummary(report)).toBe('Hosanna UI environment check not applicable.');
  });
});
