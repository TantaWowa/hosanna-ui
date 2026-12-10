import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { createHosannaReporter } from '@tantawowa/hosanna-tools/testing/vitest/reporter';
import hosannaTestConfig from './integration/hosanna-test.config';

export default defineConfig({
  root: fileURLToPath(new URL('./integration', import.meta.url)),
  test: {
    include: ['**/*.test.ts'],
    globalSetup: ['./global-setup.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    minWorkers: 1,
    hookTimeout: 120_000,
    testTimeout: 90_000,
    retry: process.env.CI ? 1 : 0,
    reporters: ['default', createHosannaReporter(hosannaTestConfig)],
    sequence: { concurrent: false },
  },
});
