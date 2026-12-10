import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { createHosannaReporter } from '@tantawowa/hosanna-tools/testing/vitest/reporter';
import config from './test/ui/hosanna-test.config';

export default defineConfig({
  root: fileURLToPath(new URL('./test/ui', import.meta.url)),
  test: {
    include: ['**/*.test.ts'],
    globalSetup: ['./global-setup.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    hookTimeout: 120_000,
    testTimeout: 120_000,
    reporters: ['default', createHosannaReporter(config)],
    sequence: { concurrent: false },
  },
});
