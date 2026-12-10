// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { WebSGNode } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGNode';

/**
 * Mocks platform-specific modules that don't exist in the web test environment.
 * This should be called at the very top of test files, before any other imports.
 *
 * @example
 * ```typescript
 * // At the very top of your test file, before any other imports:
 * import { mockPlatformModules } from '../lib/test-utils';
 * mockPlatformModules();
 *
 * // Then your regular imports:
 * import { describe, it, expect } from 'vitest';
 * ```
 */
export function mockPlatformModules(): void {
  // CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
  // These do not exist in the web test environment and must be mocked BEFORE any imports execute
  vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
    PlatformTaskAppInitializer: {},
    default: {}
  }));

  vi.mock('@hs-platform/PlatformAppInitializer', () => ({
    default: {}
  }));

  vi.mock('../async/AsyncApi.ts', () => ({
    AsyncCommand: { inject: vi.fn() },
    AsyncCommandState: {
      Terminated: 'Terminated',
      Initializing: 'Initializing',
      Idle: 'Idle',
      Running: 'Running',
      Paused: 'Paused',
      Cancelled: 'Cancelled',
      Completed: 'Completed',
      Updated: 'Updated',
      Failed: 'Failed',
      Pending: 'Pending',
    },
    IAsyncCommand: {},
    IAsyncEvent: {},
  }));
}

/**
 * Prepares the UI test environment by mocking global objects and methods.
 * Sets up a mock document, initializes global application state, and stubs required methods for testing.
 * @param globalAA - The global associative array (application state).
 * @param documentProps - Optional properties to override or add to the mock document.
 */
export function prepareUITestEnv(globalAA: any, documentProps: any = {}) {
  // Define a mock document with a cookie property
  global.document = {
    cookie: 'example.com/path1=cookie1; example.com/path2=cookie2; another.com/path1=cookie3',
    ...documentProps,
  } as Document;
  addWebGlobals();
  globalAA.scene = new WebSGNode();

  // Ensure __hs_pre_init_commands exists (required for async command queueing)
  if (!globalAA.__hs_pre_init_commands) {
    globalAA.__hs_pre_init_commands = [];
  }

  // Ensure __hs_container exists
  if (!globalAA.__hs_container) {
    globalAA.__hs_container = {};
  }

  // Ensure systemService is always registered to prevent AsyncManager errors
  // This prevents errors when AsyncManager.runWebLoop() tries to access systemService
  // via @inject decorator, which calls AppUtils.resolve('systemService')
  if (!globalAA.__hs_container.systemService) {
    globalAA.__hs_container.systemService = {
      _tick: vi.fn(),
      now: () => Date.now(),
    };
  }

  // Default stubs for BaseView's eagerly resolved base IoC services.
  // Kept in a fallback map rather than __hs_container so test-supplied
  // __hs_container entries and custom __hs_ioc.resolve implementations
  // always take precedence.
  const defaultBaseViewServices: Record<string, any> = {
    nodePool: {
      get: vi.fn(),
      release: vi.fn(),
    },
    appConfig: {
      get: vi.fn(),
      getStyle: vi.fn(),
    },
    viewManager: {
      registerView: vi.fn(),
      unregisterView: vi.fn(),
      registerControlWithError: vi.fn(),
    },
    viewBuilder: {
      createView: vi.fn(),
    },
    focusManager: {
      setFocus: vi.fn(),
      requestFocus: vi.fn(),
      clearFocus: vi.fn(),
    },
    instancePool: {
      get: vi.fn(),
      release: vi.fn(),
    },
  };

  // Ensure __hs_ioc exists and can resolve systemService and base view services
  if (!globalAA.__hs_ioc) {
    globalAA.__hs_ioc = {
      resolve: vi.fn().mockImplementation((key: string) => {
        // Check container first
        if (globalAA.__hs_container[key]) {
          return globalAA.__hs_container[key];
        }
        // Fallback for systemService
        if (key === 'systemService') {
          return globalAA.__hs_container.systemService;
        }
        if (key in defaultBaseViewServices) {
          return defaultBaseViewServices[key];
        }
        return undefined;
      }),
    };
  } else if (typeof globalAA.__hs_ioc.resolve === 'function') {
    // Enhance existing resolve to ensure systemService and base view fallbacks
    const originalResolve = globalAA.__hs_ioc.resolve;
    // Check if originalResolve is already a vi.fn() mock
    const isMock = typeof originalResolve.getMockImplementation === 'function';

    const createResolveWrapper = (originalImpl: (key: string) => any) => {
      return vi.fn().mockImplementation((key: string) => {
        try {
          const result = originalImpl(key);
          if (result !== undefined) {
            return result;
          }
        } catch (e) {
          // If original resolve throws and it's a known service, return the mock
          if (key === 'systemService') {
            return globalAA.__hs_container.systemService;
          }
          if (key in defaultBaseViewServices) {
            return defaultBaseViewServices[key];
          }
          throw e;
        }
        // Fallback: check container directly
        if (globalAA.__hs_container[key]) {
          return globalAA.__hs_container[key];
        }
        // Final fallback for systemService and base view services
        if (key === 'systemService') {
          return globalAA.__hs_container.systemService;
        }
        if (key in defaultBaseViewServices) {
          return defaultBaseViewServices[key];
        }
        return undefined;
      });
    };

    if (isMock) {
      // If it's already a mock, get its implementation and wrap it
      const originalImpl = (originalResolve as any).getMockImplementation?.() || (() => undefined);
      globalAA.__hs_ioc.resolve = createResolveWrapper(originalImpl);
    } else {
      // If it's a regular function, wrap it normally
      globalAA.__hs_ioc.resolve = createResolveWrapper(originalResolve);
    }
  }

  SetGlobalAA(globalAA);
  (AppUtils.instance as any).__hs_global = GetGlobalAA();

  //create a stu method for document.createElement('div')

  /**
   * Mocks the document.createElement method to return a stub div element.
   */
  global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
    const element = {
      tagName,
      id: '',
      style: {
        left: '',
        top: '',
        position: '',
        opacity: '',
      },
      children: [] as any[],
      appendChild: vi.fn((child: any) => {
        element.children.push(child);
        return child;
      }),
      removeChild: vi.fn((child: any) => {
        const index = element.children.indexOf(child);
        if (index > -1) {
          element.children.splice(index, 1);
        }
        return child;
      }),
      remove: vi.fn(),
      setAttribute: vi.fn(),
      insertBefore: vi.fn(),
      querySelector: vi.fn(),
      parentElement: null,
    };
    return element;
  });
}
