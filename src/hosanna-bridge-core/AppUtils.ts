import { AsyncCommand } from './AsyncApi';
import { type ISystemMessageManager, SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
import type { IoCGlobals } from './IocContainer';
import { TimerService } from './TimerService';
import { PlatformType } from './api';
import { platformGlobal } from './decorators';

/* eslint-disable @typescript-eslint/no-explicit-any */

interface CoreAppTypes {
  rootView: object;
  origin: object;
  audioGuideItem: { text: string; priority?: number; flushPrevious?: boolean };
}

export interface AppUtilsTypes extends CoreAppTypes {
  instancePool: {
    get(key: string, command: typeof AsyncCommand): AsyncCommand;
  };
  textToSpeechManager: {
    sayAudioItem(item: AppUtilsTypes['audioGuideItem']): void;
  };
}

interface ICoreBuildConfig {
  getConfig<T = unknown>(key: string, defaultValue?: unknown): T;
}

interface ICoreDeveloperUtils {
  getFlag<T = unknown>(key: string): T;
}

/**
 * `AppUtils` is a utility class that provides helper methods for platform detection,
 * dependency resolution, timer management, and accessing application-level services.
 */
export class AppUtils {

  /**
   * Singleton instance of `AppUtils`.
   */
  private static _instance: AppUtils | undefined;
  static get instance(): AppUtils {
    if (AppUtils._instance === undefined) {
      AppUtils._instance = new AppUtils();
    }
    return AppUtils._instance;
  }

  static set instance(instance: AppUtils) {
    AppUtils._instance = instance;
  }

  /**
   * Global platform-specific object, decorated with `@platformGlobal`.
   */
  @platformGlobal
  private __hs_global!: IoCGlobals;

  /**
   * Detects the current running platform.
   * @returns {PlatformType} The type of the platform.
   */
  static getPlatform(): PlatformType {
    hs_native_roku('return "roku"');
    try {
      const platformStr = GetPlatform();
      if (platformStr === 'Roku') {
        return PlatformType.Roku;
      }
    } catch {
      // Web defaults to PlatformType.Web if its Roku-compatible global bootstrap has not run yet.
    }
    return PlatformType.Web;
  }

  /**
   * Resolves a dependency from the global container or IoC container.
   * Throws an error if the dependency is required but not found.
   * @param key - The key of the dependency to resolve.
   * @param isRequired - Whether the dependency is required (default: true).
   * @returns The resolved dependency instance.
   * @throws Error if the dependency is required but not found.
   */
  static resolve<T>(key: string, isRequired: boolean = true): T {
    // Ensure __hs_global is initialized
    if (!AppUtils.instance.__hs_global) {
      throw new Error(`[AppUtils.resolve] __hs_global is undefined. This usually means GetGlobalAA() hasn't been called yet or the platformGlobal decorator failed to initialize.`);
    }

    // Ensure __hs_container exists
    if (!AppUtils.instance.__hs_global.__hs_container) {
      throw new Error(`[AppUtils.resolve] __hs_container is undefined. IoC container may not have been initialized yet. Attempted to resolve: ${key}`);
    }

    const instance = AppUtils.instance.__hs_global.__hs_container[key] as T;
    if (isRequired && !instance) {
      // Try getting it from lazy IoC
      const ioc = AppUtils.instance.__hs_global.__hs_ioc;
      if (ioc) {
        try {
          const instance = ioc.resolve<T>(key);
          if (instance) {
            return instance;
          }
        } catch (iocError: unknown) {
          const message = iocError && (typeof iocError === 'object' || typeof iocError === 'function') && 'message' in iocError
            ? iocError.message
            : undefined;
          // Log IoC resolution error but continue to throw the main error
          console.error(`[AppUtils.resolve] IoC.resolve(${key}) failed:`, message || String(iocError));
        }
      }
      throw new Error(`Service ${key} not found in the container.
        Are you relying on a cyclic dependency - Cyclic dependencies are supported?
        Did you forget to register it?
        Is this dependency registered later in your Initializer (see your AppInitializer.ts files)?
        In this version of hosanna-ui, @inject is performed at class constructor time, so the order of registration is important.
        `);
    }
    return instance;
  }

  /**
   * Resolves an optional dependency without logging or throwing when the
   * platform intentionally does not register that extension seam.
   */
  static resolveOptional<T>(key: string): T | undefined {
    const platformGlobal = AppUtils.instance.__hs_global;
    if (!platformGlobal?.__hs_container) return undefined;

    const instance = platformGlobal.__hs_container[key] as T | undefined;
    if (instance) return instance;

    const ioc = platformGlobal.__hs_ioc;
    return typeof ioc?.resolveOptional === 'function'
      ? ioc.resolveOptional<T>(key)
      : undefined;
  }

  /**
   * Registers a service in the global container.
   * @param key - The key to associate with the service.
   * @param service - The service instance to register.
   */
  static register(key: string, service: any) {
    // Ensure __hs_global is initialized
    if (!AppUtils.instance.__hs_global) {
      throw new Error(`[AppUtils.register] __hs_global is undefined. This usually means GetGlobalAA() hasn't been called yet or the platformGlobal decorator failed to initialize.`);
    }

    // Ensure __hs_container exists
    if (!AppUtils.instance.__hs_global.__hs_container) {
      throw new Error(`[AppUtils.register] __hs_container is undefined. IoC container may not have been initialized yet. Attempted to register: ${key}`);
    }

    AppUtils.instance.__hs_global.__hs_container[key] = service;
  }

  /**
   * Retrieves the `TimerService` instance from the global container.
   * @returns The `TimerService` instance.
   */
  static getTimerService(): TimerService {
    return AppUtils.resolve<TimerService>('timerService');
  }

  /**
   * Sets a timer with the specified callback, interval, and repeat flag.
   * @param callback - The function to execute when the timer elapses.
   * @param interval - The interval in milliseconds.
   * @param repeat - Whether the timer should repeat (default: false).
   * @returns The timer ID.
   */
  static setTimer(
    // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
    callback: Function,
    interval: number,
    repeat: boolean = false
  ): number {
    return AppUtils.getTimerService().setTimer(callback, interval, repeat);
  }

  /**
   * Clears a timer with the specified timer ID.
   * @param timerId - The ID of the timer to clear.
   */
  static clearInterval(timerId: number) {
    return AppUtils.getTimerService().clearInterval(timerId);
  }

  /**
   * @deprecated Retained for backwards compatibility. New framework code should
   * use HosannaAppUtils for UI-dependent helpers.
   */
  static getAsyncCommand() {
    return AppUtils.resolve<AppUtilsTypes['instancePool']>('instancePool').get(
      'asyncCommand',
      AsyncCommand
    );
  }

  /**
   * @deprecated Retained for backwards compatibility. New framework code should
   * use HosannaAppUtils for UI-dependent helpers.
   */
  static getApp(): AppUtilsTypes['rootView'] {
    return AppUtils.resolve<AppUtilsTypes['rootView']>('rootView');
  }

  /** @deprecated Use HosannaAppUtils.sayAudioGuideItem. */
  static sayAudioGuideItem(item: AppUtilsTypes['audioGuideItem'] | undefined): void {
    if (item) {
      const tts = AppUtils.resolve<AppUtilsTypes['textToSpeechManager']>('textToSpeechManager');
      tts.sayAudioItem(item);
    }
  }

  /** @deprecated Use HosannaAppUtils.sayText. */
  static sayText(
    text: string,
    priority?: number,
    _origin?: AppUtilsTypes['origin'],
    flushPrevious?: boolean
  ): void {
    if (priority === undefined) priority = 10;
    if (flushPrevious === undefined) flushPrevious = false;
    const tts = AppUtils.resolve<AppUtilsTypes['textToSpeechManager']>('textToSpeechManager');
    tts.sayAudioItem({
      text,
      priority,
      flushPrevious,
    });
  }

  /** @deprecated Use HosannaAppUtils.sendSystemMessage. */
  static sendSystemMessage(level: SystemMessageLevel, text: string): void {
    const systemMessageManager = AppUtils.resolve<ISystemMessageManager>('systemMessageManager');
    systemMessageManager.addMessage(level, text);
  }

  static getBuildConfig<T>(key: string, defaultValue?: unknown): T {
    return this.resolve<ICoreBuildConfig>('buildConfig').getConfig<T>(key, defaultValue);
  }

  /**
   * @deprecated Use getBuildConfig.
   */
  static getDebugFlag<T>(key: string): T {
    return this.resolve<ICoreDeveloperUtils>('developerUtils').getFlag<T>(key);
  }

}
