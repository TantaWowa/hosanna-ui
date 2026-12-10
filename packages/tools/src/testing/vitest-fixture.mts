import {
  expect,
  inject,
  onTestFailed,
  onTestFinished,
  test as baseTest,
} from 'vitest';
import {
  HosannaControlLocator,
  HosannaImageLocator,
  HosannaTestClient,
  imageReadinessFailures,
  type ScreenshotMatchOptions,
} from './client.js';
import { HOSANNA_TEST_SESSION_KEY } from './global-setup.js';
import type {
  HosannaTestConfig,
  HosannaImageAssertionOptions,
  HosannaImageState,
  HosannaTestSessionDescriptor,
  SecretDefinitions,
} from './types.js';

export function createHosannaVitest<
  TSecrets extends SecretDefinitions = SecretDefinitions,
  TServices extends Record<string, unknown> = Record<string, unknown>,
>(config: HosannaTestConfig<TSecrets, TServices>) {
  const test = baseTest.extend<{ hs: HosannaTestClient<TSecrets, TServices> }>({
    // Vitest requires fixture arguments to use object destructuring even when empty.
    // eslint-disable-next-line no-empty-pattern
    hs: async ({}, use) => {
      const descriptor = (inject as unknown as (key: string) => HosannaTestSessionDescriptor)(HOSANNA_TEST_SESSION_KEY);
      if (!descriptor) {
        throw new Error('Hosanna Vitest session was not provided. Configure createHosannaGlobalSetup().');
      }
      const hs = new HosannaTestClient(descriptor, config);
      hs.setTestContext(expect.getState().currentTestName ?? 'unnamed-test');
      onTestFailed(async () => {
        const testName = expect.getState().currentTestName ?? 'failed-test';
        await hs.captureFailureArtifacts(testName).catch(() => undefined);
      });
      onTestFinished(async () => {
        await hs.close();
      });
      if (config.defaultPrecondition) await hs.state.apply(config.defaultPrecondition);
      await use(hs);
    },
  });
  return { test, expect };
}

expect.extend({
  async toExist(received: HosannaControlLocator) {
    const pass = await received.exists();
    return { pass, message: () => `Expected Hosanna control ${JSON.stringify(received.query)} ${pass ? 'not ' : ''}to exist.` };
  },
  async toBeVisible(received: HosannaControlLocator) {
    const state = await received.state();
    const pass = state.visible === true;
    return { pass, message: () => `Expected Hosanna control ${JSON.stringify(received.query)} ${pass ? 'not ' : ''}to be visible; received ${String(state.visible)}.` };
  },
  async toBeFocused(received: HosannaControlLocator) {
    const state = await received.state();
    const pass = state.isFocused === true;
    return { pass, message: () => `Expected Hosanna control ${JSON.stringify(received.query)} ${pass ? 'not ' : ''}to be focused.` };
  },
  async toHaveState(received: HosannaControlLocator, expectedState: Record<string, unknown>) {
    const state = await received.state();
    const equals = this.equals;
    const pass = Object.entries(expectedState).every(([key, value]) => equals((state as Record<string, unknown>)[key], value));
    return {
      pass,
      message: () => `Expected Hosanna control ${JSON.stringify(received.query)} ${pass ? 'not ' : ''}to have state ${JSON.stringify(expectedState)}; received ${JSON.stringify(state)}.`,
    };
  },
  async toHaveNoErrors(received: { errors(): Promise<unknown[]> }) {
    const errors = await received.errors();
    const pass = errors.length === 0;
    return { pass, message: () => `Expected no Hosanna error logs; received ${JSON.stringify(errors, null, 2)}.` };
  },
  async toBeLoadedImage(
    received: HosannaImageLocator | HosannaImageState,
    options: HosannaImageAssertionOptions = {},
  ) {
    const state = received instanceof HosannaImageLocator
      ? await received.state()
      : received;
    const failures = imageReadinessFailures(state, options);
    const pass = failures.length === 0;
    return {
      pass,
      message: () =>
        `Expected Hosanna image ${pass ? 'not ' : ''}to be loaded successfully` +
        `${failures.length > 0 ? `; ${failures.join('; ')}` : ''}. Received ${JSON.stringify(state)}.`,
    };
  },
  toMatch(
    received: unknown,
    name: string | RegExp,
    options?: ScreenshotMatchOptions,
  ) {
    if (typeof received === 'string' || !received || typeof (received as { match?: unknown }).match !== 'function') {
      const text = String(received);
      const pass = name instanceof RegExp ? name.test(text) : text.includes(name);
      return { pass, message: () => `Expected ${JSON.stringify(received)} ${pass ? 'not ' : ''}to match ${String(name)}.` };
    }
    return (received as { match(name: string, options?: ScreenshotMatchOptions): Promise<{ pass: boolean; diffFraction: number; actualPath: string; baselinePath: string; diffPath?: string }> })
      .match(String(name), options)
      .then(result => ({
        pass: result.pass,
        message: () => `Expected screenshot "${String(name)}" ${result.pass ? 'not ' : ''}to match ${result.baselinePath}; diff ${(result.diffFraction * 100).toFixed(3)}%${result.diffPath ? ` (${result.diffPath})` : ''}.`,
      }));
  },
});

declare module 'vitest' {
  // The generic is part of Vitest's public assertion declaration.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toExist(): Promise<void>;
    toBeVisible(): Promise<void>;
    toBeFocused(): Promise<void>;
    toHaveState(expectedState: Record<string, unknown>): Promise<void>;
    toHaveNoErrors(): Promise<void>;
    toBeLoadedImage(options?: HosannaImageAssertionOptions): Promise<void>;
    toMatch(expected: string | RegExp): void;
    toMatch(name: string, options: ScreenshotMatchOptions): Promise<void>;
  }
  interface AsymmetricMatchersContaining {
    toExist(): void;
    toBeVisible(): void;
    toBeFocused(): void;
    toHaveState(expectedState: Record<string, unknown>): void;
    toHaveNoErrors(): void;
    toBeLoadedImage(options?: HosannaImageAssertionOptions): void;
  }
}
