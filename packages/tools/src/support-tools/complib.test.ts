import AdmZip from 'adm-zip';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { packageComponentLibrary } from './complib';

describe('complib:package', () => {
  it('zips manifest and components from a built library root', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'complib-'));
    try {
      const src = path.join(root, 'pkg');
      mkdirSync(path.join(src, 'components', 'hosanna', 'generated'), { recursive: true });
      writeFileSync(path.join(src, 'manifest'), 'title=VendorLib\nrsg_version=1.2\n');
      writeFileSync(path.join(src, 'components', 'hosanna', 'generated', 'VendorNode.xml'), '<component/>');
      writeFileSync(path.join(src, 'components', 'source_0.brs'), 'function f()\nend function');
      writeFileSync(path.join(src, 'components', 'source_0.brs.map'), '{}');

      const out = packageComponentLibrary({ src, out: path.join(root, 'vendor-lib.zip') });

      const entries = new AdmZip(out).getEntries().map(e => e.entryName).sort();
      expect(entries).toContain('manifest');
      expect(entries).toContain('components/hosanna/generated/VendorNode.xml');
      expect(entries).toContain('components/source_0.brs');
      expect(entries).not.toContain('components/source_0.brs.map');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('fails without a manifest', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'complib-bad-'));
    try {
      mkdirSync(path.join(root, 'components'), { recursive: true });
      expect(() => packageComponentLibrary({ src: root })).toThrow(/No manifest/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
