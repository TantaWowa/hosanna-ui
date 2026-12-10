import { ISGROChannelStoreEvent } from '@hs-src/hosanna-bridge-core/brs-api';

/**
 * Represents a WebRoChannelStoreEvent which implements the ISGROChannelStoreEvent interface.
 * This class is used to handle events related to the WebRoChannelStore.
 */
export class WebRoChannelStoreEvent<T> implements ISGROChannelStoreEvent<T> {
  /**
   * The unique identifier for the event.
   */
  private id: number;

  /**
   * The response data associated with the event.
   */
  private response?: T;

  /**
   * Constructs a new instance of the WebRoChannelStoreEvent class.
   *
   * @param id - The unique identifier for the event.
   * @param response - The response data associated with the event.
   */
  constructor(
    id: number,
    response?: T,
    private readonly status = response === undefined ? -4 : 1,
    private readonly statusMessage = response === undefined ? 'Empty List' : 'Items Received',
  ) {
    this.id = id;
    this.response = response;
  }

  /**
   * Gets the response data associated with the event.
   *
   * @returns The response data if available, otherwise undefined.
   */
  getResponse(): T {
    return this.response as T;
  }

  /**
   * Gets the unique identifier for the event.
   *
   * @returns The unique identifier for the event.
   */
  getSourceIdentity(): number {
    return this.id;
  }

  /**
   * Gets the status of the event.
   *
   * @returns The status of the event. (Mocked status: -4)
   */
  getStatus(): number {
    return this.status;
  }

  /**
   * Gets the status message of the event.
   *
   * @returns The status message of the event. "Empty List" if the response is undefined, otherwise "Items Received".
   */
  getStatusMessage(): string {
    return this.statusMessage;
  }

  /**
   * Determines if the request has failed.
   *
   * @returns True if the request has failed, otherwise false.
   */
  isRequestFailed(): boolean {
    return this.status < 0;
  }

  /**
   * Determines if the request was interrupted.
   *
   * @returns False as the status is mocked.
   */
  isRequestInterrupted(): boolean {
    return false;
  }

  /**
   * Determines if the request has succeeded.
   *
   * @returns True if the request has succeeded, otherwise false.
   */
  isRequestSucceeded(): boolean {
    return this.status >= 0;
  }
}
