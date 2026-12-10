import { defineConfig } from 'vitest/config';

// Retain the standalone package's Node test runtime instead of inheriting
// the framework's browser environment and global bootstrap from the root.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
  },
});
