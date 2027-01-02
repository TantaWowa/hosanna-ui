/* eslint-disable @typescript-eslint/no-explicit-any */
import { ISGROInputEvent } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';

/**
 * Represents a web input event for the Roku platform.
 * Extends the `WebBrsComponent` and implements the `ISGROInputEvent` interface.
 *
 * @property {number} id - A unique identifier for the input event.
 * @property {any} [response] - The response associated with the input event.
 *
 * @method IsInput - Checks if an input event was received.
 * @returns {boolean} `true` if an input event was received, otherwise `false`.
 *
 * @method GetInfo - Returns an object describing the input event.
 * @returns {Record<string, any>} An object containing details about the input event.
 */
export class WebRoInputEvent extends WebBrsComponent implements ISGROInputEvent {
  private id: number;
  private response?: any;

  constructor(response?: any) {
    super("roInputEvent");
    this.id = Math.floor(Math.random() * 100) + 1;
    this.response = response;
  }

  IsInput(): boolean {
    return this.response !== undefined;
  }

  GetInfo(): Record<string, any> {
    // Roku returns the same mutable associative array for this event.
    if (this.response !== undefined) return this.response;
    return {
      type: "",         // Placeholder for type
      id: this.id,      // Randomly generated ID
      command: "",      // Placeholder for command
      direction: "",    // Placeholder for direction
      duration: "",     // Placeholder for duration
    };
  }
}
