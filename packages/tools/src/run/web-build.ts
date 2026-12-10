import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
export interface BundleWebAppOptions {
  cwd: string;
  env: NodeJS.ProcessEnv | Record<string, string | undefined>;
  assetsRoot: string;
  outDir: string;
  cacheDir: string;
  viteConfig?: string;
  runCommand: (
    command: string,
    args: string[],
    options: { cwd: string; env: NodeJS.ProcessEnv | Record<string, string | undefined> },
  ) => Promise<void>;
  resolveViteExecutable: (cwd: string) => string;
}

export async function bundleWebApp(options: BundleWebAppOptions): Promise<void> {
  const cwd = path.resolve(options.cwd);
  const assetsRoot = path.resolve(cwd, options.assetsRoot);
  const outDir = path.resolve(cwd, options.outDir);
  const cacheDir = path.resolve(cwd, options.cacheDir);
  assertProjectChild(cwd, assetsRoot, 'assets root');
  assertProjectChild(cwd, outDir, 'output directory');
  assertProjectChild(cwd, cacheDir, 'cache directory');
  if (!fs.existsSync(assetsRoot) || !fs.statSync(assetsRoot).isDirectory()) {
    throw new Error(`Staged web assets directory not found: ${options.assetsRoot}`);
  }
  const viteConfig = options.viteConfig ?? 'vite.config.ts';
  if (!fs.existsSync(path.resolve(cwd, viteConfig))) {
    throw new Error(`Missing browser Vite config: ${viteConfig}`);
  }
  await options.runCommand(process.execPath, [
    options.resolveViteExecutable(cwd),
    'build',
    '--config', viteConfig,
    '--outDir', options.outDir,
    '--emptyOutDir',
  ], {
    cwd,
    env: {
      ...options.env,
      HOSANNA_BUILD_ASSETS_ROOT: assetsRoot,
      HOSANNA_BUILD_CACHE_DIR: cacheDir,
    },
  });
}

function assertProjectChild(cwd: string, candidate: string, label: string): void {
  const relative = path.relative(cwd, candidate);
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) return;
  throw new Error(`Isolated web ${label} must be inside the project root.`);
}

export function resolveAppLocalViteExecutable(cwd: string): string {
  try {
    const projectRequire = createRequire(path.join(path.resolve(cwd), 'package.json'));
    const packageJson = projectRequire.resolve('vite/package.json');
    const executable = path.join(path.dirname(packageJson), 'bin', 'vite.js');
    if (fs.existsSync(executable)) return executable;
  } catch {
    // Fall through to actionable guidance below.
  }
  throw new Error('Unable to resolve the app-local Vite executable. Install vite in the host project or pass --build-cmd.');
}
