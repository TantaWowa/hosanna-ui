/* eslint-disable @typescript-eslint/no-unsafe-function-type */
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { recycleOwnedClosureIfOwned } from './closure-pool';
import { inject } from './decorators';

import { ISystemService } from './ISystemService';

/**
 * Represents a timer that executes a callback function at a specified interval.
 */
class Timer {
  /**
   * Creates a new `Timer` instance.
   * @param callback - The function to execute when the timer elapses.
   * @param interval - The interval in milliseconds.
   * @param lastExecution - The timestamp of the last execution.
   * @param repeat - Whether the timer should repeat.
   * @param id - The unique identifier for the timer.
   */

  constructor(
    public callback: Function,
    public interval: number,
    public lastExecution: number,
    public repeat: boolean,
    public id: number
  ) {
    console.info(
      `TimerService: Timer created with id: ${id} interval: ${interval} repeat: ${repeat}`
    );
  }

  /**
   * Executes the timer's callback function and updates the last execution timestamp.
   * @param now - The current timestamp.
   */
  execute(now: number) {
    console.debug('TimerService: Timer executed: ', this.id);
    this.callback();
    this.lastExecution = now;
  }

  /**
   * Determines whether the timer should execute based on the current timestamp.
   * @param now - The current timestamp.
   * @returns True if the timer should execute, false otherwise.
   */
  shouldExecute(now: number): boolean {
    // console.info(
    // `TimerService: Timer shouldExecute called, now: ${now}, lastExecution: ${this.lastExecution}, interval: ${this.interval} should execute: ${now - this.lastExecution >= this.interval} ELAPSED: ${now - this.lastExecution}`);
    return now - this.lastExecution >= this.interval;
  }
}

function normalizeTimerInterval(interval?: number): number {
  return interval === undefined || interval === null ? 0 : interval;
}

/** Installed only on a UI loop that sleeps between frames. */
export interface IFrameClock {
  start(): void;
  stop(): void;
  requestFrame(): void;
  timersChanged(): void;
}

/**
 * `TimerService` manages timers and tickable objects.
 * It provides methods for setting and clearing timers, as well as managing periodic updates.
 */
export class TimerService {
  frameClock?: IFrameClock;
  /**
   * A record of active timers, keyed by their unique identifiers.
   */
  private timers: Record<string, Timer | undefined> = {};

  /**
   * A record of registered tickable objects, keyed by their unique identifiers.
   */
  private tickables: Record<string, ITickable> = {};

  /**
   * The next available unique identifier for a timer.
   */
  private nextId: number = 0;

  private lastTickTime: number = 0;

  private tickDebugCount: number = 0;

  /**
   * Injected system service for time management.
   */
  @inject({ eager: true }) private systemService!: ISystemService;

  /**
   * Creates a new `TimerService` instance.
   */
  constructor() {
    console.info('TimerService: Created TimerService');
    this.lastTickTime = this.systemService.now();
  }

  /**
   * Sets a timer that executes a callback function after a specified interval.
   * @param callback - The function to execute.
   * @param interval - The interval in milliseconds.
   * @param repeat - Whether the timer should repeat (default: false).
   * @returns The unique identifier for the timer.
   */
  setTimer(callback: Function, interval?: number, repeat: boolean = false): number {
    // When the UI is asleep the last frame's timestamp can be minutes old.
    if (this.frameClock) this.systemService._tick(0);
    this.nextId++;
    const id = this.nextId;
    const timer = new Timer(
      callback,
      normalizeTimerInterval(interval),
      this.systemService.now(),
      repeat,
      id
    );
    this.timers[id.toString()] = timer;
    this.frameClock?.timersChanged();
    return id;
  }

  /**
   * Clears an interval timer by its unique identifier.
   * @param timerId - The unique identifier of the timer to clear.
   */
  clearInterval(timerId: number) {
    console.info('TimerService: Interval cleared', timerId);
    const key = timerId.toString();
    const timer = this.timers[key];
    delete this.timers[key];
    this.frameClock?.timersChanged();
    if (timer && !timer.repeat) {
      recycleOwnedClosureIfOwned(timer.callback);
    }
  }

  /**
   * Clears a timeout timer by its unique identifier.
   * @param timerId - The unique identifier of the timer to clear.
   */
  clearTimeout(timerId: number) {
    console.info('TimerService: Timer cleared', timerId);
    const key = timerId.toString();
    const timer = this.timers[key];
    delete this.timers[key];
    this.frameClock?.timersChanged();
    if (timer && !timer.repeat) {
      recycleOwnedClosureIfOwned(timer.callback);
    }
  }

  /**
   * Sets a one-time timer that executes a callback function after a specified timeout.
   * @param callback - The function to execute.
   * @param timeout - The timeout in milliseconds.
   * @returns The unique identifier for the timer.
   */
  setTimeout(callback: Function, timeout?: number): number {
    return this.setTimer(callback, timeout, false);
  }

  /**
   * Sets a repeating timer that executes a callback function at a specified interval.
   * @param callback - The function to execute.
   * @param delay - The interval in milliseconds.
   * @returns The unique identifier for the timer.
   */
  setInterval(callback: Function, delay?: number): number {
    return this.setTimer(callback, delay, true);
  }

  /**
   * Clears all active timers.
   */
  clearTimers() {
    for (const id in this.timers) {
      const timer = this.timers[id];
      if (timer && !timer.repeat) {
        recycleOwnedClosureIfOwned(timer.callback);
      }
    }
    this.timers = {};
    this.frameClock?.timersChanged();
  }

  /**
   * Registers a tickable object for periodic updates.
   * @param tickable - The tickable object to register.
   */
  registerTickable(tickable: ITickable, id?: string) {
    if (!tickable) {
      throw new Error('Tickable object must be provided');
    }
    if (id) {
      this.tickables[id] = tickable;
      console.info('TimerService: registered tickable', id, 'count', this.countTickables());
    } else {
      if (!tickable.id) {
        throw new Error('Tickable object must have an id');
      }
      this.tickables[tickable.id] = tickable;
      console.info('TimerService: registered tickable', tickable.id, 'count', this.countTickables());
    }
    this.frameClock?.requestFrame();
  }

  /**
   * Unregisters a tickable object.
   * @param tickable - The tickable object to unregister.
   */
  unregisterTickable(tickable: ITickable, id?: string) {
    if (!id && !tickable.id) {
      throw new Error('No id provided and tickable object does not have an id');
    }
    const key = id ? id : tickable.id;
    // Tickables are keyed by id, so a re-created view with the same id (e.g. a re-rendered
    // CollectionView) re-registers under the key its stale predecessor still holds. A deferred
    // unmount/cleanup of that predecessor must not delete the live instance's registration —
    // otherwise its animations never tick again (stuck CollectionView eating every key).
    const registered = this.tickables[key];
    if (registered != null && registered._hid != null && tickable._hid != null && registered._hid !== tickable._hid) {
      console.info('TimerService: skipped unregister of', key, '- a different instance is registered');
      return;
    }
    delete this.tickables[key];
    this.frameClock?.timersChanged();
    console.info('TimerService: unregistered tickable', key, 'count', this.countTickables());
  }

  /**
   * Clears all registered tickable objects.
   */
  clearTickables() {
    this.tickables = {};
    this.frameClock?.timersChanged();
  }

  /** Zero for animation, milliseconds to the next deadline, or -1 for no work. */
  nextFrameDelay(): number {
    for (const id in this.tickables) {
      const item = this.tickables[id];
      if (!item.ticksOnDemand) return 0;
    }
    // Cancellation can arrive between frames. Keep the remaining deadline
    // relative to real time rather than the previous render.
    this.systemService._tick(0);
    const now = this.systemService.now();
    let delay = -1;
    for (const id in this.timers) {
      const timer = this.timers[id];
      if (timer) {
        const remaining = Math.max(0, timer.lastExecution + timer.interval - now);
        if (delay < 0 || remaining < delay) delay = remaining;
      }
    }
    return delay;
  }

  /**
   * Handles periodic updates for timers and tickable objects.
   * @param delta - The time delta in milliseconds since the last update.
   */
  _tick(delta: number) {
    const now = this.systemService.now();

    delta = now - this.lastTickTime;
    if (this.tickDebugCount < 12 && this.countTickables() > 0) {
      console.info('TimerService: Tick called, delta:', delta, 'tickables:', this.countTickables());
      this.tickDebugCount++;
    }

    this.lastTickTime = now;
    const timersToDelete: Timer[] = [];

    // Execute timers
    for (const id in this.timers) {
      const timer = this.timers[id];
      if (timer === undefined) {
        // By-design BRS semantic difference: for..in lowers to `for each id in
        // hs_object_keys(m.timers)`, a key snapshot — entries deleted mid-iteration
        // still appear and resolve to undefined, so this guard is permanent.
        continue;
      }
      if (timer.shouldExecute(now)) {
        timer.execute(now);
        if (!timer.repeat) {
          timersToDelete.push(timer);
        }
      }
    }

    // Clean up non-repeating timers
    for (const timer of timersToDelete) {
      this.clearInterval(timer.id);
    }

    // Execute all registered tickables
    for (const id in this.tickables) {
      this.tickables[id]._tick(delta);
    }
  }

  private countTickables(): number {
    let count = 0;
    for (const id in this.tickables) {
      if (this.tickables[id]) {
        count++;
      }
    }
    return count;
  }
}

/**
 * Interface representing an object that requires periodic updates.
 */
export interface ITickable extends IIdentifiable {
  /** Passive registrations explicitly request their next frame while busy. */
  readonly ticksOnDemand?: boolean;
  /**
   * Handles periodic updates.
   * @param delta - The time delta in milliseconds since the last update.
   */
  _tick(delta: number): void;
}
