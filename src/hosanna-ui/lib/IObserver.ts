// hs:exclude-from-platform roku

/**
 * Interface representing an observer that can be notified of changes.
 */
export interface IObserver {
  /** Optional unique object identifier for the observer. */
  _oid?: string;
}

/**
 * Interface representing an observable object that supports observation of its fields.
 */
export interface IObservable {
  /** Optional unique object identifier for the observable. */
  _oid?: string;
  /** Index signature for additional properties. */
  [key: string]: unknown;

  /**
   * Registers an observer for a specific field.
   * @param field - The field to observe.
   * @param observer - The observer instance to notify.
   * @param callback - The callback to invoke when the field changes.
   * @param options - Optional observer options.
   */
  observe(field: string, observer: IObserver, callback: IObserverCallback, options?: IObserverOptions): void;

  /**
   * Unregisters an observer from a specific field.
   * @param field - The field to stop observing.
   * @param observer - The observer instance to remove.
   */
  unobserve(field: string, observer: IObserver): void;

  /**
   * Unregisters all observers from all fields.
   */
  unobserveAll(): void;
}

/**
 * Enum specifying how observer callbacks receive data.
 */
export enum ObserverSendMode {
  /** Send only the value. */
  Value = "value",
  /** Send only the source observable. */
  Source = "source",
  /** Send nothing. */
  None = "none",
  /** Send both value and source. */
  Both = "both"
}

/**
 * Options for configuring observer behavior.
 */
export interface IObserverOptions {
  /** If true, invoke the callback immediately with the current value. */
  immediate?: boolean;
  /** If true, invoke the callback only once and then remove the observer. */
  once?: boolean;
  /** Specifies what data to send to the callback. */
  sendMode?: ObserverSendMode;
}

/**
 * Type definition for an observer callback function.
 * @param value - The new value of the observed field (optional).
 * @param observable - The observable object (optional).
 */
export type IObserverCallback = ((value?: unknown, observable?: IObservable) => void);
