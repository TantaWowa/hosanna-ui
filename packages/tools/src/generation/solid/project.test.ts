import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateSolidProject } from './project';

const button = `
import { defineAnchorNode, FieldType, type AnchorNodeImplementation } from '@roku-sdk/rsg-ts';
import { createSignal, onMount } from '@roku-sdk/solid';
const descriptor = {
  componentName: 'Choice', extends: 'Group',
  inputFields: { focused: FieldType.Boolean(false) },
};
const Choice: AnchorNodeImplementation<typeof descriptor> = (props) => {
  const [title, setTitle] = createSignal('Loading');
  onMount(async () => {
    if (props.focused) {
      const result = await fetch('pkg:/feed.json');
      if (!result.ok) return;
      setTitle(await result.text());
    }
    setTitle('Finished');
  });
  return <group><label text={title()} /></group>;
};
export default defineAnchorNode(descriptor, Choice);
`;

describe('generate:solid --project', () => {
  let directory: string;
  let source: string;
  let entry: string;
  let component: string;
  let out: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'hst-project-'));
    source = join(directory, 'src');
    entry = join(source, 'index.ts');
    component = join(source, 'Choice.tsx');
    out = join(directory, 'out');
    mkdirSync(source);
    mkdirSync(out);
    writeFileSync(entry, "import Choice from './Choice'; export const app = Choice;");
    writeFileSync(component, button);
  });
  afterEach(() => { rmSync(directory, { recursive: true, force: true }); });

  it('lowers reachable TSX but leaves async functions and response body awaits to HSC', () => {
    writeFileSync(join(source, 'unused.ts'), 'throw new Error("unreachable");');
    const report = generateSolidProject(entry, out);
    expect(report.inputs).toEqual(['index.ts', 'Choice.tsx']);
    expect(report.requires).toContain('hosanna:fetch');
    expect(report.anchors).toMatchObject([{ name: 'Choice', base: 'Group', inputs: [{ name: 'focused', initial: false }] }]);
    const code = readFileSync(join(out, 'app/Choice.ts'), 'utf8');
    expect(code).toContain('hsView("label"');
    expect(report.transpileOptions).toEqual({ enableAsyncAwait: true, deferPromiseCallbacks: true });
    expect(report.requires).toContain('hosanna:async');
    expect(code).toContain('async () =>');
    expect(code).toContain('await hsFetch(');
    expect(code).toContain('await result.text()');
    expect(code).not.toMatch(/hsAfterTry|hsThen|hsAttempt|hsTakeText|@roku-sdk\//);
    const xml = readFileSync(join(out, 'Choice.xml'), 'utf8');
    expect(xml).toContain('pkg:/components/solid/HsSolidAsync.brs');
    expect(xml).toMatch(/hs_core_init\(\)\s+hsSolidInitAsync\(\)\s+m.hsRelease = hsStartChoice\(m.top, m.global\)/);
    expect(xml).toContain('hsSolidStopAsync()');
    expect(generateSolidProject(entry, out)).toEqual(report);
    expect(readFileSync(component, 'utf8')).toBe(button);
  });

  it('leaves mutable locals, named helpers, shorthand and forward captures to HSC', () => {
    writeFileSync(component, button.replace('  onMount(async () => {', `
      let serial = 0;
      function advance() { return ++serial; }
      const read = () => ({ serial, advance, later });
      const later = () => serial++;
      onMount(async () => {
        const request = advance();
        read().later();
        if (request === serial) return;`));
    generateSolidProject(entry, out);
    const code = readFileSync(join(out, 'app/Choice.ts'), 'utf8');
    expect(code).toContain('let serial = 0;');
    expect(code).toContain('function advance() { return ++serial; }');
    expect(code).toContain('() => ({ serial, advance, later })');
    expect(code).toContain('const later = () => serial++;');
    expect(code).not.toMatch(/\.value\b|hsIncrement|hsSharedCell/);
  });

  it('separates a self reference and isolates the remaining module and async captures', () => {
    writeFileSync(component, button + `
      let shared = 0;
      export function counter() {
        let local = 0;
        const again = (left: number) => left > 0 ? again(left - 1) : shared++ + local++;
        async function refresh() {
          let received;
          received = await fetch('pkg:/feed.json');
          return [1].filter(() => received.ok);
        }
        return { again, refresh };
      }`);
    generateSolidProject(entry, out);
    const code = readFileSync(join(out, 'app/Choice.ts'), 'utf8');
    expect(code).toContain('hsSharedCell("hsExport_Choice_shared", "double", 0)');
    expect(code).toContain('hsIncrement(shared, 1, false)');
    expect(code).toContain('let local = 0;');
    expect(code).toMatch(/let again: any;\s+again = \(left\) =>/);
    expect(code).toContain('const refresh = async () =>');
    expect(code).toContain('received.value = await hsFetch');
    expect(code).toContain('() => received.value.ok');
  });

  it('initializes only the forward captures crossing an async boundary', () => {
    writeFileSync(component, button + `
      export function deferred({ initial: count }) {
        const fire = async () => { await Promise.resolve(1); return later() + read() + shared(); };
        const sync = () => shared();
        const later = () => count;
        const { read } = handlers();
        const shared = () => count;
        return fire();
      }`);
    generateSolidProject(entry, out);
    const code = readFileSync(join(out, 'app/Choice.ts'), 'utf8');
    expect(code).toMatch(/const later = \{ value: undefined \}, read = \{ value: undefined \};\s+const fire = async/);
    expect(code).toContain('hsInvoke<any>(later.value, [])');
    expect(code).toContain('later.value = () => count;');
    expect(code).toContain('const shared = () => count;');
    expect(code).toMatch(/read.value = hsSource\d+\["read"\];/);
  });

  it('retains numeric types for updates in nested helpers after SDK type erasure', () => {
    writeFileSync(component, button + `
      export function sequence(n: number, input: CounterInput, key: number) {
        let value: number = input.value;
        function bump() { return ++n + value--; }
        function another(key: number) { return ++key; }
        return { bump, another, key };
      }`);
    generateSolidProject(entry, out);
    const code = readFileSync(join(out, 'app/Choice.ts'), 'utf8');
    expect(code).toContain('function sequence(n: number, input, key)');
    expect(code).toContain('function another(key: number)');
    expect(code).toContain('let value: number = input.value;');
    expect(code).toContain('return ++n + value--;');
  });

  it('keeps cache misses conditional and emits a single tail for successive awaits', () => {
    const cached = button.replace('if (props.focused) {', `
      const first = props.focused ? 1 : await fetch('pkg:/first');
      const second = first ? await fetch('pkg:/second') : 2;
      if (second) {`);
    writeFileSync(component, cached);
    generateSolidProject(entry, out);
    const code = readFileSync(join(out, 'app/Choice.ts'), 'utf8');
    expect(code.match(/Finished/g)).toHaveLength(1);
    expect(code.match(/hsFetch\(/g)).toHaveLength(3);
    expect(code).toMatch(/focused[^?]+\? 1 : await hsFetch\(["']pkg:\/first/);
    expect(code).toMatch(/first \? await hsFetch\(["']pkg:\/second["']\) : 2/);
  });

  it('uses the HSC promise queue for ordinary reactions and leaves synchronous anchors alone', () => {
    const sync = button.replace(/onMount\(async[\s\S]*?\n  \}\);/, 'onMount(() => setTitle("Ready"));');
    writeFileSync(component, sync);
    const report = generateSolidProject(entry, out);
    expect(report.requires).not.toContain('hosanna:async');
    expect(report.transpileOptions).toEqual({});
    expect(readFileSync(join(out, 'Choice.xml'), 'utf8')).not.toContain('Async');
    writeFileSync(component, sync + `
      const task = new Promise(resolve => resolve(1));
      task.then(value => Promise.resolve(value)).catch(reason => console.log(reason));
    `);
    expect(generateSolidProject(entry, out).requires).toContain('hosanna:async');
    const code = readFileSync(join(out, 'app/Choice.ts'), 'utf8');
    expect(code).toContain('new Promise(');
    expect(code).toContain('task.then(value => Promise.resolve(value)).catch(');
  });

  it('keeps lazy page producers and distinct symbols in sibling async blocks', () => {
    writeFileSync(component, button + `
      export async function* pages(limit: number) {
        for (let i = 0; i < limit; i++) {
          const row = await Promise.resolve(i);
          yield { row };
        }
      }
      export async function choose(useFirst: boolean) {
        if (useFirst) { const data = await Promise.resolve(1); return { data }; }
        const data = await Promise.resolve(2);
        return { data };
      }
    `);
    generateSolidProject(entry, out);
    const code = readFileSync(join(out, 'app/Choice.ts'), 'utf8');
    expect(code).toMatch(/async function\* pages\(limit\)/);
    expect(code).toMatch(/while \(i < limit\)[\s\S]*await Promise.resolve\(i\)[\s\S]*yield \{ row \};[\s\S]*i\+\+/);
    expect(code).toMatch(/const data = await Promise.resolve\(1\);\s*return \{ data \}/);
    expect(code).toMatch(/const (\w+_data) = await Promise.resolve\(2\);\s*return \{ data: \1 \}/);
  });

  it.each(['Choice.xml', 'entry.ts', 'solid-project.json'])('preflights %s before replacing any files', file => {
    const original = '{"metadata": {"generatedBy": "hst generate:solid"}}';
    writeFileSync(join(out, file), original);
    expect(() => generateSolidProject(entry, out)).toThrow('Refusing to replace ungenerated file');
    expect(existsSync(join(out, 'app'))).toBe(false);
    expect(readFileSync(join(out, file), 'utf8')).toBe(original);
  });

  it('refuses ambiguous anchors when component names differ only in case', () => {
    writeFileSync(join(source, 'other.tsx'), button.replace("'Choice'", "'choice'"));
    writeFileSync(entry, "import './Choice'; import './other';");
    expect(() => generateSolidProject(entry, out)).toThrow('Duplicate Solid output');
    expect(existsSync(join(out, 'app'))).toBe(false);
  });

  it('rejects symlinks escaping the input and output trees', () => {
    const outside = join(directory, 'outside.ts');
    writeFileSync(outside, 'export const other = 5;');
    symlinkSync(outside, join(source, 'link.ts'));
    writeFileSync(entry, "import './Choice'; import './link';");
    expect(() => generateSolidProject(entry, out)).toThrow('outside source directory');
    writeFileSync(entry, "import './Choice';");
    symlinkSync(source, join(out, 'app'), 'junction');
    expect(() => generateSolidProject(entry, out)).toThrow('Expected a Solid output directory');
    expect(readFileSync(component, 'utf8')).toBe(button);
  });
});
