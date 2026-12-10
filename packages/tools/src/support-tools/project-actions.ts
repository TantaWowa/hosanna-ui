import fs from 'fs';
import path from 'path';
import { spawnSync, type SpawnSyncReturns } from 'child_process';

export type NpmProjectAction = { kind: 'npm'; command: string };
export type ProjectAction = NpmProjectAction;

export type ProjectActionRule = {
  name: string;
  description?: string;
  globs: string[];
  actions: ProjectAction[];
};

export type MatchedProjectActionRule = ProjectActionRule & { matchedFiles: string[] };

export type ProjectActionSelection = {
  section: string;
  changedFiles: string[];
  matchedRules: MatchedProjectActionRule[];
  actions: ProjectAction[];
};

export type ProjectActionRunner = (
  command: string,
  args: string[],
  options: { cwd: string; stdio: 'inherit' },
) => Pick<SpawnSyncReturns<Buffer>, 'status' | 'error'>;

function globToRegExp(glob: string): RegExp {
  let expression = '^';
  for (let index = 0; index < glob.length; index++) {
    const character = glob[index];
    if (character === '*') {
      const isDouble = glob[index + 1] === '*';
      if (isDouble) {
        index++;
        if (glob[index + 1] === '/') {
          index++;
          expression += '(?:.*/)?';
        } else {
          expression += '.*';
        }
      } else {
        expression += '[^/]*';
      }
    } else if (character === '?') {
      expression += '[^/]';
    } else {
      expression += character.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
    }
  }
  return new RegExp(`${expression}$`);
}

export function matchesProjectPath(filePath: string, glob: string): boolean {
  return globToRegExp(glob).test(filePath.replaceAll('\\', '/'));
}

function validateRule(value: unknown, index: number, section: string): ProjectActionRule {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`hst.json ${section}[${index}] must be an object`);
  }
  const rule = value as Record<string, unknown>;
  if (typeof rule.name !== 'string' || !rule.name) {
    throw new Error(`hst.json ${section}[${index}].name must be a non-empty string`);
  }
  if (!Array.isArray(rule.globs) || rule.globs.length === 0 || rule.globs.some(glob => typeof glob !== 'string' || !glob)) {
    throw new Error(`hst.json ${section}[${index}].globs must be a non-empty string array`);
  }
  for (const glob of rule.globs as string[]) {
    if (path.isAbsolute(glob) || glob.split('/').includes('..')) {
      throw new Error(`hst.json ${section}[${index}] contains unsafe glob ${glob}`);
    }
    globToRegExp(glob);
  }
  if (!Array.isArray(rule.actions) || rule.actions.length === 0) {
    throw new Error(`hst.json ${section}[${index}].actions must be a non-empty array`);
  }
  for (const [actionIndex, actionValue] of rule.actions.entries()) {
    const action = actionValue as Record<string, unknown> | undefined;
    const valid = action?.kind === 'npm' && typeof action.command === 'string' && action.command.length > 0;
    if (!valid) {
      throw new Error(`hst.json ${section}[${index}].actions[${actionIndex}] must be an npm action`);
    }
  }
  return value as ProjectActionRule;
}

export function selectProjectActions(config: Record<string, unknown>, section: string, changedFiles: string[]): ProjectActionSelection {
  const rawRules = config[section];
  if (rawRules === undefined) {
    throw new Error(`hst.json does not define a ${section} section`);
  }
  if (!Array.isArray(rawRules)) {
    throw new Error(`hst.json ${section} must be an array`);
  }
  const rules = rawRules.map((rule, index) => validateRule(rule, index, section));
  const normalizedFiles = [...new Set(changedFiles.map(file => file.trim().replaceAll('\\', '/')).filter(Boolean))].sort();
  const matchedRules = rules.flatMap(rule => {
    const matchedFiles = normalizedFiles.filter(file => rule.globs.some(glob => matchesProjectPath(file, glob)));
    return matchedFiles.length > 0 ? [{ ...rule, matchedFiles }] : [];
  });
  const actionKeys = new Set<string>();
  const actions = matchedRules.flatMap(rule => rule.actions).filter(action => {
    const key = JSON.stringify(action);
    if (actionKeys.has(key)) return false;
    actionKeys.add(key);
    return true;
  });
  return { section, changedFiles: normalizedFiles, matchedRules, actions };
}

export function changedProjectFiles(base: string, head: string, cwd = process.cwd()): string[] {
  const result = spawnSync('git', ['diff', '--name-status', '--find-renames', '--diff-filter=ACDMRTUXB', '-z', base, head], {
    cwd,
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(result.stderr.trim() || `Could not compare ${base} with ${head}`);
  const fields = result.stdout.split('\0');
  const files: string[] = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index++];
    if (!status) continue;
    const firstPath = fields[index++];
    if (firstPath) files.push(firstPath);
    if (status.startsWith('R') || status.startsWith('C')) {
      const secondPath = fields[index++];
      if (secondPath) files.push(secondPath);
    }
  }
  return files;
}

export function loadProjectActionConfig(cwd = process.cwd()): Record<string, unknown> {
  const configPath = path.join(cwd, 'hst.json');
  if (!fs.existsSync(configPath)) throw new Error(`No hst.json found in ${cwd}`);
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, unknown>;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read hst.json at ${configPath}: ${message}`);
  }
}

export function runSelectedNpmActions(selection: ProjectActionSelection, cwd = process.cwd(), runner: ProjectActionRunner = spawnSync): void {
  for (const action of selection.actions) {
    console.info(`Running npm script: ${action.command}`);
    const result = runner('npm', ['run', action.command], { cwd, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`npm run ${action.command} failed with exit code ${result.status ?? 'unknown'}`);
  }
}

export function writeProjectActionGitHubOutputs(outputPath: string | undefined, selection: ProjectActionSelection): void {
  if (!outputPath) return;
  fs.appendFileSync(outputPath, [
    `matched=${selection.matchedRules.length > 0}`,
    `matched_rules=${JSON.stringify(selection.matchedRules.map(rule => rule.name))}`,
    `actions=${JSON.stringify(selection.actions)}`,
    '',
  ].join('\n'));
}
