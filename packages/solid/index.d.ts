export * from './collections';
export * from './controllers';
export * from './focus';
export * from './tasks';

/** Resolve a required service from the current hosted screen's application. */
export declare function useService<T>(name: string): T;

export * from './lifecycle';
