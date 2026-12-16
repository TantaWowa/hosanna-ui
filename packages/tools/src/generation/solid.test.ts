import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateSolid } from './solid';

const button = `
import { defineAnchorNode, FieldType, type AnchorNodeImplementation } from '@roku-sdk/rsg-ts';
import { createEffect } from '@roku-sdk/solid';
const descriptor = {
  componentName: 'Choice', extends: 'BaseChoice' as const,
  inputFields: { key: FieldType.Array(), focused: FieldType.Boolean(false) },
  outputFields: { count: FieldType.Number() },
};
const Choice: AnchorNodeImplementation<typeof descriptor> = (props, emit) => {
  let clicks = 0;
  createEffect(() => {
    if (props.key && props.key[0] === 'OK') {
      clicks++;
      emit.count(clicks);
    }
  });
  return <group><rectangle width={300} visible={props.focused} /></group>;
};
export default defineAnchorNode(descriptor, Choice);
`;

describe('generate:solid', () => {
  let directory: string;

  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'hst-anchor-')); });
  afterEach(() => { rmSync(directory, { recursive: true, force: true }); });

  function generate(source: string) {
    const file = join(directory, 'Choice.tsx');
    writeFileSync(file, source);
    generateSolid(file, directory);
    return { ts: readFileSync(join(directory, 'anchor.ts'), 'utf8'), xml: readFileSync(join(directory, 'anchor.xml'), 'utf8') };
  }

  it('preserves the native base, binds each input once per effect and keeps the counter local to a mount', () => {
    const result = generate(button);
    expect(result.xml).toContain('<component name="Choice" extends="BaseChoice">');
    expect(result.xml).toContain('hsMountChoice(m.top)');
    expect(result.ts).not.toContain('@roku-sdk');
    expect(result.ts).toContain('solidEffect(hsTop, ["key"],');
    expect(result.ts).toContain('fields: ["focused"]');
    expect(result.ts).toMatch(/function hsMountChoice[^]*const clicks = \{ value: 0 \}/);
    expect(result.ts).toContain('clicks.value++');
    expect(result.ts).toContain('hsTop.setField("count", clicks.value)');
    expect(result.xml).toContain('hsReleaseChoice(m.top)');
    expect(result.ts).toContain('solidDispose(hsTop, ["key","focused"])');
    expect(generate(button)).toEqual(result);
  });

  it('builds the static layout without registering an effect', () => {
    const result = generate(`
      import type { AnchorNodeDescriptor } from '@roku-sdk/rsg-ts';
      import { defineAnchorNode } from '@roku-sdk/rsg-ts';
      const descriptor: AnchorNodeDescriptor = {
        componentName: 'Title', extends: 'Group', inputFields: {}, outputFields: {}
      };
      const Title = () => { return (<layoutGroup><label text="Ready" /></layoutGroup>); };
      export default defineAnchorNode(descriptor, Title);
    `);
    expect(result.ts).toContain('solidNode(hsTop, "LayoutGroup"');
    expect(result.ts).toContain('solidNode(hsTop, "Label"');
    expect(result.ts).not.toContain('solidEffect(');
    expect(result.xml).not.toContain('hsDisposeAnchor');
  });

  it.each([
    ['unrecognized tag', button.replace('rectangle', 'poster')],
    ['unknown input', button.replace('props.focused', 'props.missing')],
    ['malformed TSX', button.replace('</group>', '</label>')],
    ['unsupported API', button.replace('createEffect }', 'createEffect, createResource }')],
    ['props spread', button.replace('width={300}', '{...props}')],
  ])('reports %s at the original source location', (_, source) => {
    expect(() => generate(source)).toThrow(/Choice\.tsx\(\d+,\d+\):/);
  });

  it('leaves both files alone when one output belongs to the user', () => {
    const result = generate(button);
    writeFileSync(join(directory, 'anchor.xml'), '<component name="Mine" />');
    expect(() => generate(button.replace('300', '600'))).toThrow('Refusing to overwrite');
    expect(readFileSync(join(directory, 'anchor.ts'), 'utf8')).toEqual(result.ts);
    expect(readFileSync(join(directory, 'anchor.xml'), 'utf8')).toBe('<component name="Mine" />');
  });
});
