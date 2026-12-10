import * as fs from 'fs';
import * as path from 'path';

export type JsonObject = Record<string, unknown>;

export interface ResolveAppConfigOptions {
  cwd?: string;
  input?: string;
  expression?: string;
  platform?: string;
}

export interface ResolvedAppConfig {
  config: JsonObject;
  selectedFile: string;
  dependencyFiles: string[];
}

export function resolveAppConfig(options: ResolveAppConfigOptions = {}): ResolvedAppConfig {
  platformToVariant(options.platform);
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const selectedFile = resolveInputFile(cwd, options);
  const dependencies: string[] = [];
  const config = resolveAppConfigFile(selectedFile, [], dependencies);
  return {
    config,
    selectedFile,
    dependencyFiles: dependencies,
  };
}

export function resolveAppConfigInput(cwd: string, input?: string): string {
  const root = path.resolve(cwd);
  const selector = input?.trim();
  if (!selector) {
    return path.join(root, 'assets', 'meta', 'app.config.json');
  }
  if (path.isAbsolute(selector)) {
    return path.normalize(selector);
  }
  if (selector.includes('/') || selector.includes('\\')) {
    return path.resolve(root, selector);
  }
  if (selector.endsWith('.json')) {
    return path.join(root, 'assets', 'meta', selector);
  }
  return path.join(root, 'assets', 'meta', `app.config.${selector}.json`);
}

function resolveInputFile(cwd: string, options: ResolveAppConfigOptions): string {
  if (options.input) {
    return resolveAppConfigInput(cwd, options.input);
  }

  for (const candidate of getCandidateFiles(cwd, options.expression, options.platform)) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return path.join(cwd, 'assets', 'meta', 'app.config.json');
}

function getCandidateFiles(cwd: string, expression?: string, platform?: string): string[] {
  const candidates: string[] = [];
  if (expression) {
    candidates.push(resolveAppConfigInput(cwd, expression));
  }
  if (platform && platform !== expression) {
    candidates.push(resolveAppConfigInput(cwd, platform));
  }
  const platformVariant = platformToVariant(platform);
  if (platformVariant && platformVariant !== expression && platformVariant !== platform) {
    candidates.push(resolveAppConfigInput(cwd, platformVariant));
  }
  candidates.push(resolveAppConfigInput(cwd, 'app.config.json'));
  return candidates.filter((candidate, index) => candidates.indexOf(candidate) === index);
}

function resolveAppConfigFile(filePath: string, stack: string[], dependencies: string[]): JsonObject {
  const normalizedFilePath = path.normalize(filePath);
  if (stack.includes(normalizedFilePath)) {
    throw new Error(`Circular app config inheritance detected: ${[...stack, normalizedFilePath].join(' -> ')}`);
  }
  if (!fs.existsSync(normalizedFilePath)) {
    throw new Error(`App config file not found: ${normalizedFilePath}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(normalizedFilePath, 'utf-8'));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse app config ${normalizedFilePath}: ${message}`);
  }
  if (!isPlainObject(parsed)) {
    throw new Error(`App config must be a JSON object: ${normalizedFilePath}`);
  }

  validateExtendFileUsage(parsed, normalizedFilePath);
  const extendFile = parsed.$extendFile;
  const child = omitExtendFile(parsed);
  let resolved = child;
  if (extendFile !== undefined) {
    const parentFile = resolveExtendFilePath(extendFile, normalizedFilePath);
    const parent = resolveAppConfigFile(parentFile, [...stack, normalizedFilePath], dependencies);
    resolved = deepMerge(parent, child) as JsonObject;
  }

  if (!dependencies.includes(normalizedFilePath)) {
    dependencies.push(normalizedFilePath);
  }
  return resolved;
}

function validateExtendFileUsage(value: unknown, filePath: string, jsonPath = '$'): void {
  if (!value || typeof value !== 'object') {
    return;
  }
  const record = value as JsonObject;
  if (Object.prototype.hasOwnProperty.call(record, '$extendFile')) {
    if (jsonPath !== '$') {
      throw new Error(`$extendFile is only allowed at the root of ${filePath}; found at ${jsonPath}`);
    }
    if (typeof record.$extendFile !== 'string') {
      throw new Error(`$extendFile in ${filePath} must be a string`);
    }
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => validateExtendFileUsage(item, filePath, `${jsonPath}.${index}`));
    return;
  }
  for (const key of Object.keys(record)) {
    if (key !== '$extendFile') {
      validateExtendFileUsage(record[key], filePath, `${jsonPath}.${key}`);
    }
  }
}

function omitExtendFile(config: JsonObject): JsonObject {
  const result: JsonObject = {};
  for (const key of Object.keys(config)) {
    if (key !== '$extendFile') {
      result[key] = config[key];
    }
  }
  return result;
}

function resolveExtendFilePath(extendFile: unknown, declaringFilePath: string): string {
  if (typeof extendFile !== 'string') {
    throw new Error(`$extendFile in ${declaringFilePath} must be a string`);
  }
  if (path.isAbsolute(extendFile)) {
    return path.normalize(extendFile);
  }
  return path.normalize(path.resolve(path.dirname(declaringFilePath), extendFile));
}

function deepMerge(parent: unknown, child: unknown): unknown {
  if (isPlainObject(parent) && isPlainObject(child)) {
    const merged: JsonObject = { ...parent };
    for (const key of Object.keys(child)) {
      merged[key] = deepMerge(merged[key], child[key]);
    }
    return merged;
  }
  if (Array.isArray(child)) {
    return child.slice();
  }
  return child;
}

function isPlainObject(value: unknown): value is JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function platformToVariant(platform?: string): string | undefined {
  if (!platform) return undefined;
  if (platform === 'roku') return 'roku';
  if (platform === 'web' || platform === 'browser') return 'web';
  throw new Error('App configuration supports only roku or web.');
}
