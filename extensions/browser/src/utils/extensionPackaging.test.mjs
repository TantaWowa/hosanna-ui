import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function readRepoFile(path) {
  return readFileSync(resolve(repoRoot, path), 'utf8');
}

describe('extension packaging files', () => {
  it('registers the DevTools panel with a packaged tab icon', () => {
    const devtoolsScript = readRepoFile('devtools.js');
    const createPanelCall = devtoolsScript.match(
      /chrome\.devtools\.panels\.create\(\s*['"]Hosanna UI['"]\s*,\s*['"]([^'"]+)['"]/,
    );

    expect(createPanelCall?.[1]).toBe('logo.jpg');
    expect(existsSync(resolve(repoRoot, 'public', createPanelCall?.[1] ?? ''))).toBe(true);
  });

});
