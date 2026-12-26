import { JsonData } from '../async/AsyncApi';
import { IAppPerformanceSettingsJSON } from '../hosanna-api';
import {
  IAppConfigStyle,
  INodePoolPristineDefaults,
  IStyleDictionary,
  NODE_POOL_PRISTINE_DEFAULTS_WILDCARD,
} from '../views/lib/AppConfig';
import { NODE_POOL_PRISTINE_REQUIRED } from './node-pool-pristine-schema';

function isConfigSection(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sectionFields(value: unknown): Record<string, unknown> {
  if (isConfigSection(value)) return value;
  return {};
}

/**
 * Interface for configuration validation services.
 */
export interface IConfigurationValidator {
  /**
   * Validates build config configuration.
   */
  validateBuildConfig(config: JsonData): ValidationResult;

  /**
   * @deprecated Use validateBuildConfig.
   */
  validateDebugFlags(config: JsonData): ValidationResult;

  /**
   * Validates app configuration.
   */
  validateAppConfig(config: JsonData): ValidationResult;
}

/**
 * Result of a configuration validation.
 */
export interface ValidationResult {
  /** Whether the configuration is valid. */
  isValid: boolean;
  /** List of error messages. */
  errors: string[];
  /** List of warning messages. */
  warnings: string[];
}

/**
 * ConfigurationValidator validates configuration files and provides
 * detailed feedback about issues.
 */
export class ConfigurationValidator implements IConfigurationValidator {
  /**
   * Validates build config configuration.
   */
  validateBuildConfig(config: JsonData): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check for required remoteDebug section
    if (!config.remoteDebug) {
      errors.push("Missing required 'remoteDebug' section in build config");
    } else {
      const rd = sectionFields(config.remoteDebug);

      // Validate remoteDebug properties
      if (typeof rd.isEnabled !== 'boolean') {
        warnings.push("'remoteDebug.isEnabled' should be a boolean, got " + typeof rd.isEnabled);
      }

      if (rd.isEnabled && !rd.host) {
        errors.push("'remoteDebug.host' is required when remote debug is enabled");
      }

      if (rd.isEnabled && !rd.webAppServerPort) {
        warnings.push("'remoteDebug.webAppServerPort' is recommended when remote debug is enabled");
      }

      if (rd.isEnabled && !rd.deviceAppServerPort) {
        warnings.push("'remoteDebug.deviceAppServerPort' is recommended when remote debug is enabled");
      }

      if (rd.appName !== undefined && (typeof rd.appName !== 'string' || rd.appName.trim().length === 0)) {
        warnings.push("'remoteDebug.appName' should be a non-empty string when specified");
      }

      if (rd.assignPortConnectionTimeoutMs !== undefined) {
        const t = rd.assignPortConnectionTimeoutMs;
        if (typeof t !== 'number' || t <= 0 || !Number.isFinite(t)) {
          warnings.push(
            "'remoteDebug.assignPortConnectionTimeoutMs' should be a positive number (ms), or omit to use server default"
          );
        }
      }
    }

    // Check for services configuration
    if (!config.services) {
      warnings.push("No 'services' section found - using default service endpoints");
    } else {
      const services = sectionFields(config.services);

      if (!services.baseUrl) {
        warnings.push("No 'services.baseUrl' specified - API calls may fail");
      }

      if (!services.baseAuthUrl) {
        warnings.push("No 'services.baseAuthUrl' specified - authentication may fail");
      }
    }

    // Check for textToSpeech configuration
    if (config.textToSpeech && typeof sectionFields(config.textToSpeech).showAudioGuidePopup !== 'boolean') {
      warnings.push("'textToSpeech.showAudioGuidePopup' should be a boolean if specified");
    }

    // Check for device configuration
    const quality = sectionFields(config.device).forcedDeviceQuality;
    if (quality) {
      const validQualities = ['high', 'medium', 'low'];
      if (typeof quality !== 'string' || !validQualities.includes(quality)) {
        warnings.push(`'device.forcedDeviceQuality' should be one of: ${validQualities.join(', ')}`);
      }
    }

    // Validate tasks configuration
    if (config.tasks) {
      const tasks: unknown = config.tasks;

      if (!isConfigSection(tasks)) {
        errors.push("'tasks' must be an object");
      } else {
        for (const taskPoolId in tasks) {
          if (Object.keys(tasks).includes(taskPoolId)) {
            const taskCount = tasks[taskPoolId];
            if (typeof taskCount !== 'number' || taskCount < 0 || !Number.isInteger(taskCount)) {
              errors.push(`'tasks.${taskPoolId}' must be a non-negative integer, got ${typeof taskCount}`);
            }
          }
        }
      }
    }

    return { isValid: errors.length === 0, errors, warnings };
  }

  validateDebugFlags(config: JsonData): ValidationResult {
    return this.validateBuildConfig(config);
  }

  /**
   * Validates app configuration.
   */
  validateAppConfig(config: IAppConfigStyle): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check for required theme section
    if (!config.theme) {
      warnings.push("No 'theme' section found - UI may not render correctly");
    } else {
      const theme = config.theme;

      // Check for colors
      if (!theme.colors) {
        warnings.push("No 'theme.colors' section found - using default colors");
      } else {
        // Check for essential colors
        const essentialColors = ['black', 'white'];
        for (const color of essentialColors) {
          if (!theme.colors[color]) {
            warnings.push(`Essential color '${color}' not defined in theme.colors`);
          }
        }
      }

      // Check for fonts
      if (!theme.fonts) {
        warnings.push("No 'theme.fonts' section found - text may not render correctly");
      } else if (typeof theme.fonts !== 'object' || Array.isArray(theme.fonts)) {
        errors.push("'theme.fonts' must be an object");
      } else {
        for (const fontKey in theme.fonts) {
          const font = theme.fonts[fontKey];
          if (typeof font === 'string') continue;
          if (!font || typeof font !== 'object' || Array.isArray(font)) {
            errors.push(`'theme.fonts.${fontKey}' must be a string or { uri, size, delivery? }`);
            continue;
          }
          if (typeof font.uri !== 'string' || font.uri.length === 0) {
            errors.push(`'theme.fonts.${fontKey}.uri' must be a non-empty string`);
          }
          if (typeof font.size !== 'number' || font.size <= 0) {
            errors.push(`'theme.fonts.${fontKey}.size' must be a positive number`);
          }
          if (font.delivery !== undefined && font.delivery !== 'embedded' && font.delivery !== 'bundled') {
            errors.push(`'theme.fonts.${fontKey}.delivery' must be embedded or bundled`);
          }
        }
      }

      if (theme.shapes && typeof theme.shapes === 'object' && !Array.isArray(theme.shapes)) {
        for (const shapeKey in theme.shapes) {
          const shape = theme.shapes[shapeKey];
          if (!shape || typeof shape !== 'object' || Array.isArray(shape)) {
            errors.push(`'theme.shapes.${shapeKey}' must be an object`);
            continue;
          }
          const delivery = shape.delivery;
          if (delivery !== undefined && delivery !== 'runtime' && delivery !== 'embedded' && delivery !== 'bundled') {
            errors.push(`'theme.shapes.${shapeKey}.delivery' must be runtime, embedded, or bundled`);
          }
          if (__ROKU__) {
            if (delivery !== undefined && delivery !== 'runtime') {
              const compiled = theme.compiledShapes?.[shapeKey];
              if (!compiled || !('uri' in compiled) || typeof compiled.uri !== 'string' || compiled.uri.length === 0) {
                errors.push(`'theme.compiledShapes.${shapeKey}.uri' is required for ${delivery} delivery on Roku`);
              } else if (!('rendererContractVersion' in compiled) || compiled.rendererContractVersion !== 1) {
                errors.push(`'theme.compiledShapes.${shapeKey}.rendererContractVersion' must be 1 for ${delivery} delivery on Roku`);
              }
            }
          }
        }
      }
    }

    if (config.assetBundles !== undefined) {
      if (!config.assetBundles || typeof config.assetBundles !== 'object' || Array.isArray(config.assetBundles)) {
        errors.push("'assetBundles' must be an object");
      } else {
        for (const bundleKey in config.assetBundles) {
          const bundle = config.assetBundles[bundleKey];
          if (!bundle || typeof bundle.bundleId !== 'string' || bundle.bundleId.length === 0) {
            errors.push(`'assetBundles.${bundleKey}.bundleId' must be a non-empty string`);
          }
          if (!bundle || !Array.isArray(bundle.assets)) {
            errors.push(`'assetBundles.${bundleKey}.assets' must be an array`);
          }
        }
      }
    }

    // Check for views configuration
    if (!config.rows) {
      warnings.push("No 'rows' section found - UI components may not render correctly");
    }

    // Check for screens configuration
    if (!config.cells) {
      warnings.push("No 'cells' section found - cell layouts may not be defined");
    }

    if (!config.translations) {
      warnings.push("No 'translations' section found - localization may not work correctly");
    }

    // Validate performance configuration
    if (config.performance) {
      const performance = config.performance as {
        low?: IAppPerformanceSettingsJSON;
        medium?: IAppPerformanceSettingsJSON;
        high?: IAppPerformanceSettingsJSON;
        active?: IAppPerformanceSettingsJSON;
      };

      const requiredTiers = ['low', 'medium', 'high'];
      for (const tier of requiredTiers) {
        if (!performance[tier as keyof typeof performance]) {
          errors.push(`Missing required 'performance.${tier}' section`);
        } else {
          const tierConfig = performance[tier as keyof typeof performance] as IAppPerformanceSettingsJSON;

          // Validate cellPoolSettings
          if (tierConfig.cellPoolSettings !== undefined) {
            if (!Array.isArray(tierConfig.cellPoolSettings)) {
              errors.push(`'performance.${tier}.cellPoolSettings' must be an array`);
            } else {
              for (let i = 0; i < tierConfig.cellPoolSettings.length; i++) {
                const item = tierConfig.cellPoolSettings[i];
                if (!item.styleKey || typeof item.styleKey !== 'string') {
                  errors.push(`'performance.${tier}.cellPoolSettings[${i}].styleKey' must be a string`);
                }
                if (!item.className || typeof item.className !== 'string') {
                  errors.push(`'performance.${tier}.cellPoolSettings[${i}].className' must be a string`);
                }
                if (typeof item.count !== 'number' || item.count < 0) {
                  errors.push(`'performance.${tier}.cellPoolSettings[${i}].count' must be a non-negative number`);
                }
              }
            }
          }

          // Validate instancePoolSettings
          if (tierConfig.instancePoolSettings !== undefined) {
            if (!Array.isArray(tierConfig.instancePoolSettings)) {
              errors.push(`'performance.${tier}.instancePoolSettings' must be an array`);
            } else {
              for (let i = 0; i < tierConfig.instancePoolSettings.length; i++) {
                const item = tierConfig.instancePoolSettings[i];
                if (!item.styleKey || typeof item.styleKey !== 'string') {
                  errors.push(`'performance.${tier}.instancePoolSettings[${i}].styleKey' must be a string`);
                }
                if (!item.className || typeof item.className !== 'string') {
                  errors.push(`'performance.${tier}.instancePoolSettings[${i}].className' must be a string`);
                }
                if (typeof item.count !== 'number' || item.count < 0) {
                  errors.push(`'performance.${tier}.instancePoolSettings[${i}].count' must be a non-negative number`);
                }
              }
            }
          }

          // Validate animationsEnabled
          if (tierConfig.animationsEnabled !== undefined && typeof tierConfig.animationsEnabled !== 'boolean') {
            errors.push(`'performance.${tier}.animationsEnabled' must be a boolean`);
          }

          // Validate forceHDGraphics
          if (tierConfig.forceHDGraphics !== undefined && typeof tierConfig.forceHDGraphics !== 'boolean') {
            errors.push(`'performance.${tier}.forceHDGraphics' must be a boolean`);
          }
        }
      }

      // Validate optional active tier
      if (performance.active) {
        const activeConfig = performance.active;
        if (activeConfig.cellPoolSettings !== undefined && !Array.isArray(activeConfig.cellPoolSettings)) {
          errors.push("'performance.active.cellPoolSettings' must be an array");
        }
        if (activeConfig.instancePoolSettings !== undefined && !Array.isArray(activeConfig.instancePoolSettings)) {
          errors.push("'performance.active.instancePoolSettings' must be an array");
        }
        if (activeConfig.animationsEnabled !== undefined && typeof activeConfig.animationsEnabled !== 'boolean') {
          errors.push("'performance.active.animationsEnabled' must be a boolean");
        }
        if (activeConfig.forceHDGraphics !== undefined && typeof activeConfig.forceHDGraphics !== 'boolean') {
          errors.push("'performance.active.forceHDGraphics' must be a boolean");
        }
      }
    }

    this.validateNodePoolPristineDefaults(config, errors);

    return { isValid: errors.length === 0, errors, warnings };
  }

  /**
   * Validates the `nodePoolPristineDefaults` section, which NodePool uses to
   * reset pooled SG nodes to a clean state on every checkout.
   *
   * The section is REQUIRED because Roku's native pristine values for several
   * SG fields (e.g. `clippingRect`) cannot round-trip through the generic
   * NodePool snapshot — a missing config silently lets stale state leak across
   * pooled owners. See `node-pool-pristine-schema.ts` for the single source
   * of truth on required buckets/fields.
   *
   * Rules enforced:
   * - The `nodePoolPristineDefaults` section exists and is an object.
   * - Every bucket in `NODE_POOL_PRISTINE_REQUIRED` is present (at minimum the
   *   `'*'` wildcard bucket, plus any subtype bucket listed in the schema).
   * - Each required bucket has all fields listed in its schema entry.
   * - Each bucket value is an object (not an array/primitive).
   *
   * Unknown subtype buckets and extra fields are tolerated so individual apps
   * can add reset entries beyond the minimum without fighting the validator.
   */
  private validateNodePoolPristineDefaults(config: IAppConfigStyle, errors: string[]): void {
    const section = config.nodePoolPristineDefaults as INodePoolPristineDefaults | undefined;

    if (section === undefined || section === null) {
      errors.push(
        "Missing required 'nodePoolPristineDefaults' section in app config. " +
        'NodePool needs explicit pristine values for pooled SG nodes because ' +
        "Roku's native defaults cannot round-trip (see " +
        'node-pool-pristine-schema.ts). Add a `nodePoolPristineDefaults` ' +
        'block with at minimum a `"*"` bucket covering ' +
        `[${NODE_POOL_PRISTINE_REQUIRED[NODE_POOL_PRISTINE_DEFAULTS_WILDCARD].join(', ')}].`
      );
      return;
    }

    if (typeof section !== 'object' || Array.isArray(section)) {
      errors.push("'nodePoolPristineDefaults' must be an object keyed by SG subtype (or '*')");
      return;
    }

    for (const bucketKey of Object.keys(NODE_POOL_PRISTINE_REQUIRED)) {
      const requiredFields = NODE_POOL_PRISTINE_REQUIRED[bucketKey];
      const bucket = section[bucketKey];

      if (bucket === undefined || bucket === null) {
        errors.push(
          `Missing required bucket 'nodePoolPristineDefaults.${bucketKey}'. ` +
          `Add an entry with fields: [${requiredFields.join(', ')}].`
        );
        continue;
      }

      if (typeof bucket !== 'object' || Array.isArray(bucket)) {
        errors.push(
          `'nodePoolPristineDefaults.${bucketKey}' must be an object mapping field names to pristine values`
        );
        continue;
      }

      for (const field of requiredFields) {
        if ((bucket as IStyleDictionary)[field] === undefined) {
          errors.push(
            `Missing required field 'nodePoolPristineDefaults.${bucketKey}.${field}'. ` +
            'See node-pool-pristine-schema.ts for why this field needs an explicit pristine value.'
          );
        }
      }
    }
  }
}
