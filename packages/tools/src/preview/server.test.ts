import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { previewFiles } from './server';

it('serves a stylesheet only when the preview imports CSS', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'preview-styles-'));
  const entry = join(folder, 'input.js');
  try {
    const script = 'export function main() {}';
    writeFileSync(entry, script);
    const plain = await previewFiles(entry);
    expect(plain.routes.get('/')?.[1]).not.toContain('/app.css');
    expect(plain.routes.has('/app.css')).toBe(false);

    writeFileSync(join(folder, 'input.css'), '.keyboard { display: grid }');
    writeFileSync(entry, "import './input.css';\n" + script);
    const styled = await previewFiles(entry);
    expect(styled.routes.get('/')?.[1]).toContain('href="/app.css"');
    expect(styled.routes.get('/app.js')?.[0]).toBe('text/javascript');
    expect(styled.routes.get('/app.css')?.[0]).toBe('text/css');
    expect(new TextDecoder().decode(styled.routes.get('/app.css')?.[1] as Uint8Array)).toContain('.keyboard');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
