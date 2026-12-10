// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
import { AppUtils } from './AppUtils';

interface IBuildConfigLike {
  getConfig<T = unknown>(key: string, defaultValue?: unknown): T;
}

interface IDeveloperUtilsLike {
  getFlag<T = unknown>(key: string): T;
}

export interface InjectOptions {
  eager?: boolean;
}

export function inject(serviceIdentifier?: string, options?: InjectOptions): (target: any, key: string) => void;
export function inject(options: InjectOptions): (target: any, key: string) => void;
export function inject(
  serviceIdentifierOrOptions?: string | InjectOptions,
  _options?: InjectOptions,
) {
  const serviceIdentifier = typeof serviceIdentifierOrOptions === 'string' ? serviceIdentifierOrOptions : undefined;
  return function (target: any, key: string): void {
    const resolvedIdentifier = serviceIdentifier ?? key;
    const cacheKey = `__hs_injected_${key}`;

    delete target[key];
    // hs:disable-next-line HS-1024, HS-1023
    Object.defineProperty(target, key, {
      get: function () {
        if (this[cacheKey] === undefined) {
          this[cacheKey] = AppUtils.resolve(resolvedIdentifier);
        }
        return this[cacheKey];
      },
      set: function (newValue) {
        this[cacheKey] = newValue;
      },
      enumerable: true,
      configurable: true,
    });
  };
}

export function injectObservable(serviceIdentifier?: string, fields: string[] = ['__internalState']) {
  return function (target: any, propertyKey: string): void {
    const resolvedIdentifier = serviceIdentifier ?? propertyKey;

    if (typeof (target as any).updateObservable !== 'function') {
      throw new Error(`@observableField can only be used in classes that support observable fields. Class ${(target as any).constructor.name} does not support observable fields.`);
    }

    (target as any).registerObservableField(propertyKey, fields);

    delete target[propertyKey];
    // hs:disable-next-line HS-1024, HS-1098
    Object.defineProperty(target, propertyKey, {
      get() {
        if (this.pendingState && this.pendingState[propertyKey] !== undefined) {
          return this.pendingState[propertyKey];
        } else if (this.state && this.state[propertyKey] !== undefined) {
          return this.state[propertyKey];
        } else {
          if (!this.state) {
            this.state = {};
          }
          this.state[propertyKey] = AppUtils.resolve(resolvedIdentifier);
          this.updateObservable(propertyKey, this.state[propertyKey]);
          return this.state[propertyKey];
        }
      },
      set(newVal: unknown) {
        this.setField(propertyKey, newVal);
      },
      enumerable: true,
      configurable: true,
    });
  };
}

export function injectState(serviceIdentifier?: string) {
  return function (target: any, propertyKey: string): void {
    const resolvedIdentifier = serviceIdentifier ?? propertyKey;

    if (typeof (target as any).setField !== 'function') {
      throw new Error(`@injectState can only be used in classes that support state fields. Class ${(target as any).constructor.name} does not support state fields.`);
    }

    delete target[propertyKey];
    // hs:disable-next-line HS-1024, HS-1098
    Object.defineProperty(target, propertyKey, {
      get() {
        if (this.pendingState && this.pendingState[propertyKey] !== undefined) {
          return this.pendingState[propertyKey];
        } else if (this.state && this.state[propertyKey] !== undefined) {
          return this.state[propertyKey];
        } else {
          if (!this.state) {
            this.state = {};
          }
          this.state[propertyKey] = AppUtils.resolve(resolvedIdentifier);
          return this.state[propertyKey];
        }
      },
      set(newVal: unknown) {
        this.setField(propertyKey, newVal);
      },
      enumerable: true,
      configurable: true,
    });
  };
}

export function injectBuildConfig(path: string) {
  return function (target: any, key: string): void {
    const cached = { value: undefined as any };

    delete target[key];
    // hs:disable-next-line HS-1024, HS-1023
    Object.defineProperty(target, key, {
      get: function () {
        if (!cached.value) {
          const buildConfig = AppUtils.resolve<IBuildConfigLike>('buildConfig')!;
          return buildConfig.getConfig(path);
        }
        return cached.value;
      },
      set: function (newValue) {
        cached.value = newValue;
      },
      enumerable: true,
      configurable: true,
    });
  };
}

/**
 * @deprecated Use injectBuildConfig.
 */
export function injectFlag(path: string) {
  return function (target: any, key: string): void {
    const cached = { value: undefined as any };

    delete target[key];
    // hs:disable-next-line HS-1024, HS-1023
    Object.defineProperty(target, key, {
      get: function () {
        if (!cached.value) {
          const flags = AppUtils.resolve<IDeveloperUtilsLike>('developerUtils')!;
          return flags.getFlag(path);
        }
        return cached.value;
      },
      set: function (newValue) {
        cached.value = newValue;
      },
      enumerable: true,
      configurable: true,
    });
  };
}

export function platformGlobal(target: any, propertyKey: string) {
  Object.defineProperty(target, propertyKey, {
    get: () => {
      return GetGlobalAA();
    },
    set: (value) => {
      SetGlobalAA(value);
    },
    configurable: true,
    enumerable: true,
  });
}
