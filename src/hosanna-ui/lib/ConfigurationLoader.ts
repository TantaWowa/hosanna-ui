import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { JsonData } from '../async/AsyncApi';
import { ISGNScene, ISGNStandardMessageDialog } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Expression, IHosannaDevice, PlatformType, parseExpression } from '@hs-src/hosanna-bridge-core/api';
import { ILaunchArgs } from '../hosanna-api';
import { getBuildConfigRuntimePath } from './BuildConfigRuntimePath';

// Global constants defined by Vite build process (web only)
declare const IS_PRODUCTION: boolean;
declare const IS_QA: boolean;

type ConfigurationScene = Pick<ISGNScene, 'setFocus'> & { dialog?: ISGNScene['dialog'] | null };

class MissingAppConfigCandidateError extends Error {
  constructor(readonly filePath: string, cause: unknown) {
    const message = cause instanceof Error ? cause.message : String(cause);
    super(message);
    this.name = 'MissingAppConfigCandidateError';
  }
}

export interface AppConfigCandidatePathOptions {
  appConfig?: string;
  expression?: string | Expression | null;
  platform?: PlatformType | string | null;
  basePath?: string;
}

const DEFAULT_APP_CONFIG_BASE_PATH = 'pkg:/assets/meta';
const APP_CONFIG_BASE_FILE_NAME = 'app.config.json';
export const APP_CONFIG_SOURCE_PATH_KEY = '__appConfigSourcePath';

export function resolveAppConfigSelector(selector: string, basePath = DEFAULT_APP_CONFIG_BASE_PATH): string {
  if (isAbsoluteConfigPath(selector) || selector.includes('/')) {
    return selector;
  }
  if (selector.startsWith('app.config.') && selector.endsWith('.json')) {
    return joinConfigPath(basePath, selector);
  }
  if (selector.endsWith('.json')) {
    return joinConfigPath(basePath, selector);
  }
  return joinConfigPath(basePath, `app.config.${selector}.json`);
}

export function getPlatformAppConfigVariantName(platform: PlatformType | string | null | undefined): string | undefined {
  if (platform === PlatformType.Roku || platform === 'roku') {
    return 'roku';
  }
  if (platform === PlatformType.Web || platform === 'web') {
    return 'web';
  }
  return undefined;
}

export function getAppConfigCandidatePaths(options: AppConfigCandidatePathOptions = {}): string[] {
  const basePath = options.basePath ?? DEFAULT_APP_CONFIG_BASE_PATH;
  const candidates: string[] = [];
  if (options.appConfig) {
    candidates.push(resolveAppConfigSelector(options.appConfig, basePath));
  } else {
    const expression = parseExpression(options.expression);
    candidates.push(joinConfigPath(basePath, `app.config.${expression}.json`));
    const platformVariant = getPlatformAppConfigVariantName(options.platform);
    if (platformVariant && platformVariant !== expression) {
      candidates.push(joinConfigPath(basePath, `app.config.${platformVariant}.json`));
    }
  }
  candidates.push(joinConfigPath(basePath, APP_CONFIG_BASE_FILE_NAME));
  return candidates.filter((candidate, index) => candidates.indexOf(candidate) === index);
}

function joinConfigPath(basePath: string, fileName: string): string {
  return `${basePath.replace(/\/+$/, '')}/${fileName}`;
}

function isAbsoluteConfigPath(path: string): boolean {
  return path.startsWith('pkg:/') || path.startsWith('/') || /^[a-z]+:\/\//i.test(path);
}

/**
 * Interface for configuration loading services.
 */
export interface IConfigurationLoader {
  /**
   * Loads a JSON file with comprehensive error handling.
   * @param filePath - The path to the JSON file to load.
   * @param friendlyName - The friendly name of the JSON file to load.
   * @returns The JSON data from the file.
   */
  loadJsonFile(filePath: string, friendlyName: string): JsonData;
  /**
   * Loads build config from the build-time resolved configuration file.
   */
  loadBuildConfig(launchArgs?: ILaunchArgs): JsonData;

  /**
   * @deprecated Use loadBuildConfig.
   */
  loadDebugFlags(): JsonData;

  /**
   * Loads the application configuration.
   */
  loadAppConfig(launchArgs?: ILaunchArgs): HsPromise<JsonData>;

  /**
   * Shows a configuration error to the user with appropriate platform-specific UI.
   * Without options the dialog has a single OK button. With options it shows the
   * given buttons and, after closing, reports the selected button index.
   */
  showConfigurationError(title: string, message: string, options?: IConfigurationErrorOptions): void;

  /**
   * Gets the current environment (development, production, qa).
   */
  getEnvironment(): string;
}

export interface IConfigurationErrorOptions {
  buttons?: string[];
  onButtonSelected?: (index: number) => void;
}

/**
 * ConfigurationLoader handles loading and validation of configuration files
 * with proper error handling and user feedback.
 */
export class ConfigurationLoader implements IConfigurationLoader {
  /**
   * Loads a JSON file with comprehensive error handling.
   */
  loadJsonFile(filePath: string, friendlyName: string): JsonData {
    return this.loadJsonFileInternal(filePath, friendlyName, true);
  }

  private loadJsonFileInternal(filePath: string, friendlyName: string, shouldShowError: boolean, validateInheritance = false): JsonData {
    try {
      const content = ReadAsciiFile(filePath);
      if (this.isLikelyHtmlDocument(content)) {
        throw new Error(`Missing config file returned HTML fallback: ${filePath}`);
      }
      const parsed = JSON.parse(content);
      if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length === 0) {
        throw new Error('Invalid JSON file');
      }
      // Compiled configs contain no inheritance directives. Avoid walking their
      // complete view graph; escaped JSON keys still receive normal validation.
      if (validateInheritance && (content.includes('$extendFile') || content.includes('\\u'))) {
        this.validateExtendFileUsage(parsed, filePath);
      }
      console.info(`✅ Loaded ${friendlyName} from ${filePath}`);
      return parsed;
    } catch (error) {

      const env = this.getEnvironment();
      const errorMessage = error instanceof Error ? error.message : String(error);
      const message = `${friendlyName} could not be loaded from ${filePath}.

Environment: ${env}
Error: ${errorMessage}

For development:
- Ensure build-config.json exists (generated by the build-config resolver)
- Verify the file contains valid JSON syntax

For production/QA:
- Ensure build-config.json exists (generated by the build-config resolver)
- Verify the file contains valid JSON syntax

Troubleshooting:
1. Check the debug console for detailed error information
2. Verify file permissions and paths
3. Ensure JSON syntax is correct (use a JSON validator)
4. For web builds, verify Vite configuration and environment variables`;

      if (shouldShowError) {
        console.error(`[ConfigurationLoader] ${message}`);
        this.showConfigurationError(`Configuration Error: ${filePath}`, message);
      }
      throw error;
    }
  }

  /**
   * Loads build config from the canonical runtime configuration file.
   * Falls back to minimal default when file is missing (e.g. assets not deployed with Roku extension).
   */
  loadBuildConfig(launchArgs?: ILaunchArgs): JsonData {
    try {
      return this.loadJsonFile(getBuildConfigRuntimePath({ launchArgs: launchArgs as Record<string, unknown> | undefined }), 'Build config configuration');
    } catch {
      const env = this.getEnvironment();
      console.warn(
        `[ConfigurationLoader] build-config.json not found, using minimal default (env=${env}). ` +
          'Run the build-config resolver before packaged builds.'
      );
      return {
        env,
        remoteDebug: { isEnabled: false },
        $buildConfig: {
          env,
          platform: AppUtils.getPlatform(),
          sources: [],
        },
      };
    }
  }

  loadDebugFlags(): JsonData {
    console.warn('[ConfigurationLoader] loadDebugFlags is deprecated; use loadBuildConfig instead.');
    return this.loadBuildConfig();
  }

  /**
   * Loads the application configuration, resolving config variants and root-level $extendFile inheritance.
   */
  loadAppConfig(launchArgs?: ILaunchArgs): HsPromise<JsonData> {
    return new HsPromise((resolve, reject) => {
      const requestedExpression = this.getCurrentExpression(launchArgs);
      const requestedPlatform = this.getPlatformVariantName();
      const selectedPaths = getAppConfigCandidatePaths({
        appConfig: launchArgs?.appConfig,
        expression: requestedExpression,
        platform: requestedPlatform,
      });
      console.info('[ConfigurationLoader] Resolving app config');
      console.info(`[ConfigurationLoader] launchArgs.appConfig=${launchArgs?.appConfig ?? '<auto>'}`);
      console.info(`[ConfigurationLoader] expression=${requestedExpression}`);
      console.info(`[ConfigurationLoader] platform=${requestedPlatform ?? 'unknown'}`);
      for (let i = 0; i < selectedPaths.length; i++) {
        console.info(`[ConfigurationLoader] candidate[${i + 1}/${selectedPaths.length}] ${selectedPaths[i]}`);
      }
      for (let i = 0; i < selectedPaths.length; i++) {
        const configPath = selectedPaths[i];
        try {
          const shouldShowLoadError = !!launchArgs?.appConfig || i === selectedPaths.length - 1;
          const result = this.resolveAppConfigFile(configPath, [], shouldShowLoadError);
          result[APP_CONFIG_SOURCE_PATH_KEY] = configPath;
          console.info(`[ConfigurationLoader] ✅ Using app config: ${configPath}`);
          resolve(result);
          return;
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          console.warn(`[ConfigurationLoader] candidate failed: ${configPath} => ${message}`);
          if (!(error instanceof MissingAppConfigCandidateError) || !!launchArgs?.appConfig) {
            reject(error);
            return;
          }
        }
      }

      console.error('[ConfigurationLoader] FAILED to load any app config candidate');
      resolve({}); // Return empty object as last resort
    });
  }

  loadResolvedAppConfig(filePath: string): JsonData {
    return this.resolveAppConfigFile(filePath, [], true);
  }

  private resolveAppConfigFile(filePath: string, stack: string[], shouldShowLoadError: boolean): JsonData {
    if (stack.includes(filePath)) {
      throw new Error(`Circular app config inheritance detected: ${[...stack, filePath].join(' -> ')}`);
    }

    let parsed: JsonData;
    try {
      parsed = this.loadJsonFileInternal(filePath, 'App configuration', shouldShowLoadError, true);
    } catch (error) {
      if (stack.length === 0 && this.isMissingConfigFileError(error)) {
        throw new MissingAppConfigCandidateError(filePath, error);
      }
      throw error;
    }
    const extendFile = parsed['$extendFile'];
    if (extendFile === undefined) {
      return parsed;
    }

    const child = this.omitExtendFile(parsed);

    const parentPath = this.resolveConfigPath(extendFile as string, filePath);
    const parent = this.resolveAppConfigFile(parentPath, [...stack, filePath], shouldShowLoadError);
    return this.deepMerge(parent, child);
  }

  private validateExtendFileUsage(value: unknown, filePath: string, path: string = '$'): void {
    if (!value || typeof value !== 'object') {
      return;
    }

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const child = value[i];
        if (child && typeof child === 'object') {
          this.validateExtendFileUsage(child, filePath, `${path}.${i}`);
        }
      }
      return;
    }

    const record = value as Record<string, unknown>;
    const extendFile = record['$extendFile'];
    if (extendFile !== undefined) {
      if (path !== '$') {
        throw new Error(`$extendFile is only allowed at the root of ${filePath}; found at ${path}`);
      }
      if (typeof extendFile !== 'string') {
        throw new Error(`$extendFile in ${filePath} must be a string`);
      }
    }

    for (const key in record) {
      if (key === '$extendFile') {
        continue;
      }
      const child = record[key];
      if (child && typeof child === 'object') {
        this.validateExtendFileUsage(child, filePath, `${path}.${key}`);
      }
    }
  }

  private omitExtendFile(config: JsonData): JsonData {
    const result: JsonData = {};
    for (const key in config) {
      if (key !== '$extendFile') {
        result[key] = config[key];
      }
    }
    return result;
  }

  private resolveConfigPath(extendFile: string, declaringFilePath: string): string {
    if (isAbsoluteConfigPath(extendFile)) {
      return extendFile;
    }

    const baseDir = declaringFilePath.slice(0, declaringFilePath.lastIndexOf('/') + 1);
    return this.normalizeConfigPath(`${baseDir}${extendFile}`);
  }

  private normalizeConfigPath(path: string): string {
    const prefix = path.startsWith('pkg:/') ? 'pkg:/' : path.startsWith('/') ? '/' : '';
    const rest = prefix ? path.slice(prefix.length) : path;
    const parts: string[] = [];
    for (const part of rest.split('/')) {
      if (!part || part === '.') {
        continue;
      }
      if (part === '..') {
        parts.pop();
        continue;
      }
      parts.push(part);
    }
    return `${prefix}${parts.join('/')}`;
  }

  private isMissingConfigFileError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return message.includes('Failed to load file:') ||
      message.includes('Failed to load file from assets:') ||
      message.includes('Failed to load file from bundle:') ||
      message.includes('Missing config file returned HTML fallback:') ||
      message.includes('Unexpected token \'<\', "<!DOCTYPE "') ||
      message.startsWith('missing ');
  }

  private isLikelyHtmlDocument(content: string): boolean {
    return /^\s*<(?:!doctype|html|head|body)\b/i.test(content);
  }

  private deepMerge(parent: unknown, child: unknown): JsonData {
    if (this.isPlainObject(parent) && this.isPlainObject(child)) {
      const merged: JsonData = { ...(parent as JsonData) };
      const childRecord = child as JsonData;
      for (const key in childRecord) {
        merged[key] = this.deepMerge(merged[key], childRecord[key]);
      }
      return merged;
    }

    if (Array.isArray(child)) {
      return child.slice() as unknown as JsonData;
    }

    return child as JsonData;
  }

  private isPlainObject(value: unknown): value is JsonData {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  private getCurrentExpression(launchArgs?: ILaunchArgs): Expression {
    if (launchArgs?.expression) {
      return parseExpression(launchArgs.expression);
    }
    try {
      const device = AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
      return parseExpression(device?.expression);
    } catch {
      return Expression.TV;
    }
  }

  private getPlatformVariantName(): string | undefined {
    try {
      const platform = AppUtils.getPlatform();
      if (platform === PlatformType.Roku) {
        return 'roku';
      }
      if (platform === PlatformType.Web) {
        return 'web';
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  /**
   * Gets the current environment based on build-time constants or runtime detection.
   */
  getEnvironment(): string {
    // Check for environment constants defined by Vite build process
    if (typeof IS_PRODUCTION !== 'undefined' && IS_PRODUCTION) return 'prod';
    if (typeof IS_QA !== 'undefined' && IS_QA) return 'qa';

    // Default to dev
    return 'dev';
  }

  /**
   * Shows a configuration error with platform-appropriate UI.
   */
  showConfigurationError(title: string, message: string, options?: IConfigurationErrorOptions): void {
    console.error(`FATAL CONFIGURATION ERROR: ${title}`);
    console.error(message);
    const dialog = CreateObject<ISGNStandardMessageDialog>('roSGNode', 'StandardMessageDialog');
    dialog.title = title;
    dialog.message = [message];
    dialog.buttons = options?.buttons && options.buttons.length > 0 ? options.buttons : ["OK"];
    const globalAA: { scene?: ConfigurationScene } = GetGlobalAA();
    const scene = globalAA?.scene;
    if (scene) {
      scene.dialog = dialog;

      const cleanupDialogObservers = () => {
        dialog.unobserveFieldScoped('buttonSelected');
        dialog.unobserveFieldScoped('wasClosed');
      };
      dialog.observeFieldScoped('buttonSelected', () => {
        console.info('Dialog button selected, closing dialog');
        cleanupDialogObservers();
        scene.dialog = null;
        dialog.close = true;
        scene.setFocus(true);
        if (options?.onButtonSelected) options.onButtonSelected(dialog.buttonSelected as number);
      });
      dialog.observeFieldScoped('wasClosed', () => {
        cleanupDialogObservers();
        scene.setFocus(true);
      });
    } else {
      console.error('Scene not found, Must be running from backgroud task. cannot show configuration error');
    }
  }
}
