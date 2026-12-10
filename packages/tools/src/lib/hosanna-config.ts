import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { resolveCompilerProject } from '../updater/compiler-project.js';
import {
  BUNDLED_COMPILER_RELEASE_CHOICES,
  formatCompilerReleaseDate,
  loadCompilerReleaseChoices,
  type CompilerReleaseCatalogSource,
} from '../updater/compiler-release-catalog.js';
import { assertMutableProjectFilesAreNotSymlinks } from './project-file-safety.js';

export type HosannaConfigField = 'transpiler-version';

export type HosannaConfigUpdates = Partial<Record<HosannaConfigField | 'config-catalog-url', string>>;

export type HosannaConfigChoice = {
  label: string;
  value: string;
  recommended?: boolean;
  default?: boolean;
  description?: string;
  releasedAt?: string;
};

export type HosannaConfigCatalog = {
  schemaVersion: 1;
  transpilerVersions: HosannaConfigChoice[];
};

export type CatalogLoadSource = 'bundled' | 'remote';

export type LoadHosannaConfigCatalogOptions = {
  cwd?: string;
  catalogUrl?: string;
  fetchText?: (url: string) => Promise<string>;
  fetchCompilerReleases?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  /** @deprecated Public npm compiler releases do not require a license. Ignored. */
  compilerLicenseKey?: string;
  compilerReleaseLimit?: number;
};

export type LoadHosannaConfigCatalogResult = {
  catalog: HosannaConfigCatalog;
  source: CatalogLoadSource;
  catalogUrl?: string;
  compilerReleaseSource: CompilerReleaseCatalogSource;
  warnings: string[];
};

export type HosannaConfigAction = 'wizard' | 'show' | 'set';
export type RunHosannaConfigOptions = {
  action?: HosannaConfigAction;
  cwd?: string;
  catalogUrl?: string;
  updates?: HosannaConfigUpdates;
  prompt?: (question: string) => Promise<string>;
  writeStdout?: (text: string) => void;
  fetchText?: (url: string) => Promise<string>;
  fetchCompilerReleases?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  /** @deprecated Public npm compiler releases do not require a license. Ignored. */
  compilerLicenseKey?: string;
  compilerReleaseLimit?: number;
};

export type RunHosannaConfigResult = {
  updated: boolean;
  runFix: boolean;
  config: Record<string, unknown>;
  catalogSource?: CatalogLoadSource;
  catalogUrl?: string;
  warnings: string[];
  message: string;
};

const FIELD_ORDER: HosannaConfigField[] = ['transpiler-version'];
const FIELD_LABELS: Record<HosannaConfigField, string> = { 'transpiler-version': 'Hosanna compiler version' };
type HosannaConfigCatalogListKey = Exclude<keyof HosannaConfigCatalog, 'schemaVersion'>;
const FIELD_CATALOG_KEYS: Record<HosannaConfigField, HosannaConfigCatalogListKey> = { 'transpiler-version': 'transpilerVersions' };
export const DEFAULT_HOSANNA_CONFIG_CATALOG: HosannaConfigCatalog = {
  schemaVersion: 1,
  transpilerVersions: [...BUNDLED_COMPILER_RELEASE_CHOICES],
};

function resolveCwd(cwd: string | undefined): string {
  return path.resolve(cwd ?? process.cwd());
}

function getHosannaJsonPath(cwd: string): string {
  return path.join(cwd, 'hosanna.json');
}

function readHosannaJson(cwd: string, options: { allowMissing?: boolean } = {}): Record<string, unknown> {
  const configPath = getHosannaJsonPath(cwd);
  if (!fs.existsSync(configPath)) {
    if (options.allowMissing) return {};
    throw new Error(`hosanna.json not found at ${configPath}`);
  }
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, unknown>;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read hosanna.json at ${configPath}: ${message}`);
  }
}

function writeHosannaJson(cwd: string, config: Record<string, unknown>): void {
  assertMutableProjectFilesAreNotSymlinks(cwd, ['hosanna.json']);
  fs.writeFileSync(getHosannaJsonPath(cwd), JSON.stringify(config, null, 2) + '\n', 'utf8');
}

function isCatalogChoice(value: unknown): value is HosannaConfigChoice {
  return Boolean(
    value &&
    typeof value === 'object' &&
    typeof (value as HosannaConfigChoice).label === 'string' &&
    typeof (value as HosannaConfigChoice).value === 'string',
  );
}

function isCatalog(value: unknown): value is HosannaConfigCatalog {
  if (!value || typeof value !== 'object') return false;
  const catalog = value as HosannaConfigCatalog;
  return catalog.schemaVersion === 1 &&
    Array.isArray(catalog.transpilerVersions) &&
    catalog.transpilerVersions.every(isCatalogChoice);
}

async function defaultFetchText(url: string): Promise<string> {
  const fetchFn = (globalThis as { fetch?: typeof fetch }).fetch;
  if (!fetchFn) {
    throw new Error('global fetch is not available');
  }
  const response = await fetchFn(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`catalog request failed with status ${response.status}`);
  }
  return response.text();
}

function getCatalogUrl(cwd: string, explicitCatalogUrl?: string): string | undefined {
  if (explicitCatalogUrl && explicitCatalogUrl.trim()) {
    return explicitCatalogUrl.trim();
  }
  const envCatalogUrl = process.env.HOSANNA_CONFIG_CATALOG_URL;
  if (envCatalogUrl && envCatalogUrl.trim()) {
    return envCatalogUrl.trim();
  }
  try {
    const config = readHosannaJson(cwd);
    const configCatalogUrl = config['config-catalog-url'];
    if (typeof configCatalogUrl === 'string' && configCatalogUrl.trim()) {
      return configCatalogUrl.trim();
    }
  } catch {
    // A missing or invalid project config should not block the bundled catalog.
  }
  return undefined;
}

export async function loadHosannaConfigCatalog(
  options: LoadHosannaConfigCatalogOptions = {},
): Promise<LoadHosannaConfigCatalogResult> {
  const cwd = resolveCwd(options.cwd);
  const catalogUrl = getCatalogUrl(cwd, options.catalogUrl);
  const warnings: string[] = [];
  let catalog = DEFAULT_HOSANNA_CONFIG_CATALOG;
  let source: CatalogLoadSource = 'bundled';
  if (!catalogUrl) {
    source = 'bundled';
  } else {
    try {
      const text = await (options.fetchText ?? defaultFetchText)(catalogUrl);
      const parsed = JSON.parse(text) as unknown;
      if (!isCatalog(parsed)) {
        throw new Error('catalog JSON does not match schemaVersion 1');
      }
      catalog = parsed;
      source = 'remote';
    } catch (error) {
      warnings.push(`Failed to load Hosanna config catalog from ${catalogUrl}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const compilerReleases = await loadCompilerReleaseChoices({
    fetchReleases: options.fetchCompilerReleases,
    maxReleases: options.compilerReleaseLimit,
  });
  warnings.push(...compilerReleases.warnings);

  return {
    catalog: {
      ...catalog,
      transpilerVersions: compilerReleases.choices,
    },
    source,
    catalogUrl,
    compilerReleaseSource: compilerReleases.source,
    warnings,
  };
}

export function formatHosannaConfig(config: Record<string, unknown>): string {
  const lines = ['hosanna.json config:'];
  lines.push('framework: npm package.json and package-lock.json');
  for (const field of FIELD_ORDER) {
    const value = config[field];
    lines.push(`${field}: ${typeof value === 'string' ? value : '(unset)'}`);
  }
  const catalogUrl = config['config-catalog-url'];
  if (typeof catalogUrl === 'string' && catalogUrl.trim()) {
    lines.push(`config-catalog-url: ${catalogUrl}`);
  }
  return lines.join('\n');
}

function normalizeChoiceLabel(choice: HosannaConfigChoice): string {
  const markers = [
    choice.recommended ? 'recommended' : '',
    choice.default ? 'default' : '',
  ].filter(Boolean);
  const markerText = markers.length > 0 ? ` (${markers.join(', ')})` : '';
  const valueText = choice.value === '' ? '(empty)' : choice.value;
  const releaseText = choice.releasedAt ? `, released ${formatCompilerReleaseDate(choice.releasedAt)}` : '';
  const description = choice.description ? ` - ${choice.description}` : '';
  return `${choice.label}: ${valueText}${markerText}${releaseText}${description}`;
}

function choicesForField(
  field: HosannaConfigField,
  currentValue: string | undefined,
  catalog: HosannaConfigCatalog,
): HosannaConfigChoice[] {
  const choices: HosannaConfigChoice[] = [];
  if (currentValue !== undefined) {
    const currentCatalogChoice = catalog[FIELD_CATALOG_KEYS[field]].find(choice => choice.value === currentValue);
    choices.push({
      label: currentValue === '' ? 'Current: no branch' : 'Current',
      value: currentValue,
      default: true,
      releasedAt: currentCatalogChoice?.releasedAt,
    });
  }
  for (const choice of catalog[FIELD_CATALOG_KEYS[field]]) {
    if (!choices.some(existing => existing.value === choice.value)) {
      choices.push(choice);
    }
  }
  return choices;
}

async function defaultPrompt(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise(resolve => {
    rl.question(question, answer => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function promptForField(
  field: HosannaConfigField,
  currentValue: string | undefined,
  catalog: HosannaConfigCatalog,
  prompt: (question: string) => Promise<string>,
  writeStdout: (text: string) => void,
): Promise<string> {
  const choices = choicesForField(field, currentValue, catalog);
  writeStdout('');
  writeStdout(`${FIELD_LABELS[field]}`);
  if (currentValue !== undefined) {
    writeStdout(`Current: ${currentValue === '' ? '(empty)' : currentValue}`);
  }
  choices.forEach((choice, index) => {
    writeStdout(`${index + 1}. ${normalizeChoiceLabel(choice)}`);
  });
  writeStdout('custom. Enter a custom value');

  while (true) {
    const answer = (await prompt(`Select ${field} [1]: `)).trim();
    if (answer === '') {
      return choices[0]?.value ?? '';
    }
    if (answer.toLowerCase() === 'custom' || answer.toLowerCase() === 'c') {
      return (await prompt(`Custom ${field}: `)).trim();
    }
    const index = Number.parseInt(answer, 10);
    if (Number.isInteger(index) && index >= 1 && index <= choices.length) {
      return choices[index - 1]?.value ?? '';
    }
    writeStdout(`Invalid selection: ${answer}`);
  }
}

function applyUpdates(config: Record<string, unknown>, updates: HosannaConfigUpdates): Record<string, unknown> {
  const next = { ...config };
  for (const [key, value] of Object.entries(updates)) {
    if (value !== undefined) {
      if (key !== 'transpiler-version' && key !== 'config-catalog-url') {
        throw new Error(`Unsupported hosanna.json setting: ${key}. Manage the framework dependency with npm.`);
      }
      next[key] = value;
    }
  }
  return next;
}

function hasUpdates(updates: HosannaConfigUpdates | undefined): updates is HosannaConfigUpdates {
  return Boolean(updates && Object.values(updates).some(value => value !== undefined));
}

export async function runHosannaConfig(options: RunHosannaConfigOptions = {}): Promise<RunHosannaConfigResult> {
  const cwd = resolveCwd(options.cwd);
  const action = options.action ?? 'wizard';
  const prompt = options.prompt ?? defaultPrompt;
  const writeStdout = options.writeStdout ?? ((text: string) => console.info(text));
  const config = readHosannaJson(cwd, { allowMissing: true });
  const compiler = resolveCompilerProject(cwd);
  if (compiler.source === 'npm') {
    if (action !== 'show') throw new Error('Compiler versions are managed by package.json and its lockfile. Run hst compiler:install <version> to update the npm dependency.');
    const message = `Framework, tools, and compiler versions: package.json and its lockfile\n@tantawowa/hsc: ${compiler.declaredVersion ?? '(invalid)'}\nResolved compiler: ${compiler.requiredVersion ?? '(not installed)'}${compiler.error ? `\n${compiler.error}` : ''}`;
    writeStdout(message);
    return { updated: false, runFix: false, config, warnings: [], message };
  }

  if (action === 'show') {
    const message = formatHosannaConfig(config);
    writeStdout(message);
    return {
      updated: false,
      runFix: false,
      config,
      warnings: [],
      message,
    };
  }

  if (action === 'set') {
    if (!hasUpdates(options.updates)) {
      const message = 'No config values provided; leaving hosanna.json unchanged.';
      writeStdout(message);
      return {
        updated: false,
        runFix: false,
        config,
        warnings: [],
        message,
      };
    }
    const next = applyUpdates(config, options.updates);
    writeHosannaJson(cwd, next);
    const message = 'Updated hosanna.json config.';
    writeStdout(message);
    return {
      updated: true,
      runFix: false,
      config: next,
      warnings: [],
      message,
    };
  }

  const catalogResult = await loadHosannaConfigCatalog({
    cwd,
    catalogUrl: options.catalogUrl,
    fetchText: options.fetchText,
    fetchCompilerReleases: options.fetchCompilerReleases,
    compilerReleaseLimit: options.compilerReleaseLimit,
  });
  for (const warning of catalogResult.warnings) {
    writeStdout(`Warning: ${warning}`);
  }
  writeStdout(`Using ${catalogResult.source} Hosanna config catalog${catalogResult.catalogUrl ? `: ${catalogResult.catalogUrl}` : ''}.`);
  writeStdout(`Using ${catalogResult.compilerReleaseSource} compiler release catalog.`);
  const updates: HosannaConfigUpdates = {};
  for (const field of FIELD_ORDER) {
    const currentValue = typeof config[field] === 'string' ? config[field] as string : undefined;
    updates[field] = await promptForField(field, currentValue, catalogResult.catalog, prompt, writeStdout);
  }
  const next = applyUpdates(config, updates);
  writeHosannaJson(cwd, next);
  const fixAnswer = (await prompt('Run hst env fix now? [y/N]: ')).trim().toLowerCase();
  const runFix = fixAnswer === 'y' || fixAnswer === 'yes';
  const message = 'Updated hosanna.json config.';
  writeStdout(message);
  return {
    updated: true,
    runFix,
    config: next,
    catalogSource: catalogResult.source,
    catalogUrl: catalogResult.catalogUrl,
    warnings: catalogResult.warnings,
    message,
  };
}
