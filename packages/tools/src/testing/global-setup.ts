import fs from 'node:fs/promises';
import path from 'node:path';
import { launchHosannaTestApp } from './launcher.js';
import type { HosannaTestConfig, SecretDefinitions } from './types.js';

export const HOSANNA_TEST_SESSION_KEY = 'hosannaTestSession';

interface VitestGlobalSetupProject {
  provide(key: string, value: unknown): void;
}

/**
 * Vitest global setup without importing Vitest's worker-only runtime API.
 */
export function createHosannaGlobalSetup<
  TSecrets extends SecretDefinitions = SecretDefinitions,
  TServices extends Record<string, unknown> = Record<string, unknown>,
>(config: HosannaTestConfig<TSecrets, TServices>) {
  return async (project: VitestGlobalSetupProject): Promise<() => Promise<void>> => {
    const artifactRoot = path.resolve(config.cwd, config.artifactDirectory ?? 'test-results');
    // A launch failure still triggers reporter shutdown. Clear the previous
    // pointer first so that shutdown cannot overwrite an earlier good report.
    await fs.rm(path.join(artifactRoot, 'current-run.json'), { force: true });
    let runtime: Awaited<ReturnType<typeof launchHosannaTestApp>>;
    try {
      runtime = await launchHosannaTestApp(config);
    } catch (error) {
      console.error('[hosanna-test] App launch failed:', error);
      throw error;
    }
    const runDirectory = path.join(artifactRoot, runtime.descriptor.testRunId);
    await fs.mkdir(runDirectory, { recursive: true });
    await Promise.all([
      fs.writeFile(path.join(runDirectory, 'run.json'), JSON.stringify({
        version: 1,
        title: config.report?.title ?? `${config.appName} Hosanna UI tests`,
        ...runtime.descriptor,
      }, null, 2)),
      fs.writeFile(path.join(artifactRoot, 'current-run.json'), JSON.stringify({
        testRunId: runtime.descriptor.testRunId,
      }, null, 2)),
    ]);
    project.provide(HOSANNA_TEST_SESSION_KEY, runtime.descriptor);
    return async () => runtime.stop();
  };
}
