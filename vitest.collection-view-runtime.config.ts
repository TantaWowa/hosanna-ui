import { defineConfig } from 'vitest/config';
import baseConfig from './vitest.config';

export default defineConfig({
  ...baseConfig,
  test: {
    ...baseConfig.test,
    include: [
      'test/collection-view-contracts/*-rig/**/*.contract.test.ts',
    ],
    exclude: [
      ...(baseConfig.test?.exclude ?? []),
      'test/collection-view-contracts/collection-view-sticky-rows-vertical-floating-rig/sticky-mixed.contract.test.ts',
    ],
  },
});
