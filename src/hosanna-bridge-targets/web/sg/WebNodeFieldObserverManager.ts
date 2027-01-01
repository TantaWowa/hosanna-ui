/* eslint-disable @typescript-eslint/no-unsafe-function-type */
// import { inject } from '../../../lib/decorators';
import { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNNode, ISGNodeFieldObserverManager } from '../../common/sg-api';
import { isWebRoMessagePort, WebRoMessagePort } from '../brs/WebRoMessagePort';
import { WebSGNodeEvent } from './WebSGNodeEvent';

export type FieldObserver = {
  port?: WebRoMessagePort;
  infoFields?: string[];
  targetFunction?: Function;
  globalAAScope?: Record<string, unknown>;
};

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface IObservableWebSGNode extends ISGNNode {}

// Observer manager class to manage field observers for web-based SG nodes
export class WebNodeFieldObserverManager
  implements ISGNodeFieldObserverManager
{
  observers: Record<string, FieldObserver[]> = {};
  node: IObservableWebSGNode;



  constructor(node: IObservableWebSGNode) {
    this.node = node;
  }

  // Adds an observer to a specific field based on port or function name
  observeField(
    fieldName: string,
    portOrString: Function | ISGROMessagePort | string,
    infoFields?: string[]
  ): boolean {
    return this.observeFieldScoped(fieldName, portOrString, infoFields);
  }

  observeFieldScoped(
    fieldName: string,
    portOrString: Function | string | ISGROMessagePort,
    infoFields?: string[]
  ): boolean {
    let port: WebRoMessagePort | undefined;
    let targetFunction: Function | undefined;

    if (typeof portOrString === 'string') {
      throw new Error(
        'String-based observer not supported on web - use function or port'
      );
    } else if (typeof portOrString === 'function') {
      targetFunction = portOrString as Function;
    } else if (isWebRoMessagePort(portOrString)) {
      port = portOrString as WebRoMessagePort;
    }

    if (!this.observers[fieldName]) {
      this.observers[fieldName] = [];
    }

    this.observers[fieldName].push({
      port,
      infoFields,
      targetFunction,
      globalAAScope: GetGlobalAA(),
    });
    return true;
  }

  observeFieldScopedEx(fieldName: string, port: ISGROMessagePort, infoFields?: string[]): boolean {
    if (!isWebRoMessagePort(port)) return false;
    return this.observeFieldScoped(fieldName, port, infoFields);
  }

  // Internal node bindings can detach their own callback without removing
  // script observers on the same field.
  unobserveField(fieldName: string, targetFunction?: Function): boolean {
    if (!this.observers[fieldName]) return false;
    if (targetFunction) {
      const previous = this.observers[fieldName];
      const remaining = previous.filter(observer => observer.targetFunction !== targetFunction);
      if (remaining.length === previous.length) return false;
      if (remaining.length) {
        this.observers[fieldName] = remaining;
        return true;
      }
    }
    delete this.observers[fieldName];
    return true;
  }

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

  // Notifies observers of a field change and invokes appropriate handlers
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  notifyChange(fieldName: string, value: any): boolean {
    if (!this.observers[fieldName]) {
      return false;
    }

    // const event = new WebSGNodeEvent(value, this.node, fieldName, this.observers[fieldName]);
    const event = new WebSGNodeEvent(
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
        const runWithGlobalAA = (globalThis as typeof globalThis & {
          hs_runWithGlobalAA?: <T>(aa: Record<string, unknown>, fn: () => T) => T;
        }).hs_runWithGlobalAA;
        if (observer.globalAAScope && runWithGlobalAA) {
          runWithGlobalAA(observer.globalAAScope, () => observer.targetFunction!(event));
        } else {
          observer.targetFunction(event);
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
