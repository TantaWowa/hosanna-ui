// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { copyOnReadForSGField } from './sg-field-copy';
export {
  inject,
  injectBuildConfig,
  injectFlag,
  injectObservable,
  injectState,
} from '@hs-src/hosanna-bridge-core/decorators';
export type { InjectOptions } from '@hs-src/hosanna-bridge-core/decorators';

export type NodeLibraryKind = 'node' | 'taskNode';
export type NodeLibraryFieldType =
  | 'assocarray'
  | 'array'
  | 'boolean'
  | 'bool'
  | 'color'
  | 'float'
  | 'integer'
  | 'int'
  | 'node'
  | 'object'
  | 'string'
  | 'time'
  | 'uri';

export interface NodeLibraryFieldMetadata {
  name: string;
  type: NodeLibraryFieldType | string;
}

export interface NodeLibraryFunctionMetadata {
  name: string;
}

export interface NodeLibraryInjectionMetadata {
  name: string;
  source: 'top' | 'context';
}

export interface NodeLibraryMetadata {
  kind?: NodeLibraryKind;
  name?: string;
  extendsNode?: string;
  fields: NodeLibraryFieldMetadata[];
  functions: NodeLibraryFunctionMetadata[];
  injections: NodeLibraryInjectionMetadata[];
}

const NODE_LIBRARY_METADATA = Symbol.for('hosanna.nodeLibraryMetadata');

function getMetadataTarget(target: any): any {
  return typeof target === 'function' ? target : target.constructor;
}

function ensureNodeLibraryMetadata(target: any): NodeLibraryMetadata {
  const ctor = getMetadataTarget(target);
  if (!ctor[NODE_LIBRARY_METADATA]) {
    ctor[NODE_LIBRARY_METADATA] = {
      fields: [],
      functions: [],
      injections: [],
    } satisfies NodeLibraryMetadata;
  }
  return ctor[NODE_LIBRARY_METADATA];
}

/**
 * Returns metadata recorded by Hosanna Roku component-library decorators.
 */
export function getNodeLibraryMetadata(target: any): NodeLibraryMetadata | undefined {
  const metadata = getMetadataTarget(target)[NODE_LIBRARY_METADATA] as NodeLibraryMetadata | undefined;
  if (!metadata) {
    return undefined;
  }
  return {
    kind: metadata.kind,
    name: metadata.name,
    extendsNode: metadata.extendsNode,
    fields: [...metadata.fields],
    functions: [...metadata.functions],
    injections: [...metadata.injections],
  };
}

export function node(name: string, extendsNode = 'Node') {
  return function (target: any): void {
    const metadata = ensureNodeLibraryMetadata(target);
    metadata.kind = 'node';
    metadata.name = name;
    metadata.extendsNode = extendsNode;
  };
}

export function taskNode(name: string, extendsNode = 'Task') {
  return function (target: any): void {
    const metadata = ensureNodeLibraryMetadata(target);
    metadata.kind = 'taskNode';
    metadata.name = name;
    metadata.extendsNode = extendsNode;
  };
}

export function field(type: NodeLibraryFieldType | string) {
  return function (target: any, propertyKey: string): void {
    const metadata = ensureNodeLibraryMetadata(target);
    metadata.fields = metadata.fields.filter(item => item.name !== propertyKey);
    metadata.fields.push({ name: propertyKey, type });
  };
}

export function nodeFunction() {
  return function (target: any, propertyKey: string): void {
    const metadata = ensureNodeLibraryMetadata(target);
    metadata.functions = metadata.functions.filter(item => item.name !== propertyKey);
    metadata.functions.push({ name: propertyKey });
  };
}

export function sgTop(target: any, propertyKey: string): void {
  const metadata = ensureNodeLibraryMetadata(target);
  metadata.injections = metadata.injections.filter(item => item.name !== propertyKey);
  metadata.injections.push({ name: propertyKey, source: 'top' });
}

export function sgContextNode(target: any, propertyKey: string): void {
  const metadata = ensureNodeLibraryMetadata(target);
  metadata.injections = metadata.injections.filter(item => item.name !== propertyKey);
  metadata.injections.push({ name: propertyKey, source: 'context' });
}

/*******************************************************************
 * SG Fields
 *******************************************************************/

/**
 * Decorator for observable fields in a class.
 * Automatically notifies observers and triggers re-renders when the field changes.
 * @param target - The target class.
 * @param key - The property key.
 */
export function sgField(target: any, key: string) {
  const privateKey = `__sgf_${key}`;

  const getter = function () {
    // @ts-ignore - platform/config-dependent: private access
    const val = this[privateKey];
    return copyOnReadForSGField(val);
  };

  const setter = function (newVal: any) {
    // @ts-ignore - platform/config-dependent: private access
    this[privateKey] = newVal;

    // @ts-ignore - platform/config-dependent: private access
    if (this.customFields) {
      // @ts-ignore - platform/config-dependent: private access
      this.customFields[key] = newVal;
    }

    let didPrepareRender = false;
    // Mark visual work before observers run so a synchronous bounds read from
    // inside an observer can flush the newly stored value.
    // @ts-ignore - platform/config-dependent: private access
    if (typeof this.render === 'function') {
      // @ts-ignore - platform/config-dependent: protected access
      if (typeof this.prepareRenderAfterFieldChange === 'function') {
        // @ts-ignore - platform/config-dependent: protected access
        this.prepareRenderAfterFieldChange(key);
        didPrepareRender = true;
      }
    }

    // @ts-ignore - platform/config-dependent: private access
    this['nodeFieldObserverManager']?.notifyChange(key, newVal);

    // @ts-ignore - platform/config-dependent: private access
    if (this._isUpdating) {
      return;
    }

    // @ts-ignore - platform/config-dependent: private access
    if (typeof this.render === 'function' && (this.div || this.nativeView)) {
      if (!didPrepareRender) {
        // The observer may have mounted the node while handling the field.
        // @ts-ignore - platform/config-dependent: protected access
        if (typeof this.prepareRenderAfterFieldChange === 'function') {
          // @ts-ignore - platform/config-dependent: protected access
          this.prepareRenderAfterFieldChange(key);
        }
      }
      // Keep the default renderer behavior immediate while allowing a platform
      // implementation to coalesce visual work without delaying field storage
      // or observer delivery.
      // @ts-ignore - platform/config-dependent: protected access
      if (typeof this.renderAfterFieldChange === 'function') {
        // @ts-ignore - platform/config-dependent: protected access
        this.renderAfterFieldChange(key);
      } else {
        // @ts-ignore - platform/config-dependent: private access
        this.render();
      }
    }
  };

  Object.defineProperty(target, key, {
    get: getter,
    set: setter,
    enumerable: true,
    configurable: true,
  });
}

/**
 * Decorator for read-only observable fields in a class.
 * Automatically notifies observers when the field changes but does not trigger re-renders.
 * @param target - The target class.
 * @param key - The property key.
 */
export function sgFieldReadOnly(target: any, key: string) {
  const getter = function () {
    // @ts-ignore - platform/config-dependent: private access
    return this.customFields[key];
  };

  const setter = function (newVal: any) {
    // @ts-ignore - platform/config-dependent: private access
    this.customFields[key] = newVal;
    // @ts-ignore - platform/config-dependent: private access
    this['nodeFieldObserverManager']?.notifyChange(key, newVal);
  };

  Object.defineProperty(target, key, {
    get: getter,
    set: setter,
    enumerable: true,
    configurable: true,
  });
}

export function platformAppGlobal(target: any, propertyKey: string) {
  let global: ISGNNode | undefined = undefined;
  if (typeof window !== 'undefined') {
    Object.defineProperty(target, propertyKey, {
      get: () => {
        if (global === undefined) {
          global = CreateObject('roSGNode', 'Node');
        }
        return global;
      },
      set: (value) => global = value,
      configurable: true,
      enumerable: true,
    });
  }
}
