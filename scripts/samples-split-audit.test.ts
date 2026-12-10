import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

const TEXT_EXTENSIONS = new Set([
  '.json',
  '.js',
  '.mjs',
  '.ts',
  '.tsx',
  '.yml',
  '.yaml',
  '.md',
]);

const FORBIDDEN_RUNTIME_PATTERNS = [
  'hosanna-ui-examples',
  'hosanna-game-examples',
  'sampleApps',
  'hosanna-channel',
  'src/hosanna-ui/vite-plugins',
];

const SCAN_PATHS = [
  'package.json',
  'tsconfig.json',
  'tsconfig.web.json',
  'tsconfig.roku.json',
  'src',
  'scripts',
  'docs/build-config.md',
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
];

const FORBIDDEN_TRACKED_PATH_PATTERNS: RegExp[] = [
  /^asset-bundles\//,
  /^(app|game|index)\.html$/,
  /^vite\./,
  /^metro\./,
  /^babel\.config\.js$/,
  /^deployment\//,
  /^remote-debugging\//,
  /^support-tools\/(remote-debug|screen-grabber)\//,
  /^support-tools\/(sourcemap-inspect\.js|timeout-run\.mjs)$/,
  /^scripts\/(copy-web-runtime-assets|dev-launcher)\.mjs$/,
  /^platforms\/(?!roku\/|web\/|README\.txt$)/,
  /^platforms\/roku\/main-loop\.ts$/,
  /^platforms\/roku\/(\.cursor|\.vscode|bsconfig\.json|scripts\/)/,
  /^platforms\/web\/lib\/(cors-server|vite-.+)\.ts$/,
  /^src\/hosanna-ui\/vite-plugins\//,
  /^src\/vite-env\.d\.ts$/,
];

const ALLOWED_FRAMEWORK_PUBLIC_PREFIX = 'public/device-chrome/v1/';

const FORBIDDEN_SCRIPT_NAMES = [
  /^dev$/,
  /^build(:.*)?$/,
  /^roku:/,
  /^device:/,
];

const FORBIDDEN_SCRIPT_VALUE_PATTERNS = [
  /\bhst run\b/,
  /\bvite\b/,
  /\broku:(build|run|game)/,
];

const ALLOWED_SAMPLE_ASSET_PREFIXES = [
  'assets/fonts/',
  'assets/fonts-web/',
  'assets/images/controls/',
  'assets/images/focus/',
  'assets/images/icons/',
  'assets/images/video/',
];

const ALLOWED_SAMPLE_ASSET_FILES = new Set([
  'assets/images/circle_120.png',
  'assets/images/input-focusrect.9.png',
  'assets/images/input-focusrect-thick.9.png',
  'assets/images/loading-spinner-fhd.png',
  'assets/images/loading-spinner-hd.png',
  'assets/images/mask.png',
  'assets/images/pixel.png',
  'assets/images/triangleDown.png',
  'assets/images/triangleRight.png',
]);

function isTextFile(path: string): boolean {
  return TEXT_EXTENSIONS.has(path.slice(path.lastIndexOf('.')));
}

function collectFiles(path: string, files: string[] = []): string[] {
  const abs = join(ROOT, path);
  if (!existsSync(abs)) {
    return files;
  }
  const stat = statSync(abs);
  if (stat.isFile()) {
    if (isTextFile(path)) {
      files.push(path);
    }
    return files;
  }
  if (!stat.isDirectory()) {
    return files;
  }
  for (const entry of readdirSync(abs)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === 'src-generated') {
      continue;
    }
    collectFiles(join(path, entry), files);
  }
  return files;
}

function gitLsFiles(...paths: string[]): string[] {
  return execFileSync('git', ['ls-files', ...paths], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
}

function mayReferenceAssetBundles(file: string): boolean {
  return file.startsWith('src/hosanna-game/') || file.endsWith('.test.ts');
}

describe('hosanna-ui sample split audit', () => {
  it('keeps framework runtime independent from moved samples and host build hooks', () => {
    const offenders: string[] = [];
    const files = SCAN_PATHS.flatMap((path) => collectFiles(path));

    for (const file of files) {
      if (file === 'scripts/samples-split-audit.test.ts') {
        continue;
      }
      const text = readFileSync(join(ROOT, file), 'utf8');
      for (const pattern of FORBIDDEN_RUNTIME_PATTERNS) {
        if (text.includes(pattern)) {
          offenders.push(`${file}: ${pattern}`);
        }
      }
      if (text.includes('asset-bundles') && !mayReferenceAssetBundles(file)) {
        offenders.push(`${file}: asset-bundles`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('does not track launchable app scaffolding', () => {
    const trackedFiles = gitLsFiles().filter((file) => existsSync(join(ROOT, file)));
    const offenders = trackedFiles.filter((file) => {
      if (file.startsWith('public/') && !file.startsWith(ALLOWED_FRAMEWORK_PUBLIC_PREFIX)) {
        return true;
      }
      return FORBIDDEN_TRACKED_PATH_PATTERNS.some((pattern) => pattern.test(file));
    });

    expect(offenders).toEqual([]);
  });

  it('keeps package scripts to framework validation only', () => {
    const packageJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    const offenders: string[] = [];

    for (const [name, command] of Object.entries(packageJson.scripts ?? {})) {
      if (FORBIDDEN_SCRIPT_NAMES.some((pattern) => pattern.test(name))) {
        offenders.push(name);
      }
      if (FORBIDDEN_SCRIPT_VALUE_PATTERNS.some((pattern) => pattern.test(command))) {
        offenders.push(`${name}: ${command}`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('keeps only canonical core assets in the framework repo', () => {
    const trackedAssets = gitLsFiles('assets', 'asset-bundles', 'public');
    const offenders = trackedAssets.filter((file) => {
      if (file.startsWith('asset-bundles/')) {
        return true;
      }
      if (file.startsWith('public/')) {
        return !file.startsWith(ALLOWED_FRAMEWORK_PUBLIC_PREFIX);
      }
      if (ALLOWED_SAMPLE_ASSET_FILES.has(file)) {
        return false;
      }
      return !ALLOWED_SAMPLE_ASSET_PREFIXES.some((prefix) => file.startsWith(prefix));
    });

    expect(offenders.map((file) => relative(ROOT, join(ROOT, file)))).toEqual([]);
  });
});
