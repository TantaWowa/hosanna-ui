// hs:exclude-from-platform roku

import { ITickable } from './TimerService';

/**
 * Interface representing a system service that provides utility methods for time management
 * and periodic updates.
 */
export interface ISystemService extends ITickable {
  /**
   * Retrieves the current timestamp in milliseconds.
   * @returns The current timestamp as a number.
   */
  now(): number;

  /**
   * Handles periodic updates for the system service.
   * This method is called with the time delta since the last update.
   *
   * @param delta - The time delta in milliseconds since the last update.
   */
  _tick(delta: number): void;
}
