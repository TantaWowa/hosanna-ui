// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * These are decorators for web version of the sdk
 */

/**
 * Type definition for a metadata function used to define metadata on classes or properties.
 * @param key - The metadata key.
 * @param value - The metadata value.
 * @param target - The target object.
 * @param propertyKey - The property key (optional).
 */
type MetadataFunc = (key: any, value: any, target: object, propertyKey?: string | symbol) => void;

/**
 * Fallback no-op metadata function.
 */
let defineMetadata: MetadataFunc = () => { /* no-op fallback */ };

// If Reflect.defineMetadata exists (in web), use it
if (typeof (Reflect as any).defineMetadata === 'function') {
  defineMetadata = (Reflect as any).defineMetadata;
}

export {
  field,
  getNodeLibraryMetadata,
  node,
  nodeFunction,
  sgContextNode,
  sgTop,
  taskNode,
} from '../../hosanna-bridge-lib/decorators';

/**
 * Symbol used as a metadata key for observable fields.
 */
export const OBSERVABLE_METADATA_KEY = Symbol('observable');
/**
 * Symbol used as a metadata key for state fields.
 */
export const STATE_METADATA_KEY = Symbol('state');
/**
 * Symbol used to store a set of observable field names on a class constructor.
 */
const OBSERVABLE_FIELDS = Symbol('observableFields');

type ObservableFieldHost = {
  _state: Record<string, unknown>;
  notifyValueChanged(key: string, value: unknown): void;
  onlyNotifyOnChangeKeys: Record<string, boolean>;
  setField(key: string, value: unknown): void;
};

/*******************************************************************
 * STATE
 *******************************************************************/

/**
 * Indicates a class is a view, and should be registered with the view manager.
 * Aggregate views are view which contain other views, like Group, HGroup, etc.
 * @param viewName Name of the view
 * @returns
 */
export function aggregateView(viewName: string) {

  return function (target: unknown) {
    // Decorator for marking a class as an aggregate view.
  };
}

/**
 * Indicates a class is a view, and should be registered with the view manager
 * @param viewName Name of the view
 * @returns
 */
export function view(viewName: string) {

  return function (target: unknown) {
    //TODO iterate over all fields, and call setObservableField for all fields
    // Decorator for marking a class as a view.
  };
}

/**
 * Opt-in class or method decorator enabling per-instance closure slots and
 * double-buffered render-arena reuse on Roku for classes with deterministic
 * synchronous release teardown (`release()`, `onWillRelease()`, `destroy()`,
 * or `dispose()`). Inherited by subclasses. When applied to a class without
 * deterministic release teardown, the compiler emits a warning and falls back
 * to standard closure allocation.
 */
type ReusableClosureClassTarget = abstract new (...args: never[]) => unknown;

export function reuseClosures(): ClassDecorator & MethodDecorator;
export function reuseClosures<T extends ReusableClosureClassTarget>(target: T): T | void;
export function reuseClosures(
  target: object,
  propertyKey: string | symbol,
  descriptor?: PropertyDescriptor
): void;
export function reuseClosures(
  target?: object | ReusableClosureClassTarget,
  _propertyKey?: string | symbol,
  _descriptor?: PropertyDescriptor
): (ClassDecorator & MethodDecorator) | ReusableClosureClassTarget | void {
  if (target === undefined) {
    return (() => {
      // Compile-time marker handled by hosanna-transpiler on Roku.
    }) as ClassDecorator & MethodDecorator;
  }
}

/**
 * Marks a field as being view state, which means the field will cause the view to invalide, if changed
 * @param target
 * @param propertyKey
 */
export function state(target: unknown, propertyKey: string) {

  defineMetadata(STATE_METADATA_KEY, true, target as any, propertyKey);
  // Check if the target class has the necessary methods or properties

  if (typeof (target as any).setLayoutField !== 'function') {

    throw new Error(`@state can only be used in classes that support state fields. Class ${(target as any).constructor.name} does not support state fields. you need to extend BaseView`);
  }

  Object.defineProperty(target, propertyKey, {
    get() {
      //default to pending state if it's set.
      if (this.pendingState && this.pendingState[propertyKey] !== undefined) {
        return this.pendingState[propertyKey];
      } else {
        return this.state[propertyKey];
      }
    },
    set(newVal: unknown) {
      this.setField(propertyKey, newVal);
    },
    enumerable: true,
    configurable: true
  });
}

/**
 * Marks this field as being observable, and tells the system to observe the specified fields for changes, and automatically revalidate the
 * view when they change. If no fields are specified, all fields are observed.
 * @param fields - fields to be observed, if ommitted, all fields are observed
 * @returns
 */
export function observable(fields: string[] = ['__internalState']) {

  return function (target: unknown, propertyKey: string) {

    defineMetadata(OBSERVABLE_METADATA_KEY, true, target as any, propertyKey);
    // Check if the target class has the necessary methods or properties

    if (typeof (target as any).updateObservable !== 'function') {

      throw new Error(`@observableField can only be used in classes that support observable fields. Class ${(target as any).constructor.name} does not support observable fields.`);
    }

    // On an HsObservable the field observes another observable; there is no view state.
    if (typeof (target as any).notifyValueChanged === 'function') {
      // Each class gets its own map, so sibling classes cannot overwrite one another's field lists.
      if (!Object.prototype.hasOwnProperty.call(target, 'decoratedObservables')) {
        (target as any).decoratedObservables = { ...((target as any).decoratedObservables ?? {}) };
      }
      (target as any).decoratedObservables[propertyKey] = fields;
      Object.defineProperty(target, propertyKey, {
        get() {
          return this._state[propertyKey];
        },
        set(newVal: unknown) {
          this.setObservableStateField(propertyKey, newVal);
        },
        enumerable: true,
        configurable: true
      });
      return;
    }

    (target as any).registerObservableField(propertyKey, fields);

    //Does same thing as state
    Object.defineProperty(target, propertyKey, {
      get() {
        //default to pending state if it's set.
        if (this.pendingState && this.pendingState[propertyKey] !== undefined) {
          return this.pendingState[propertyKey];
        } else {
          return this.state[propertyKey];
        }
      },
      set(newVal: unknown) {
        this.setField(propertyKey, newVal);
      },
      enumerable: true,
      configurable: true
    });
  }
}


/**
 * Marks a field as being view layout state, which means the field will cause the view to invalide, if changed.
 * layout state is a special kind of state that is used to control the layout of the view, and does not always trigger re-rendering.
 * @param target
 * @param propertyKey
 */
export function layoutState(target: unknown, propertyKey: string) {

  // Check if the target class has the necessary methods or properties

  if (typeof (target as any).setLayoutField !== 'function') {

    throw new Error(`@layoutState can only be used in classes that support state fields. Class ${(target as any).constructor.name} does not support state fields. you need to extend BaseView`);
  }

  Object.defineProperty(target, propertyKey, {
    get() {
      if (this.pendingState && this.pendingState[propertyKey] !== undefined) {
        return this.pendingState[propertyKey];
      } else {
        return this.state[propertyKey];
      }

    },
    set(newVal: unknown) {
      this.setLayoutField(propertyKey, newVal);
    },
    enumerable: true,
    configurable: true
  });
}

/**
 * indicates that this field is an observable field, and should be observed for changes.
 * @param alwaysNotify - When true, registers the field on `HsObservable.onlyNotifyOnChangeKeys` so `setField` notifies
 * even when the new value equals the previous. Default false: duplicate values do not notify observers.
 */
export function observableField(target: unknown, key: string): void;
export function observableField(alwaysNotify?: boolean): (target: unknown, key: string) => void;
export function observableField(targetOrAlwaysNotify?: unknown, key?: string): void | ((target: unknown, key: string) => void) {
  if (key !== undefined) {
    applyObservableField(targetOrAlwaysNotify, key, false);
    return;
  }
  const alwaysNotify = targetOrAlwaysNotify === true;
  return function (target: unknown, propertyKey: string) {
    applyObservableField(target, propertyKey, alwaysNotify);
  };
}

function applyObservableField(target: unknown, key: string, alwaysNotify: boolean) {
  // Check if the target class has the necessary methods or properties

  if (typeof (target as any).notifyValueChanged !== 'function') {

    throw new Error(`@observableField can only be used in classes that support observable fields. Class ${(target as any).constructor.name} does not support observable fields. you need to extend HsObservable`);
  }

  if (!(target as any).constructor[OBSERVABLE_FIELDS]) {
    (target as any).constructor[OBSERVABLE_FIELDS] = new Set<string>();
  }
  (target as any).constructor[OBSERVABLE_FIELDS].add(key);

  // property getter
  const getter = function (this: ObservableFieldHost) {
    return this._state[key];
  };

  //generate an observer function for the field
  const observerName = `on${key.charAt(0).toUpperCase()}${key.slice(1)}Changed`;
  const observer = function (this: ObservableFieldHost, newVal: unknown) {
    this.notifyValueChanged(key, newVal);
  };

  (target as Record<string, unknown>)[observerName] = observer;

  // property setter — alwaysNotify fields populate onlyNotifyOnChangeKeys on the instance
  // via the field initializer (e.g. `@observableField(true) n = 0`), which triggers
  // this setter during construction before any other code runs.
  const setter = alwaysNotify
    ? function (this: ObservableFieldHost, newVal: unknown) {
      this.onlyNotifyOnChangeKeys[key] = true;
      this.setField(key, newVal);
    }
    : function (this: ObservableFieldHost, newVal: unknown) {
      this.setField(key, newVal);
    };

  // Create new property with getter and setter
  Object.defineProperty(target, key, {
    get: getter,
    set: setter,
    enumerable: true,
    configurable: true,
  });
}

/**
 * Assigns a unique ID to the decorated field.
 * @param target - The target object.
 * @param propertyKey - The property key to assign a unique ID to.
 */
export function instanceId(target: unknown, propertyKey: string) {
  const uniqueId = `id_${Math.random().toString(36).substr(2, 9)}`;

  Object.defineProperty(target, propertyKey, {
    get() {
      return uniqueId;
    },
    enumerable: true,
    configurable: false
  });
}

/**
 * Checks if a given property key is marked as observable on the provided object.
 * @param obj - The object to check.
 * @param key - The property key to check.
 * @returns True if the property is observable, false otherwise.
 */
export function isObservableField(obj: any, key: string): boolean {
  const ctor = obj.constructor;
  return !!ctor[OBSERVABLE_FIELDS] && ctor[OBSERVABLE_FIELDS].has(key);
}
