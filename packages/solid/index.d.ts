export * from './collections';
export * from './controllers';

/** Resolve a required service from the current hosted screen's application. */
export declare function useService<T>(name: string): T;

export * from './lifecycle';
