export type HosannaMemoryPressureLevel = 'normal' | 'low' | 'critical' | 'unknown';

export type HosannaMemoryPressureSource =
  | 'roku-app-memory'
  | 'roku-general-memory'
  | 'web-emulator'
  | 'unknown';

export type HosannaMemoryPressureScope = 'application' | 'system';

/** Canonical memory-pressure report accepted by the shared manager. */
export interface HosannaMemoryPressureReport {
  level: HosannaMemoryPressureLevel;
  source: HosannaMemoryPressureSource;
  scope: HosannaMemoryPressureScope;
  usagePercent?: number;
  nativeLevel?: string | number;
  simulated?: boolean;
}

/** A report delivered to listeners. `revision` increases for every report, including repeats. */
export interface HosannaMemoryPressureEvent extends HosannaMemoryPressureReport {
  revision: number;
  simulated: boolean;
}

export type HosannaMemoryPressureListener = (event: HosannaMemoryPressureEvent) => void;

export interface IHosannaMemoryPressureManager {
  revision: number;
  currentLevel: HosannaMemoryPressureLevel;
  lastEvent?: HosannaMemoryPressureEvent;
  addListener(listener: HosannaMemoryPressureListener): void;
  removeListener(listener: HosannaMemoryPressureListener): void;
  setCurrentLevel(level: HosannaMemoryPressureLevel): void;
  report(report: HosannaMemoryPressureReport): HosannaMemoryPressureEvent;
}

/**
 * Process/task-local memory-pressure state and repeatable callback surface.
 *
 * Memory pressure is an event, not only a state transition. A platform may send
 * the same level more than once to ask clients to release more memory, so this
 * manager deliberately does not deduplicate reports.
 */
export class HosannaMemoryPressureManager implements IHosannaMemoryPressureManager {
  revision = 0;
  currentLevel: HosannaMemoryPressureLevel = 'normal';
  lastEvent?: HosannaMemoryPressureEvent;

  private listeners: HosannaMemoryPressureListener[] = [];

  addListener(listener: HosannaMemoryPressureListener): void {
    this.listeners.push(listener);
  }

  removeListener(listener: HosannaMemoryPressureListener): void {
    // hs:disable-next-line HS-1054
    this.listeners = this.listeners.filter(candidate => candidate !== listener);
  }

  /** Synchronizes a getter state without fabricating a pressure callback. */
  setCurrentLevel(level: HosannaMemoryPressureLevel): void {
    this.currentLevel = level;
  }

  report(report: HosannaMemoryPressureReport): HosannaMemoryPressureEvent {
    this.revision += 1;
    this.currentLevel = report.level;
    const event: HosannaMemoryPressureEvent = {
      ...report,
      revision: this.revision,
      simulated: report.simulated === true,
    };
    this.lastEvent = event;

    for (const listener of this.listeners.slice()) {
      try {
        listener(event);
      } catch (error) {
        console.warn('[HosannaMemoryPressureManager] Listener failed:', error);
      }
    }
    return event;
  }
}
