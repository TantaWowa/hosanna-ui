import * as esbuild from 'esbuild';
import { copyFileSync } from 'fs';

const isWatch = process.argv.includes('--watch');

/**
 * @type {esbuild.BuildOptions}
 */
const config = {
  entryPoints: [
    'src/extension.ts',
    'src/webview/DocumentationProvider.ts',
    'src/webview/WelcomeProvider.ts',
    'src/webview/WhatsNewProvider.ts'
  ],
  bundle: true,
  outdir: 'out',
  external: ['vscode', 'jsonc-parser', 'source-map'],
  format: 'cjs',
  platform: 'node',
  target: 'node16',
  sourcemap: true,
  minify: !isWatch,
  treeShaking: true,
  metafile: !isWatch,
};

if (isWatch) {
  // Copy CSS file to output for watch mode
  copyFileSync('src/webview/styles.css', 'out/webview/styles.css');
  const ctx = await esbuild.context(config);
  await ctx.watch();
  console.log('Watching for changes...');
} else {
  const result = await esbuild.build(config);
  // Copy CSS file to output after build
  copyFileSync('src/webview/styles.css', 'out/webview/styles.css');
  console.log('Build completed successfully');

  // Optionally write metafile for analysis
  if (result.metafile) {
    const fs = await import('fs');
    fs.writeFileSync('out/meta.json', JSON.stringify(result.metafile, null, 2));
  }
}
