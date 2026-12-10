/* eslint-disable @typescript-eslint/no-explicit-any */
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { onNotification, INotification, INotificationCenter } from './notification-api';

/**
 * NotificationCenter manages the subscription and dispatching of notifications to registered handlers.
 * Implements the INotificationCenter interface.
 */
export class NotificationCenter implements INotificationCenter {
  /**
   * Map of notification names to arrays of handler functions.
   */
  private handlers: { [key: string]: onNotification<any>[] } = {};

  /**
   * Constructs a new NotificationCenter instance.
   */
  constructor() {
    console.info('Created NotificationCenter');
  }

  /**
   * Dispatches a notification to all subscribed handlers for the notification's name.
   * @param notification - The notification to dispatch.
   */
  dispatch(notification: INotification<any>): void {
    const handlers = this.handlers[notification.name];
    console.info(`Dispatching notification: ${notification.name}  ${handlers ? handlers.length : 0} handlers`);
    if (handlers) {
      for (const handler of handlers) {
        const currentHandlers = this.handlers[notification.name];
        if (!currentHandlers || currentHandlers.indexOf(handler) === -1) {
          continue;
        }
        console.info(`Invoking handler for notification: ${notification.name}`);

        handler(notification);
      }
    }
  }

  /**
   * Subscribes a handler to a specific notification name.
   * @param name - The notification name to subscribe to.
   * @param handler - The handler function to invoke when the notification is dispatched.
   */
  subscribe(name: string, handler: onNotification<any>): IIdentifiable {
    if (!this.handlers[name]) {
      this.handlers[name] = [];
    }
    this.handlers[name].push(handler);
    return handler as unknown as IIdentifiable; // Cast to IIdentifiable for compatibility
  }

  /**
   * Unsubscribes a handler from a specific notification name.
   * @param name - The notification name to unsubscribe from.
   * @param handler - The handler function to remove.
   */
  unsubscribe(name: string, handler: onNotification<any> | IIdentifiable): void {
    const handlers = this.handlers[name];
    if (!handler) {
      console.warn(`No handler provided to unsubscribe from notification: ${name}`);
      return;
    }
    if (handlers) {
      // hs:disable-next-line HS-1054
      this.handlers[name] = handlers.filter(h => h as unknown as IIdentifiable !== handler as unknown as IIdentifiable);
      if (this.handlers[name].length === 0) {
        delete this.handlers[name];
      }
    }
  }
}
