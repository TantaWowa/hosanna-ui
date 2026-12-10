import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import circleDependency from 'vite-plugin-circular-dependency';

// https://vite.dev/config/
export default defineConfig({
  /** Align transforms with tsconfig target; avoids edge-case esbuild worker issues on some setups. */
  esbuild: {
    target: 'es2020',
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'es2020',
    },
    include: ['zustand', 'zustand/middleware'],
  },
  plugins: [
    react(),
    tailwindcss(),
    viteStaticCopy({
      targets: [
        { src: 'manifest.json', dest: '.' },
        { src: 'devtools.html', dest: '.' },
        { src: 'devtools.js', dest: '.' },
      ],
    }),
    circleDependency({
      exclude: /node_modules/,
      circleImportThrowErr: true,
    }),
  ],

  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        panel: resolve(__dirname, 'panel.html'),
        devtools: resolve(__dirname, 'devtools.html'),
      },
      output: {
        // No code splitting for extension simplicity
        manualChunks: undefined,
      },
    },
  },
});
