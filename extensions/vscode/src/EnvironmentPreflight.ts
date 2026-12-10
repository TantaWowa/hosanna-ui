import * as vscode from 'vscode';
import { createRequire } from 'node:module';
import { readFile, realpath, lstat, readlink, stat } from 'node:fs/promises';
import * as path from 'node:path';

const FRAMEWORK_PACKAGE = '@tantawowa/hosanna-ui';
const LEGACY_FRAMEWORK_FIELDS = ['git-url', 'sdk-version', 'branch', 'distribution', 'flavour', 'platforms', 'local-sdk-mode', 'local-sdk-path', 'source-path'];

export interface EnvironmentIssue {
  readonly id: string;
  readonly message: string;
}

export interface EnvironmentCheckReport {
  readonly workspacePath: string;
  readonly projectPath?: string;
  readonly hosannaUiPath?: string;
  readonly frameworkVersion?: string;
  readonly frameworkSource?: 'npm' | 'source' | 'missing';
  readonly issues: EnvironmentIssue[];
}

export async function collectEnvironmentReport(workspacePath: string): Promise<EnvironmentCheckReport> {
  const config = await findHosannaConfiguration(workspacePath);
  if (!config) {return { workspacePath, issues: [] };}
  const { projectPath } = config;
  const issues: EnvironmentIssue[] = [];
  const removedFields = LEGACY_FRAMEWORK_FIELDS.filter(field => field in config.value);
  if (removedFields.length > 0) {
    issues.push({
      id: 'legacy-framework-config',
      message: `Framework versions are managed by npm. Remove ${removedFields.join(', ')} from hosanna.json with hst sdk:migrate --replace-existing.`,
    });
  }
  try {
    const appManifest = await readObject(path.join(projectPath, 'package.json'));
    if (appManifest.name === FRAMEWORK_PACKAGE && await hasFrameworkSource(projectPath, true)) {
      return {
        workspacePath, projectPath, hosannaUiPath: projectPath,
        frameworkVersion: stringValue(appManifest.version), frameworkSource: 'source', issues,
      };
    }
    const declared = [appManifest.dependencies, appManifest.devDependencies, appManifest.optionalDependencies]
      .some(section => section && typeof section === 'object' && FRAMEWORK_PACKAGE in section);
    if (!declared) {throw new Error(`${FRAMEWORK_PACKAGE} must be declared in the app package.json.`);}
    const appRequire = createRequire(path.join(projectPath, 'package.json'));
    const manifestPath = appRequire.resolve(`${FRAMEWORK_PACKAGE}/package.json`);
    const manifest = await readObject(manifestPath);
    if (manifest.name !== FRAMEWORK_PACKAGE || !stringValue(manifest.version)) {
      throw new Error('The installed framework package has invalid name/version metadata.');
    }
    let packageRoot = path.dirname(manifestPath);
    for (const directory of appRequire.resolve.paths(FRAMEWORK_PACKAGE) ?? []) {
      const candidate = path.join(directory, FRAMEWORK_PACKAGE);
      try {
        if (await realpath(path.join(candidate, 'package.json')) === await realpath(manifestPath)) {
          packageRoot = candidate;
          break;
        }
      } catch {
        // Continue through the package manager's module search paths.
      }
    }
    if (!await hasFrameworkSource(packageRoot, false)) {throw new Error('The installed framework package is missing its TypeScript source.');}
    const compatibilityPath = path.join(projectPath, 'hosanna-ui');
    let linked = false;
    try {
      linked = (await lstat(compatibilityPath)).isSymbolicLink() &&
        path.resolve(projectPath, await readlink(compatibilityPath)) === path.resolve(packageRoot);
    } catch {
      // Missing links are repaired by the app's explicit SDK integration command.
    }
    if (!linked) {
      issues.push({
        id: 'framework-link',
        message: `The hosanna-ui link does not point to the installed npm package at ${packageRoot}. Run hst sdk:install, or hst sdk:migrate --replace-existing for an existing legacy SDK.`,
      });
    }
    return {
      workspacePath, projectPath, hosannaUiPath: packageRoot,
      frameworkVersion: stringValue(manifest.version), frameworkSource: 'npm', issues,
    };
  } catch (error) {
    issues.push({
      id: 'framework-package',
      message: `Hosanna framework npm dependency is unavailable. Run npm ci, or npm install --save-dev --save-exact ${FRAMEWORK_PACKAGE}. ${error instanceof Error ? error.message : String(error)}`,
    });
    return { workspacePath, projectPath, frameworkSource: 'missing', issues };
  }
}

export function formatEnvironmentSummary(report: EnvironmentCheckReport): string {
  if (!report.projectPath) {return 'Hosanna UI environment check not applicable.';}
  if (report.issues.length > 0) {return `Hosanna UI environment warning: ${report.issues.length} issue(s) detected.`;}
  return report.frameworkSource === 'source'
    ? 'Hosanna UI environment OK (framework source checkout).'
    : `Hosanna UI environment OK (npm ${report.frameworkVersion}).`;
}

export function formatEnvironmentDetails(report: EnvironmentCheckReport): string {
  return [
    `Workspace: ${report.workspacePath}`,
    report.projectPath ? `Project: ${report.projectPath}` : undefined,
    report.hosannaUiPath ? `Hosanna UI: ${report.hosannaUiPath}` : undefined,
    report.frameworkSource ? `Framework source: ${report.frameworkSource}` : undefined,
    report.frameworkVersion ? `Framework version: ${report.frameworkVersion}` : undefined,
    ...report.issues.map(issue => `- ${issue.message}`),
  ].filter((line): line is string => Boolean(line)).join('\n');
}

export class EnvironmentPreflight {
  private readonly statusBarItem: vscode.StatusBarItem;
  private lastIssueSignature = '';

  constructor() {
    this.statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 1000);
    this.statusBarItem.command = 'vsc-hosanna-ui.runEnvironmentPreflight';
    this.statusBarItem.name = 'Hosanna UI Environment';
    this.statusBarItem.hide();
  }

  public async refresh(options?: { showHealthyMessage?: boolean; forceNotify?: boolean }) {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) {
      this.statusBarItem.hide();
      return;
    }

    const report = await collectEnvironmentReport(workspaceFolder.uri.fsPath);
    this.updateStatusBar(report);

    if (report.issues.length === 0) {
      this.lastIssueSignature = '';
      if (options?.showHealthyMessage) {
        await vscode.window.showInformationMessage(formatEnvironmentSummary(report), { modal: false });
      }
      return;
    }

    const signature = report.issues.map(issue => issue.id).join('|');
    if (!options?.forceNotify && signature === this.lastIssueSignature) {
      return;
    }

    this.lastIssueSignature = signature;
    await vscode.window.showWarningMessage(formatEnvironmentSummary(report), { modal: true, detail: formatEnvironmentDetails(report) }, 'Re-run Check');
  }

  public dispose() {
    this.statusBarItem.dispose();
  }

  private updateStatusBar(report: EnvironmentCheckReport) {
    if (report.issues.length === 0) {
      this.statusBarItem.hide();
      return;
    }

    this.statusBarItem.text = `$(warning) Hosanna UI env (${report.issues.length})`;
    this.statusBarItem.tooltip = formatEnvironmentDetails(report);
    this.statusBarItem.show();
  }
}

interface HosannaConfiguration {
  readonly projectPath: string;
  readonly value: Record<string, unknown>;
}

async function readObject(file: string): Promise<Record<string, unknown>> {
  const value: unknown = JSON.parse(await readFile(file, 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) {throw new Error(`Expected a JSON object in ${file}.`);}
  return value as Record<string, unknown>;
}

async function findHosannaConfiguration(workspacePath: string): Promise<HosannaConfiguration | undefined> {
  let currentPath = path.resolve(workspacePath);
  while (true) {
    try {
      return { projectPath: currentPath, value: await readObject(path.join(currentPath, 'hosanna.json')) };
    } catch {
      const parentPath = path.dirname(currentPath);
      if (parentPath === currentPath) {return undefined;}
      currentPath = parentPath;
    }
  }
}

async function hasFrameworkSource(root: string, requireRealDirectories: boolean): Promise<boolean> {
  for (const directory of ['src/hosanna-ui', 'src/hosanna-bridge-core']) {
    try {
      const entry = await (requireRealDirectories ? lstat : stat)(path.join(root, directory));
      if (!entry.isDirectory()) {return false;}
    } catch {
      return false;
    }
  }
  return true;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
