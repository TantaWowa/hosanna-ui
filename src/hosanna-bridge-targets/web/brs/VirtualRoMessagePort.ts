/* eslint-disable @typescript-eslint/no-explicit-any */
import { ISGIMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { VirtualBrsComponent } from './VirtualBrsComponent';

/**
 * Utility function to check if a given object is an instance of `VirtualRoMessagePort`.
 * @param port - The object to check.
 * @returns `true` if the object is a `VirtualRoMessagePort`, otherwise `false`.
 */
export function isWebRoMessagePort(port: any): port is VirtualRoMessagePort {
  // Check if the object has specific properties/methods that are unique to VirtualRoMessagePort
  return port && typeof port === 'object' && typeof port.pushMessage === 'function';
}

/**
 * `VirtualRoMessagePort` is a web-based implementation of the `ISGIMessagePort` interface.
 * It provides functionality for managing a message queue and simulating the behavior of a message port.
 */
export class VirtualRoMessagePort extends VirtualBrsComponent implements ISGIMessagePort {
  /**
   * Queue for storing event messages.
   */
  private messageQueue: any[];
  private head = 0;

  /**
   * Creates a new instance of `VirtualRoMessagePort`.
   */
  constructor() {
    super("roMessagePort");
    this.messageQueue = [];
  }

  /**
   * Pushes a message into the message queue.
   * @param object - The message object to push into the queue.
   */
  pushMessage(object: any) {
    this.messageQueue.push(object);
  }

  /**
   * Waits for a message with a specified timeout.
   * This method is not supported in the web target.
   * @param timeout - The timeout in milliseconds.
   * @throws Error indicating that the method is not supported.
   */
  WaitMessage(timeout: number): any {
    throw new Error("WaitMessage is not supported in the Web target");
  }

  /**
   * Retrieves and removes the first message from the message queue.
   * @returns The first message in the queue, or `null` if the queue is empty.
   */
  GetMessage(): any {
    if (this.head === this.messageQueue.length) return null;
    // A Task can receive a large burst before its first wait. Release each
    // event immediately without shifting the entire backlog on every read.
    const message = this.messageQueue[this.head];
    this.messageQueue[this.head++] = undefined;
    if (this.head === this.messageQueue.length) {
      this.messageQueue.length = 0;
      this.head = 0;
    } else if (this.head >= 1024 && this.head * 2 >= this.messageQueue.length) {
      this.messageQueue = this.messageQueue.slice(this.head);
      this.head = 0;
    }
    return message;
  }

  /**
   * Retrieves the first message from the message queue without removing it.
   * @returns The first message in the queue, or `null` if the queue is empty.
   */
  PeekMessage(): any {
    return this.head < this.messageQueue.length ? this.messageQueue[this.head] : null;
  }
}