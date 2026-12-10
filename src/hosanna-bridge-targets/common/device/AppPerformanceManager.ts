import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import {
  AggregateViewHibernationPolicy,
  IAppPerformanceConfig,
  IAppPerformanceSettings,
  IAppPerformanceSettingsJSON,
  ICellPreloadConfig,
  IInstancePoolPreloadConfig
} from '@hs-src/hosanna-ui/hosanna-api';
import { parseAggregateViewHibernationPolicyFromJson } from '@hs-src/hosanna-ui/views/aggregate-views/aggregate-transition-hibernation-policy';
import { IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { DeviceQuality } from '@hs-src/hosanna-bridge-core/device-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

export interface IAppPerformanceManager {
  configure(): Promise<void>;
  getPerformanceConfig(): IAppPerformanceConfig;
  getActiveSettings(): IAppPerformanceSettings;
}

/**
 * AppPerformanceManager handles loading and configuring performance settings from app.config.json.
 * It resolves class names to constructors using hs_getClassConstructor and selects the appropriate
 * performance tier based on device quality.
 */
export class AppPerformanceManager implements IAppPerformanceManager {
  @inject({ eager: true }) appConfig!: IAppConfig;
  @inject({ eager: true }) hosannaDevice!: IHosannaDevice;

  private performanceConfig: IAppPerformanceConfig | null = null;
  private activeSettings: IAppPerformanceSettings | null = null;

  /**
   * Configures performance settings by loading from app.config.json, resolving classes, and selecting active tier.
   * Note: Class registry initialization is handled by BaseApp.runAppLaunchSequence() before this is called.
   * This method will wait for the registry to be initialized if it's not ready yet.
   */
  async configure(): Promise<void> {
    console.info('[AppPerformanceManager] Configuring performance settings...');

    // Ensure class registry is initialized before proceeding (web platform only)
    if (__WEB__) {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      //@ts-ignore - this does not run on roku
      // hs:ignore-next-line
      await this.ensureClassRegistryInitialized();
    }

    try {
      // Load performance config from app.config.json
      const performanceConfigJSON = this.appConfig.get<{
        low: IAppPerformanceSettingsJSON;
        medium: IAppPerformanceSettingsJSON;
        high: IAppPerformanceSettingsJSON;
        active?: IAppPerformanceSettingsJSON;
      }>('performance');

      if (!performanceConfigJSON) {
        console.warn('[AppPerformanceManager] No performance config found in app.config.json, using defaults');
        this.performanceConfig = this.getDefaultConfig();
        this.activeSettings = this.selectActiveSettings(this.performanceConfig);
        this.registerSettings();
        return Promise.resolve();
      }

      // Resolve classes and convert JSON config to runtime config
      const low = this.resolveClasses(performanceConfigJSON.low);
      const medium = this.resolveClasses(performanceConfigJSON.medium);
      const high = this.resolveClasses(performanceConfigJSON.high);

      this.performanceConfig = {
        low,
        medium,
        high,
        active: performanceConfigJSON.active ? this.resolveClasses(performanceConfigJSON.active) : this.selectActiveSettings({ low, medium, high })
      };

      this.activeSettings = this.performanceConfig.active;

      console.info('[AppPerformanceManager] Performance config loaded successfully');
      console.info(`[AppPerformanceManager] Active tier: ${this.getDeviceQualityTier()}`);

      this.registerSettings();
    } catch (error) {
      console.error('[AppPerformanceManager] Failed to configure performance settings:', error);
      console.warn('[AppPerformanceManager] Falling back to defaults');
      this.performanceConfig = this.getDefaultConfig();
      this.activeSettings = this.selectActiveSettings(this.performanceConfig);
      this.registerSettings();
    }
    return Promise.resolve();
  }

  /**
   * Gets the performance config with all tiers.
   */
  getPerformanceConfig(): IAppPerformanceConfig {
    if (!this.performanceConfig) {
      throw new Error('AppPerformanceManager not configured. Call configure() first.');
    }
    return this.performanceConfig;
  }

  /**
   * Gets the active performance settings based on device quality.
   */
  getActiveSettings(): IAppPerformanceSettings {
    if (!this.activeSettings) {
      throw new Error('AppPerformanceManager not configured. Call configure() first.');
    }
    return this.activeSettings;
  }

  /**
   * Ensures the class registry is initialized before resolving classes.
   * On web platform, this waits for hs_initializeClassRegistry() to complete if needed.
   */
  private async ensureClassRegistryInitialized(): Promise<void> {
    // Only needed on web platform (Roku doesn't use dynamic class loading)
    if (__ROKU__) {
      return;
    }

    // On web platform, ensure the class registry is initialized
    // This is a safety check in case Step 4 hasn't completed yet
    if (__WEB__) {
      try {
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        //@ts-ignore - this does not run on roku
        // hs:ignore-next-line
        const webGlobals = await import('@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web');
        if (!webGlobals.hs_initializeClassRegistry) {
          throw new Error('hs_initializeClassRegistry function not found in web globals');
        }
        // This is idempotent - it will return early if already initialized
        // hs:ignore-next-line - this does not run on roku
        await webGlobals.hs_initializeClassRegistry();
        console.debug('[AppPerformanceManager] Verified class registry is initialized');
      } catch (error) {
        // If we can't initialize, resolveClasses will handle errors gracefully
        console.error('[AppPerformanceManager] Could not verify class registry initialization:', error);
        throw error; // Re-throw to prevent silent failure
      }
    }
  }

  /**
   * Resolves className strings to class constructors using hs_getClassConstructor.
   */
  private resolveClasses(settingsJSON: IAppPerformanceSettingsJSON): IAppPerformanceSettings {
    const cellPoolSettings: ICellPreloadConfig[] = [];
    const instancePoolSettings: IInstancePoolPreloadConfig[] = [];

    // Resolve cell pool settings
    for (const config of settingsJSON.cellPoolSettings || []) {
      try {
        const clazz = hs_getClassByName(config.className);
        cellPoolSettings.push({
          styleKey: config.styleKey,
          clazz,
          count: config.count
        });
      } catch (error) {
        console.error(`[AppPerformanceManager] Failed to resolve class ${config.className} for cell pool:`, error);
        // Skip this entry but continue with others
      }
    }

    // Resolve instance pool settings
    for (const config of settingsJSON.instancePoolSettings || []) {
      try {
        const clazz = hs_getClassByName(config.className);
        instancePoolSettings.push({
          styleKey: config.styleKey,
          clazz,
          count: config.count
        });
      } catch (error) {
        console.error(`[AppPerformanceManager] Failed to resolve class ${config.className} for instance pool:`, error);
        // Skip this entry but continue with others
      }
    }

    const base: IAppPerformanceSettings & Record<string, unknown> = {
      cellPoolSettings,
      instancePoolSettings,
      animationsEnabled: settingsJSON.animationsEnabled ?? true,
      forceHDGraphics: settingsJSON.forceHDGraphics ?? false,
      aggregateViewHibernationPolicy: parseAggregateViewHibernationPolicyFromJson(
        settingsJSON.aggregateViewHibernationPolicy,
      ),
    };
    // Pass through all other settings from app.config.json (e.g. playVideoInSlideshow, animateInSlideShow)
    const jsonKeys = Object.keys(settingsJSON);
    for (let i = 0; i < jsonKeys.length; i++) {
      const k = jsonKeys[i];
      if (
        k !== 'cellPoolSettings' &&
        k !== 'instancePoolSettings' &&
        k !== 'animationsEnabled' &&
        k !== 'forceHDGraphics' &&
        k !== 'aggregateViewHibernationPolicy'
      ) {
        base[k] = (settingsJSON as unknown as JsonData)[k];
      }
    }
    return base;
  }

  /**
   * Selects the active performance settings based on device quality.
   */
  private selectActiveSettings(config: { low: IAppPerformanceSettings; medium: IAppPerformanceSettings; high: IAppPerformanceSettings }): IAppPerformanceSettings {
    const quality = this.getDeviceQuality();

    switch (quality) {
      case DeviceQuality.Low:
        return config.low;
      case DeviceQuality.Medium:
        return config.medium;
      case DeviceQuality.High:
      default:
        return config.high;
    }
  }

  /**
   * Gets the device quality from hosannaDevice.
   */
  private getDeviceQuality(): DeviceQuality {
    try {
      // Access deviceQuality property - it should be set after hosannaDevice.configure() is called
      const device = this.hosannaDevice;
      return device.deviceQuality; // Call method to get device quality

    } catch (error) {
      console.warn('[AppPerformanceManager] Could not determine device quality:', error);
    }

    // Default to High if unable to determine
    return DeviceQuality.High;
  }

  /**
   * Gets the device quality tier as a string for logging.
   */
  private getDeviceQualityTier(): string {
    const quality = this.getDeviceQuality();
    return quality === DeviceQuality.Low ? 'low' : quality === DeviceQuality.Medium ? 'medium' : 'high';
  }

  /**
   * Provides default performance config if none is found in app.config.json.
   * Each tier gets its own independent copy to prevent shared mutable references.
   */
  private getDefaultConfig(): IAppPerformanceConfig {
    // Helper function to create a new settings object each time
    const createDefaultSettings = (): IAppPerformanceSettings => ({
      cellPoolSettings: [],
      instancePoolSettings: [],
      animationsEnabled: true,
      forceHDGraphics: false,
      aggregateViewHibernationPolicy: AggregateViewHibernationPolicy.Never,
    });

    return {
      low: createDefaultSettings(),
      medium: createDefaultSettings(),
      high: createDefaultSettings(),
      active: createDefaultSettings()
    };
  }

  /**
   * Registers performance config and settings in AppUtils for other parts of the app to use.
   */
  private registerSettings(): void {
    if (!this.performanceConfig || !this.activeSettings) {
      return;
    }

    AppUtils.register('performanceConfig', this.performanceConfig);
    AppUtils.register('performanceSettings', this.activeSettings);
    console.info('[AppPerformanceManager] Performance settings registered in AppUtils');
  }
}
