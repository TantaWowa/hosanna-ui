import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'], // Include all test files in src/
    exclude: [
      'node_modules/**',
      'dist/**',
      '__test_files__/**', // Exclude test files in __test_files__
      'hosanna-ui/**/*.{test,spec}.{ts,tsx}', // Exclude test files in hosanna-ui
      'src/hosanna-*/**/*.{test,spec}.{ts,tsx}', // Exclude test files in src/hosanna-*
      '**/*.config.*', // Exclude config files
    ],
    fileParallelism: false, // Match --no-file-parallelism
  },
});