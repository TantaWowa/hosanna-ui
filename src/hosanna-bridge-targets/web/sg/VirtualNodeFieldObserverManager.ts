/* eslint-disable @typescript-eslint/no-unsafe-function-type */
// import { inject } from '../../../lib/decorators';
import { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNNode, ISGNodeFieldObserverManager } from '../../common/sg-api';
import { isWebRoMessagePort, VirtualRoMessagePort } from '../brs/VirtualRoMessagePort';
import { VirtualSGNodeEvent } from './VirtualSGNodeEvent';

export type FieldObserver = {
  /**
   * The message port associated with the observer.
   */
  port?: VirtualRoMessagePort;

  /**
   * The fields to observe for additional information.
   */
  infoFields?: string[];

  /**
   * The target function to invoke when the field changes.
   */
  targetFunction?: Function;

  /** The foreground or Task GlobalAA that owns this registration. */
  globalAAScope?: Record<string, unknown>;
};

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface IObservableWebSGNode extends ISGNNode { }

/**
 * `VirtualNodeFieldObserverManager` is a class responsible for managing field observers
 * for virtual SG nodes. It allows adding, removing, and notifying observers of field changes.
 */
export class VirtualNodeFieldObserverManager
  implements ISGNodeFieldObserverManager {
  /**
   * A record of observers, keyed by field names.
   */
  observers: Record<string, FieldObserver[]> = {};

  /**
   * The node associated with this observer manager.
   */
  node: IObservableWebSGNode;

  /**
   * Creates a new instance of `VirtualNodeFieldObserverManager`.
   * @param node - The SG node to associate with this observer manager.
   */
  constructor(node: IObservableWebSGNode) {
    this.node = node;
  }

  /**
   * Adds an observer to a specific field based on a port or function.
   * @param fieldName - The name of the field to observe.
   * @param portOrString - The message port or function to associate with the observer.
   * @param infoFields - Optional fields to observe for additional information.
   * @returns `true` if the observer was added successfully, otherwise `false`.
   */
  observeField(
    fieldName: string,
    portOrString: Function | ISGROMessagePort | string,
    infoFields?: string[]
  ): boolean {
    return this.observeFieldScoped(fieldName, portOrString, infoFields);
  }

  /**
   * Adds an observer to a specific field with scoped handling for ports or functions.
   * @param fieldName - The name of the field to observe.
   * @param portOrString - The message port, function, or string to associate with the observer.
   * @param infoFields - Optional fields to observe for additional information.
   * @returns `true` if the observer was added successfully, otherwise `false`.
   */
  observeFieldScoped(
    fieldName: string,
    portOrString: Function | string | ISGROMessagePort,
    infoFields?: string[]
  ): boolean {
    let port: VirtualRoMessagePort | undefined;
    let targetFunction: Function | undefined;

    if (typeof portOrString === 'string') {
      throw new Error(
        'String-based observer not supported on web - use function or port'
      );
    } else if (typeof portOrString === 'function') {
      targetFunction = portOrString as Function;
    } else if (isWebRoMessagePort(portOrString)) {
      port = portOrString as VirtualRoMessagePort;
    }

    if (!this.observers[fieldName]) {
      this.observers[fieldName] = [];
    }

    this.observers[fieldName].push({ port, infoFields, targetFunction, globalAAScope: GetGlobalAA() });
    return true;
  }

  observeFieldScopedEx(fieldName: string, port: ISGROMessagePort, infoFields?: string[]): boolean {
    if (!isWebRoMessagePort(port)) return false;
    return this.observeFieldScoped(fieldName, port, infoFields);
  }

  /**
   * Removes all observers for a specific field.
   * @param fieldName - The name of the field to unobserve.
   * @returns `true` if the observers were removed successfully, otherwise `false`.
   */
  unobserveField(fieldName: string): boolean {
    if (!this.observers[fieldName]) return false;
    delete this.observers[fieldName];
    return true;
  }

  /**
   * Removes only observers registered in the current GlobalAA.
   * @param fieldName - The name of the field to unobserve.
   * @returns `true` if the observers were removed successfully, otherwise `false`.
   */
  unobserveFieldScoped(fieldName: string): boolean {
    if (!this.observers[fieldName]) {
      return false;
    }
    const scope = GetGlobalAA();
    const previous = this.observers[fieldName];
    const remaining = previous.filter(observer => observer.globalAAScope !== scope);
    if (remaining.length === 0) delete this.observers[fieldName];
    else this.observers[fieldName] = remaining;
    return remaining.length !== previous.length;
  }

  /**
   * Notifies observers of a field change and invokes appropriate handlers.
   * @param fieldName - The name of the field that changed.
   * @param value - The new value of the field.
   * @returns `true` if the observers were notified successfully, otherwise `false`.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  notifyChange(fieldName: string, value: any): boolean {
    if (!this.observers[fieldName]) {
      return false;
    }

    const event = new VirtualSGNodeEvent(
      value,
      fieldName,
      this.node,
      this.node.id,
      this.observers[fieldName]
    );
    for (const observer of this.observers[fieldName]) {
      if (observer.port) {
        observer.port.pushMessage(event);
      } else if (observer.targetFunction) {
        const scope = observer.globalAAScope;
        const previousScope = GetGlobalAA();
        const runWithGlobalAA = (globalThis as typeof globalThis & {
          hs_runWithGlobalAA?: <T>(aa: Record<string, unknown>, fn: () => T) => T;
        }).hs_runWithGlobalAA;
        if (!scope || scope === previousScope) {
          observer.targetFunction(event);
        } else if (runWithGlobalAA) {
          runWithGlobalAA(scope, () => observer.targetFunction!(event));
        } else {
          SetGlobalAA(scope);
          try {
            observer.targetFunction(event);
          } finally {
            SetGlobalAA(previousScope);
          }
        }
      } else {
        console.error(
          `Observer function ${observer.targetFunction} not found in scope`
        );
      }
    }
    return true;
  }
}
