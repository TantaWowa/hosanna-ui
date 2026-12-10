import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { SourceMapGenerator } from 'source-map';
import {
  resolveMapPath,
  resolvePosition,
  processLine,
  processText,
  createStackResolverTransform,
  type ResolvedPosition,
} from './roku-stack-resolver';

describe('roku-stack-resolver', () => {
  const CWD = process.cwd();
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'roku-stack-resolver-'));
    process.chdir(tmpDir);
  });

  afterEach(() => {
    process.chdir(CWD);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('resolveMapPath', () => {
    it('derives .map path from relative stack path and source root', () => {
      const result = resolveMapPath('src/components/source_3.brs', 'platforms/roku/src');
      const normalized = path.normalize(result);
      expect(normalized).toContain('source_3.brs.map');
      expect(normalized).toContain('components');
    });

    it('handles absolute source root', () => {
      const absRoot = path.resolve(tmpDir, 'platforms/roku/src');
      const result = resolveMapPath('src/components/source_3.brs', absRoot);
      expect(result).toContain('source_3.brs.map');
      expect(result).toContain(tmpDir);
    });

    it('uses baseDir as parent of source root for relative paths', () => {
      // sourceRoot platforms/roku/src -> baseDir platforms/roku
      // stackPath src/components/foo.brs -> join(baseDir, stackPath) -> platforms/roku/src/components/foo.brs
      const result = resolveMapPath('src/components/foo.brs', path.join(tmpDir, 'platforms/roku/src'));
      expect(result).toBe(path.normalize(path.join(tmpDir, 'platforms/roku/src/components/foo.brs.map')));
    });

    it('strips pkg:/ prefix and resolves relative to source root', () => {
      const sourceRoot = path.join(tmpDir, 'platforms/roku/src');
      const result = resolveMapPath('pkg:/components/source_0.brs', sourceRoot);
      expect(result).toBe(path.normalize(path.join(sourceRoot, 'components/source_0.brs.map')));
    });
  });

  describe('formatMapping output via processLine', () => {
    it('produces one-line format brs -> ts with column', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const gen = new SourceMapGenerator({ file: 'source_3.brs' });
      gen.addMapping({
        generated: { line: 6404, column: 0 },
        original: { line: 42, column: 10 },
        source: 'src/components/Foo.ts',
      });
      fs.writeFileSync(path.join(srcDir, 'source_3.brs.map'), JSON.stringify(gen.toJSON()));

      const line = '    at hs_app_tick() As Dynamic (src/components/source_3.brs:6404)';
      const result = await processLine(line, path.join(tmpDir, 'platforms/roku/src'));
      expect(result).toBe('    at hs_app_tick() As Dynamic (source_3.brs:6404 -> Foo.ts:42:10)');
    });

    it('omits column when zero', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src');
      fs.mkdirSync(srcDir, { recursive: true });
      const gen = new SourceMapGenerator({ file: 'bar.brs' });
      gen.addMapping({
        generated: { line: 1, column: 0 },
        original: { line: 5, column: 0 },
        source: 'src/bar.ts',
      });
      fs.writeFileSync(path.join(srcDir, 'bar.brs.map'), JSON.stringify(gen.toJSON()));

      const result = await processLine('  at x() (src/bar.brs:1)', path.join(tmpDir, 'platforms/roku/src'));
      expect(result).toBe('  at x() (bar.brs:1 -> bar.ts:5)');
    });
  });

  describe('resolvePosition', () => {
    it('returns nulls when map file does not exist', async () => {
      const result = await resolvePosition('/nonexistent/path.brs.map', 1, 0);
      expect(result).toEqual({ source: null, line: null, column: null });
    });

    it('resolves position using source map', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const mapPath = path.join(srcDir, 'source_3.brs.map');

      const gen = new SourceMapGenerator({ file: 'source_3.brs' });
      gen.addMapping({
        generated: { line: 6404, column: 0 },
        original: { line: 42, column: 10 },
        source: 'src/components/Foo.ts',
      });
      fs.writeFileSync(mapPath, JSON.stringify(gen.toJSON()));

      const result = await resolvePosition(mapPath, 6404, 0);
      expect(result.source).toBe('src/components/Foo.ts');
      expect(result.line).toBe(42);
      expect(result.column).toBe(10);
    });

    it('returns nulls when position has no mapping', async () => {
      const mapPath = path.join(tmpDir, 'empty.map');
      const gen = new SourceMapGenerator({ file: 'empty.brs' });
      gen.addMapping({
        generated: { line: 1, column: 0 },
        original: { line: 1, column: 0 },
        source: 'foo.ts',
      });
      fs.writeFileSync(mapPath, JSON.stringify(gen.toJSON()));

      const result = await resolvePosition(mapPath, 9999, 0);
      expect(result.source).toBeNull();
      expect(result.line).toBeNull();
      expect(result.column).toBeNull();
    });
  });

  describe('processLine', () => {
    it('returns line unchanged when it does not match stack pattern', async () => {
      const line = 'Some random log output';
      const result = await processLine(line, tmpDir);
      expect(result).toBe(line);
    });

    it('strips carriage return from line to prevent garbled output', async () => {
      const line = '  at fn() (src/x.brs:1)\r';
      const result = await processLine(line, tmpDir);
      expect(result).toBe('  at fn() (src/x.brs:1)');
    });

    it('returns line unchanged when map file does not exist', async () => {
      const stackLine = '  at fn() As Dynamic (src/components/source_3.brs:6404)';
      const result = await processLine(stackLine, path.join(tmpDir, 'platforms/roku/src'));
      expect(result).toBe(stackLine);
    });

    it('appends resolved source when map exists and has mapping', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const mapPath = path.join(srcDir, 'source_3.brs.map');

      const gen = new SourceMapGenerator({ file: 'source_3.brs' });
      gen.addMapping({
        generated: { line: 6404, column: 0 },
        original: { line: 42, column: 10 },
        source: 'src/components/Foo.ts',
      });
      fs.writeFileSync(mapPath, JSON.stringify(gen.toJSON()));

      const stackLine = '  at fn() As Dynamic (src/components/source_3.brs:6404)';
      const result = await processLine(stackLine, path.join(tmpDir, 'platforms/roku/src'));

      expect(result).toBe('  at fn() As Dynamic (source_3.brs:6404 -> Foo.ts:42:10)');
    });

    it('matches Roku-style stack trace format', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const mapPath = path.join(srcDir, 'source_3.brs.map');

      const gen = new SourceMapGenerator({ file: 'source_3.brs' });
      gen.addMapping({
        generated: { line: 100, column: 0 },
        original: { line: 15, column: 2 },
        source: 'src/components/MyView.ts',
      });
      fs.writeFileSync(mapPath, JSON.stringify(gen.toJSON()));

      const stackLine = '    at someFunction() As Dynamic (src/components/source_3.brs:100)';
      const result = await processLine(stackLine, path.join(tmpDir, 'platforms/roku/src'));

      expect(result).toBe('    at someFunction() As Dynamic (source_3.brs:100 -> MyView.ts:15:2)');
    });

    it('resolves Roku compile error format (in pkg:/path.brs(line))', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const gen = new SourceMapGenerator({ file: 'source_3.brs' });
      gen.addMapping({
        generated: { line: 4710, column: 0 },
        original: { line: 42, column: 10 },
        source: 'src/components/AsyncManagerTask.ts',
      });
      fs.writeFileSync(path.join(srcDir, 'source_3.brs.map'), JSON.stringify(gen.toJSON()));

      const line = '--- Syntax Error. (compile error &h02) in pkg:/components/source_3.brs(4710)';
      const result = await processLine(line, path.join(tmpDir, 'platforms/roku/src'));

      expect(result).toBe('--- Syntax Error. (compile error &h02) in source_3.brs:4710 -> AsyncManagerTask.ts:42:10');
    });

    it('resolves bare generated brs references inside compiler output', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const gen = new SourceMapGenerator({ file: 'source_10.brs' });
      gen.addMapping({
        generated: { line: 8211, column: 0 },
        original: { line: 179, column: 4 },
        source: 'src/hosanna-ui-examples/rigs/async/TaskIdRigCommands.ts',
      });
      fs.writeFileSync(path.join(srcDir, 'source_10.brs.map'), JSON.stringify(gen.toJSON()));

      const line = '--- Syntax Error. (compile error &h02) in source_10.brs:8211';
      const result = await processLine(line, path.join(tmpDir, 'platforms/roku/src'));

      expect(result).toBe('--- Syntax Error. (compile error &h02) in source_10.brs:8211 -> TaskIdRigCommands.ts:179:4');
    });

    it('resolves multiple brs references in a single line', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const gen = new SourceMapGenerator({ file: 'source_1.brs' });
      gen.addMapping({
        generated: { line: 260, column: 0 },
        original: { line: 19, column: 2 },
        source: 'src/components/ScopeHandler.ts',
      });
      gen.addMapping({
        generated: { line: 6636, column: 0 },
        original: { line: 120, column: 5 },
        source: 'src/components/CollectionData.ts',
      });
      fs.writeFileSync(path.join(srcDir, 'source_1.brs.map'), JSON.stringify(gen.toJSON()));

      const line = 'frames: pkg:/components/source_1.brs:260 then pkg:/components/source_1.brs:6636';
      const result = await processLine(line, path.join(tmpDir, 'platforms/roku/src'));

      expect(result).toBe('frames: source_1.brs:260 -> ScopeHandler.ts:19:2 then source_1.brs:6636 -> CollectionData.ts:120:5');
    });

    it('does not append another mapping to already mapped lines', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const gen = new SourceMapGenerator({ file: 'source_10.brs' });
      gen.addMapping({
        generated: { line: 8211, column: 0 },
        original: { line: 179, column: 4 },
        source: 'src/hosanna-ui-examples/rigs/async/TaskIdRigCommands.ts',
      });
      fs.writeFileSync(path.join(srcDir, 'source_10.brs.map'), JSON.stringify(gen.toJSON()));

      const line = '--- Syntax Error. (compile error &h02) in source_10.brs:8211 -> TaskIdRigCommands.ts:179:4';
      const result = await processLine(line, path.join(tmpDir, 'platforms/roku/src'));

      expect(result).toBe(line);
    });
  });

  describe('processText', () => {
    it('resolves stack trace text blocks line-by-line', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const gen = new SourceMapGenerator({ file: 'source_0.brs' });
      gen.addMapping({
        generated: { line: 7475, column: 0 },
        original: { line: 42, column: 10 },
        source: 'src/components/App.ts',
      });
      fs.writeFileSync(path.join(srcDir, 'source_0.brs.map'), JSON.stringify(gen.toJSON()));

      const input = [
        'Backtrace:',
        '   file/line: pkg:/components/source_0.brs(7475)',
        '   file/line: pkg:/components/hs_bridge_core.brs(344)',
      ].join('\n');

      const result = await processText(input, path.join(tmpDir, 'platforms/roku/src'));

      expect(result).toBe([
        'Backtrace:',
        '   file/line: source_0.brs:7475 -> App.ts:42:10',
        '   file/line: pkg:/components/hs_bridge_core.brs(344)',
      ].join('\n'));
    });
  });

  describe('createStackResolverTransform', () => {
    it('returns a function that processes lines', async () => {
      const transform = createStackResolverTransform(path.join(tmpDir, 'platforms/roku/src'));

      const plainLine = 'not a stack line';
      expect(await transform(plainLine)).toBe(plainLine);

      const stackLine = '  at x() (src/components/source_3.brs:1)';
      const result = await transform(stackLine);
      expect(typeof result).toBe('string');
      expect(result).toContain('at x()');
    });
  });

  describe('Roku backtrace format (file/line: pkg:/path.brs(line))', () => {
    const BACKTRACE = `Backtrace:
#102 Function hs_tostring(value As Dynamic) As Dynamic
   file/line: pkg:/components/hs_bridge_core.brs(344)
#101 Function $anon_3e5() As Dynamic
   file/line: pkg:/components/source_0.brs(7475)
#100 Function $anon_5eb() As Dynamic
   file/line: pkg:/components/source_2.brs(3137)
#99 Function $anon_5ec() As Dynamic
   file/line: pkg:/components/source_2.brs(3151)
#98 Function $anon_9fc(classname As Dynamic) As Dynamic
   file/line: pkg:/components/source_4.brs(821)
#97 Function $anon_3fa(changes As Dynamic) As Dynamic
   file/line: pkg:/components/source_1.brs(329)
#96 Function $anon_3f8(__hsscope As Dynamic, arguments As Dynamic) As Dynamic
   file/line: pkg:/components/source_1.brs(260)
#95 Function $anon_11d(thisarg As Dynamic, args As Dynamic) As Dyn`;

    it('resolves pkg:/ paths and appends source map when mapping exists', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const sourceRoot = path.join(tmpDir, 'platforms/roku/src');

      const createMap = (brsFile: string, mappings: Array<{ line: number; tsFile: string; tsLine: number; tsCol: number }>) => {
        const gen = new SourceMapGenerator({ file: brsFile });
        for (const m of mappings) {
          gen.addMapping({
            generated: { line: m.line, column: 0 },
            original: { line: m.tsLine, column: m.tsCol },
            source: m.tsFile,
          });
        }
        fs.writeFileSync(path.join(srcDir, `${brsFile}.map`), JSON.stringify(gen.toJSON()));
      };

      createMap('source_0.brs', [{ line: 7475, tsFile: 'src/components/App.ts', tsLine: 42, tsCol: 10 }]);
      createMap('source_2.brs', [
        { line: 3137, tsFile: 'src/components/ViewA.ts', tsLine: 15, tsCol: 8 },
        { line: 3151, tsFile: 'src/components/ViewA.ts', tsLine: 18, tsCol: 4 },
      ]);
      createMap('source_4.brs', [{ line: 821, tsFile: 'src/components/ViewB.ts', tsLine: 7, tsCol: 0 }]);
      createMap('source_1.brs', [
        { line: 329, tsFile: 'src/components/State.ts', tsLine: 22, tsCol: 0 },
        { line: 260, tsFile: 'src/components/State.ts', tsLine: 19, tsCol: 2 },
      ]);

      const transform = createStackResolverTransform(sourceRoot);
      const lines = BACKTRACE.split('\n');
      const results: string[] = [];
      for (const line of lines) {
        results.push(await transform(line));
      }
      const output = results.join('\n');

      expect(output).toContain('file/line: source_0.brs:7475 -> App.ts:42:10');
      expect(output).toContain('file/line: source_2.brs:3137 -> ViewA.ts:15:8');
      expect(output).toContain('file/line: source_2.brs:3151 -> ViewA.ts:18:4');
      expect(output).toContain('file/line: source_4.brs:821 -> ViewB.ts:7');
      expect(output).toContain('file/line: source_1.brs:329 -> State.ts:22');
      expect(output).toContain('file/line: source_1.brs:260 -> State.ts:19:2');

      expect(output).toContain('file/line: pkg:/components/hs_bridge_core.brs(344)');
    });

    it('leaves unchanged when no source map exists', async () => {
      const sourceRoot = path.join(tmpDir, 'platforms/roku/src');
      const line = '   file/line: pkg:/components/source_0.brs(7475)';
      const result = await processLine(line, sourceRoot);
      expect(result).toBe(line);
    });
  });

  describe('at fn() (pkg:/path.brs:line) format', () => {
    const ERROR_STACK = `[ERROR] Error loading collection data: Interface not a member of BrightScript Component
    at $anon_528() As Dynamic (pkg:/components/source_1.brs:6636)
    at $anon_3c2() As Dynamic (pkg:/components/source_0.brs:6784)
    at $anon_3f3() As Dynamic (pkg:/components/source_1.brs:626)
    at $anon_3e9(datasource As Dynamic) As Dynamic (pkg:/components/source_1.brs:281)
    at $anon_3ea(changes As Dynamic) As Dynamic (pkg:/components/source_1.brs:303)
    at $anon_3e8(__hsscope As Dynamic, arguments As Dynamic) As Dynamic (pkg:/components/source_1.brs:260)
    at $anon_11b(thisarg As Dynamic, args As Dynamic) As Dynamic (pkg:/components/hs_bridge_core.brs:1179)
    at $anon_4a3() As Dynamic (pkg:/components/source_1.brs:4508)
    at $anon_4bb(change As Dynamic, applynow As Dynamic) As Dynamic (pkg:/components/source_1.brs:5005)
    at $anon_4ba(rows As Dynamic) As Dynamic (pkg:/components/source_1.brs:4996)
    at $anon_49e(rows As Dynamic) As Dynamic (pkg:/components/source_1.brs:4468)
    at $anon_e77(__hsscope As Dynamic, arguments As Dynamic) As Dynamic (pkg:/components/source_5.brs:8522)
    at $anon_11b(thisarg As Dynamic, args As Dynamic) As Dynamic (pkg:/components/hs_bridge_core.brs:1179)
    at $anon_279(__hsscope As Dynamic, arguments As Dynamic) As Dynamic (pkg:/components/source_0.brs:2263)
    at $anon_11b(thisarg As Dynamic, args As Dynamic) As Dynamic (pkg:/components/hs_bridge_core.brs:1179)
    at $anon_275(value As Dynamic) As Dynamic (pkg:/components/source_0.brs:2234)`;

    it('resolves pkg:/ paths in at-style stack traces when source maps exist', async () => {
      const srcDir = path.join(tmpDir, 'platforms/roku/src/components');
      fs.mkdirSync(srcDir, { recursive: true });
      const sourceRoot = path.join(tmpDir, 'platforms/roku/src');

      const createMap = (brsFile: string, mappings: Array<{ line: number; tsFile: string; tsLine: number; tsCol: number }>) => {
        const gen = new SourceMapGenerator({ file: brsFile });
        for (const m of mappings) {
          gen.addMapping({
            generated: { line: m.line, column: 0 },
            original: { line: m.tsLine, column: m.tsCol },
            source: m.tsFile,
          });
        }
        fs.writeFileSync(path.join(srcDir, `${brsFile}.map`), JSON.stringify(gen.toJSON()));
      };

      createMap('source_1.brs', [
        { line: 6636, tsFile: 'src/components/CollectionData.ts', tsLine: 120, tsCol: 5 },
        { line: 626, tsFile: 'src/components/StateManager.ts', tsLine: 45, tsCol: 0 },
        { line: 281, tsFile: 'src/components/DataSource.ts', tsLine: 28, tsCol: 2 },
        { line: 303, tsFile: 'src/components/DataSource.ts', tsLine: 31, tsCol: 0 },
        { line: 260, tsFile: 'src/components/ScopeHandler.ts', tsLine: 19, tsCol: 2 },
        { line: 4508, tsFile: 'src/components/TableAdapter.ts', tsLine: 88, tsCol: 0 },
        { line: 5005, tsFile: 'src/components/TableAdapter.ts', tsLine: 95, tsCol: 4 },
        { line: 4996, tsFile: 'src/components/TableAdapter.ts', tsLine: 92, tsCol: 0 },
        { line: 4468, tsFile: 'src/components/TableAdapter.ts', tsLine: 85, tsCol: 0 },
      ]);
      createMap('source_0.brs', [
        { line: 6784, tsFile: 'src/components/App.ts', tsLine: 156, tsCol: 10 },
        { line: 2263, tsFile: 'src/components/App.ts', tsLine: 89, tsCol: 0 },
        { line: 2234, tsFile: 'src/components/App.ts', tsLine: 86, tsCol: 2 },
      ]);
      createMap('source_5.brs', [{ line: 8522, tsFile: 'src/components/BridgeCore.ts', tsLine: 234, tsCol: 0 }]);

      const transform = createStackResolverTransform(sourceRoot);
      const lines = ERROR_STACK.split('\n');
      const results: string[] = [];
      for (const line of lines) {
        results.push(await transform(line));
      }
      const output = results.join('\n');

      expect(output).toContain('at $anon_528() As Dynamic (source_1.brs:6636 -> CollectionData.ts:120:5)');
      expect(output).toContain('at $anon_3c2() As Dynamic (source_0.brs:6784 -> App.ts:156:10)');
      expect(output).toContain('at $anon_3f3() As Dynamic (source_1.brs:626 -> StateManager.ts:45)');
      expect(output).toContain('at $anon_3e9(datasource As Dynamic) As Dynamic (source_1.brs:281 -> DataSource.ts:28:2)');
      expect(output).toContain('at $anon_3e8(__hsscope As Dynamic, arguments As Dynamic) As Dynamic (source_1.brs:260 -> ScopeHandler.ts:19:2)');
      expect(output).toContain('at $anon_4a3() As Dynamic (source_1.brs:4508 -> TableAdapter.ts:88)');
      expect(output).toContain('at $anon_e77(__hsscope As Dynamic, arguments As Dynamic) As Dynamic (source_5.brs:8522 -> BridgeCore.ts:234)');
      expect(output).toContain('at $anon_275(value As Dynamic) As Dynamic (source_0.brs:2234 -> App.ts:86:2)');

      expect(output).toContain('at $anon_11b(thisarg As Dynamic, args As Dynamic) As Dynamic (pkg:/components/hs_bridge_core.brs:1179)');
    });

    it('leaves at pkg: lines unchanged when no source map exists', async () => {
      const sourceRoot = path.join(tmpDir, 'platforms/roku/src');
      const line = '    at $anon_528() As Dynamic (pkg:/components/source_1.brs:6636)';
      const result = await processLine(line, sourceRoot);
      expect(result).toBe(line);
    });
  });
});
