/* eslint-disable @typescript-eslint/no-explicit-any */
import { IAsyncEvent } from './AsyncApi';

/**
 * AsyncEventQueue manages a queue of asynchronous events for processing.
 *
 * @remarks
 * - Allows adding, retrieving, completing, and clearing async events.
 * - Once marked as completed, no new events can be added.
 */
export class AsyncEventQueue {
  /** Internal array of queued async events. */
  private events: IAsyncEvent<any>[] = [];

  /** Indicates whether the queue has been marked as completed. */
  private completed = false;

  /**
   * Adds an async event to the queue if not completed.
   * @param event The async event to add.
   */
  addEvent(event: IAsyncEvent<any>) {
    if (!this.completed) {
      this.events.push(event);
    }
  }

  /**
   * Retrieves a shallow copy of all pending events in the queue.
   * @returns An array of pending async events.
   */
  getPendingEvents() {
    return [...this.events];
  }

  /**
   * Marks the queue as completed, preventing further events from being added.
   */
  complete() {
    this.completed = true;
  }

  /**
   * Clears all events from the queue.
   */
  clear() {
    this.events = [];
  }
}