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

  it('lowers reachable TSX and a suspended branch, preserving both the join and its early return', () => {
    writeFileSync(join(source, 'unused.ts'), 'throw new Error("unreachable");');
    const report = generateSolidProject(entry, out);
    expect(report.inputs).toEqual(['index.ts', 'Choice.tsx']);
    expect(report.requires).toContain('hosanna:fetch');
    expect(report.anchors).toMatchObject([{ name: 'Choice', base: 'Group', inputs: [{ name: 'focused', initial: false }] }]);
    const code = readFileSync(join(out, 'app/Choice.ts'), 'utf8');
    expect(code).toContain('hsView("label"');
    expect(code).toContain('hsAfterTry(');
    expect(code).toContain('hsFetch(');
    expect(code).not.toMatch(/\b(?:async|await)\b|@roku-sdk\//);
    expect(readFileSync(join(out, 'Choice.xml'), 'utf8')).toContain('hsStartChoice(m.top, m.global)');
    expect(generateSolidProject(entry, out)).toEqual(report);
    expect(readFileSync(component, 'utf8')).toBe(button);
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
    expect(code).toMatch(/if \([^{}]+focused[^{}]*\) \{[^{}]+\}\s*else \{[^{}]+hsFetch\(["']pkg:\/first/);
  });

  it('diagnoses unsupported async control flow instead of emitting a suspended loop as synchronous code', () => {
    writeFileSync(component, button.replace('if (props.focused)', 'while (props.focused)'));
    expect(() => generateSolidProject(entry, out)).toThrow(/Choice.tsx:\d+:\d+ Unsupported await in WhileStatement/);
    expect(existsSync(join(out, 'app'))).toBe(false);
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
