import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SCAN_ROOTS = ['src', 'assets', 'public', 'platforms', 'scripts'];
const TEXT_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.json', '.brs', '.xml', '.md', '.yml', '.yaml']);
const PKG_ASSET_REFERENCE = /pkg:\/assets\/[^\s"'`)<>]+/g;

const INTENTIONAL_MISSING_REFERENCES = new Set([
  'pkg:/assets/app.png',
  'pkg:/assets/images/icons/does-not-exist@res.png',
  // ImageParityLabRig: deliberately-broken uri that exercises failedBitmapUri
  'pkg:/assets/images/does-not-exist-parity-lab.png',
  'pkg:/assets/meta/build-config.nonexistent.json',
]);

function trackedOrUnignoredFiles(...paths: string[]): string[] {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', ...paths], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean)
    .filter((file) => existsSync(join(ROOT, file)))
    .filter((file) => TEXT_EXTENSIONS.has(extname(file)));
}

function trackedOrUnignoredPaths(...paths: string[]): string[] {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', ...paths], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean)
    .filter((file) => existsSync(join(ROOT, file)));
}

function referencesIn(file: string): string[] {
  const text = readFileSync(join(ROOT, file), 'utf8');
  return Array.from(text.matchAll(PKG_ASSET_REFERENCE), ([match]) => match.replace(/[),.;:]+$/g, ''));
}

function candidateAssetPaths(reference: string): string[] {
  let assetPath = reference.replace(/^pkg:\//, '').split('?')[0].split('#')[0];
  const commaIndex = assetPath.indexOf(',');
  if (commaIndex !== -1) {
    assetPath = assetPath.slice(0, commaIndex);
  }
  if (assetPath.includes('@res')) {
    return [assetPath.replace('@res', '-fhd'), assetPath.replace('@res', '-hd')];
  }
  return [assetPath];
}

function isManagedGeneratedReference(reference: string): boolean {
  return (
    reference.startsWith('pkg:/assets/meta/build-config') ||
    reference.startsWith('pkg:/assets/meta/build-info') ||
    reference.includes('/debug-flags')
  );
}

function isDynamicReference(reference: string): boolean {
  return reference.includes('${') || reference.includes('{') || reference.includes('}');
}

describe('sample asset references', () => {
  it('resolves tracked pkg asset references to sample-owned assets', () => {
    const missing: string[] = [];
    const availableAssetPathList = trackedOrUnignoredPaths('assets');
    const availableAssetPaths = new Set(availableAssetPathList);

    for (const file of trackedOrUnignoredFiles(...SCAN_ROOTS)) {
      for (const reference of referencesIn(file)) {
        if (
          isDynamicReference(reference) ||
          isManagedGeneratedReference(reference) ||
          INTENTIONAL_MISSING_REFERENCES.has(reference)
        ) {
          continue;
        }

        const candidates = candidateAssetPaths(reference);
        if (
          !candidates.some((assetPath) =>
            assetPath.endsWith('/')
              ? availableAssetPathList.some((availablePath) => availablePath.startsWith(assetPath))
              : availableAssetPaths.has(assetPath)
          )
        ) {
          missing.push(`${file}: ${reference} -> ${candidates.join(' or ')}`);
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
