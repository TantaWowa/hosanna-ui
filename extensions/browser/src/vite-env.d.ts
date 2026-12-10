/// <reference types="vite/client" />
/// <reference types="vitest/globals" />

/** Minimal Chrome DevTools API for inspected tab (browser extension context) */
declare const chrome: {
  devtools?: {
    inspectedWindow?: {
      eval: (
        expression: string,
        callback?: (result: unknown, exceptionInfo?: { isException?: boolean }) => void
      ) => void;
    };
    network?: {
      onNavigated?: {
        addListener: (callback: () => void) => void;
        removeListener: (callback: () => void) => void;
      };
    };
  };
};
