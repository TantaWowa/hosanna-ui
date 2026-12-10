import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { SourceMapGenerator } from 'source-map';
import { mapRokuStackText } from './roku-map-stack';

describe('roku-map-stack', () => {
  const CWD = process.cwd();
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'roku-map-stack-'));
    process.chdir(tmpDir);
  });

  afterEach(() => {
    process.chdir(CWD);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('maps pasted Roku output using source-map-root', async () => {
    const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
    fs.mkdirSync(srcDir, { recursive: true });
    const gen = new SourceMapGenerator({ file: 'source_10.brs' });
    gen.addMapping({
      generated: { line: 8211, column: 0 },
      original: { line: 179, column: 4 },
      source: 'src/hosanna-ui-examples/rigs/async/TaskIdRigCommands.ts',
    });
    fs.writeFileSync(path.join(srcDir, 'source_10.brs.map'), JSON.stringify(gen.toJSON()));

    const result = await mapRokuStackText({
      text: '--- Syntax Error. (compile error &h02) in source_10.brs:8211',
      sourceMapRoot: 'platforms/roku/src',
    });

    expect(result).toBe('--- Syntax Error. (compile error &h02) in source_10.brs:8211 -> TaskIdRigCommands.ts:179:4');
  });
});
