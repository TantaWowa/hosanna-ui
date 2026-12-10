import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{ts,tsx}'], // Include all test files in src/
    exclude: [
      'node_modules/**',
      'dist/**',
      'hosanna-ui/**/*.{test,spec}.{ts,tsx}', // Exclude test files in hosanna-ui
      'src/hosanna-*/**/*.{test,spec}.{ts,tsx}', // Exclude test files in src/hosanna-*
      '**/*.config.*', // Exclude config files
      'test-files/**',
      'src/test-files/**',
    ],
    fileParallelism: false, // Match --no-file-parallelism
  },
  resolve: {
    alias: {
      vscode: resolve(__dirname, './vitest.vscode.mock.ts'),
    },
  },
});