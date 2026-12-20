import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { recycleOwnedClosure } from '@hs-src/hosanna-bridge-core/closure-pool';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Boolean payload. Roku Instant Resume is independent of screen visibility. */
export const HOSANNA_ROKU_SUSPENSION_CHANGED = 'HosannaRokuSuspensionChanged';

/**
 * Interface representing a notification with a name and associated data.
 */
export interface INotification<T = undefined> {
  /** The name of the notification. */
  name: string;
  /** The data payload associated with the notification. */
  data: T;
}

/**
 * Type definition for a notification handler callback.
 */
export type onNotification<T = undefined> = (notification: INotification<T>) => void;

/**
 * Property key for the bound handler stored on the notification client instance.
 * One per notification name: `__handler` + notificationName (Roku-safe: no WeakMap).
 */
function boundHandlerPropertyKey(notificationName: string): string {
  return `__handler${notificationName}`;
}

function getBoundHandlerOnTarget(target: INotificationClient, notificationName: string): onNotification<any> | undefined {
  const key = boundHandlerPropertyKey(notificationName);
  return (target as INotificationClient & Record<string, unknown>)[key] as onNotification<any> | undefined;
}

function setBoundHandlerOnTarget(
  target: INotificationClient,
  notificationName: string,
  bound: onNotification<any> | undefined
): void {
  const key = boundHandlerPropertyKey(notificationName);
  const t = target as INotificationClient & Record<string, unknown>;
  if (bound === undefined) {
    delete t[key];
  } else {
    t[key] = bound;
  }
}

/**
 * Decorator for registering a method as a notification handler for a specific notification name.
 * @param notificationName - The name of the notification to handle.
 * @returns A method decorator.
 */
export function onNotification(notificationName: string) {
  return function (target: any, propertyKey: string, descriptor: PropertyDescriptor) {
    // Check the number of arguments of the decorated function
    if (descriptor.value.length !== 1) {
      throw new Error(
        `@onNotification('${notificationName}') can only be applied to methods with exactly one argument. ` +
        `Method '${propertyKey}' has ${descriptor.value.length}.`
      );
    }
    if (!target.notificationHandlers) {
      target.notificationHandlers = [];
    }
    const handlers = target.notificationHandlers as { name: string; handler: onNotification<any> }[];
    if (handlers.some(h => h.name === notificationName)) {
      throw new Error(
        `@onNotification('${notificationName}') is duplicate: only one handler per notification name per class ` +
        `(class ${target.constructor?.name ?? 'unknown'}).`
      );
    }
    handlers.push({ name: notificationName, handler: descriptor.value });
  };
}

/**
 * Interface for a client that can handle notifications.
 * `toggleNotificationSubscription` may set `__handler${notificationName}` on the instance for the bound callback.
 */
export interface INotificationClient {
  /** Array of notification handler registrations. */
  notificationHandlers?: { name: string; handler: onNotification<any> }[];
}

/**
 * Interface for a notification center that manages dispatching and subscription of notifications.
 */
export interface INotificationCenter {
  /**
   * Dispatches a notification to all subscribed handlers.
   * @param notification - The notification to dispatch.
   */
  dispatch(notification: INotification<any>): void;
  /**
   * Subscribes a handler to a specific notification name.
   * @param name - The notification name.
   * @param handler - The handler to invoke when the notification is dispatched.
   */
  subscribe(name: string, handler: onNotification<any>): IIdentifiable;
  /**
   * Unsubscribes a handler from a specific notification name.
   * @param name - The notification name.
   * @param handler - The handler to remove.
   */
  unsubscribe(name: string, handler: onNotification<any> | IIdentifiable): void;
}

/**
 * Class representing a notification that can be dispatched.
 * @template T - The type of the notification data.
 */
export class HsNotification<T = undefined> implements INotification<T> {
  /** The name of the notification. */
  name: string;
  /** The data payload associated with the notification. */
  data: T;

  /**
   * Constructs a new HsNotification.
   * @param name - The name of the notification.
   * @param data - The data payload for the notification.
   */
  constructor(name: string, data?: T) {
    this.name = name;
    this.data = data!;
  }

  /**
   * Dispatches this notification using the global notification center.
   */
  dispatch() {
    const notificationCenter = AppUtils.resolve<INotificationCenter>('notificationCenter');
    notificationCenter.dispatch(this);
  }
}

/**
 * Toggles subscription to notifications for a given client.
 * Subscribes or unsubscribes all registered notification handlers based on the 'active' flag.
 * Stores bound handlers on `target` as `__handler${notificationName}` so subscribe/unsubscribe use the same reference (no WeakMap; Roku-compatible).
 * If a bound handler already exists for a notification name when subscribing, it is unsubscribed first.
 * @param target - The notification client.
 * @param active - If true, subscribes handlers; if false, unsubscribes them.
 */
export function toggleNotificationSubscription(target: INotificationClient, active: boolean) {
  if (!target.notificationHandlers) {
    return;
  }

  const notificationCenter = AppUtils.resolve<INotificationCenter>('notificationCenter');

  for (const { name, handler } of target.notificationHandlers) {
    if (active) {
      const existing = getBoundHandlerOnTarget(target, name);
      if (existing) {
        notificationCenter.unsubscribe(name, existing);
        setBoundHandlerOnTarget(target, name, undefined);
        recycleOwnedClosure(existing);
      }
      const bound = handler.bind(target) as onNotification<any>;
      setBoundHandlerOnTarget(target, name, bound);
      notificationCenter.subscribe(name, bound);
    } else {
      const existing = getBoundHandlerOnTarget(target, name);
      if (existing) {
        notificationCenter.unsubscribe(name, existing);
        setBoundHandlerOnTarget(target, name, undefined);
        recycleOwnedClosure(existing);
      }
    }
  }
}
