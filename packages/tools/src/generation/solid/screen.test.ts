import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChangeType, generateAll, watchGeneration, handleFileChange } from '../generation-utils';
import { loadEffectiveRegistry } from '../../updater/symlink-registry';

const counter = `import { createSignal } from '@roku-sdk/solid';
import { Badge } from './Badge';
export interface CounterProps { initial: number }
export function Counter(props: CounterProps) {
  const [count, setCount] = createSignal(props.initial);
  return <group><Badge value={count()} /></group>;
}`;
const badge = 'export const Badge = (props: { value: number }) => <label text={"Total " + props.value} />;';

describe('opt-in Solid screen generation', () => {
  let project: string;
  let entry: string;
  let out: string;
  function generate() {
    generateAll(join(project, 'src'), out);
  }
  beforeEach(() => {
    // Use the actual Roku SDK types in the tools package's devDependencies.
    project = mkdtempSync(join(process.cwd(), '.solid-consumer-'));
    mkdirSync(join(project, 'src'));
    mkdirSync(join(project, 'solid'));
    entry = join(project, 'solid/Counter.tsx');
    out = join(project, 'src-generated');
    writeFileSync(join(project, 'hosanna.json'), JSON.stringify({ 'solid-entry': 'solid/Counter.tsx' }));
    writeFileSync(entry, counter);
    writeFileSync(join(project, 'solid/Badge.tsx'), badge);
  });
  afterEach(() => { rmSync(project, { recursive: true, force: true }); });

  it('links only opted-in apps and regenerates typed modules without an anchor or app startup', () => {
    expect(loadEffectiveRegistry(project).extraFolders).toContain('src/hosanna-solid');
    generate();
    const runtime = join(out, 'runtime/solid/Counter.ts');
    const component = join(out, 'runtime/solid/Badge.ts');
    expect(readFileSync(runtime, 'utf8')).toContain('hsView(Badge');
    expect(readFileSync(runtime, 'utf8')).not.toMatch(/@roku-sdk|hsMount|hsSetAppScope/);
    expect(existsSync(join(out, 'runtime/solid/entry.ts'))).toBe(false);
    expect(existsSync(join(out, 'runtime/solid/Counter.xml'))).toBe(false);
    writeFileSync(join(project, 'solid/Badge.tsx'), badge.replace('Total', 'Changed'));
    generate();
    expect(readFileSync(component, 'utf8')).toContain('Changed');
  });

  it('keeps checked prop, callback and signal values after erasing SDK types', () => {
    writeFileSync(entry, `import { createContext, createResource, createSignal, useContext, type Component } from '@roku-sdk/solid';
      interface Item { title: string }
      interface Props {
        item: Item;
        load: (count: number) => Promise<string>;
        listen: (run: (item: Item, index: number) => string) => void;
      }
      const source = createContext<{ name: string; format: (name: string) => string }>();
      export const Counter: Component<Props> = props => {
        const context = useContext(source)!;
        const name = context.format(context.name);
        const [count] = createSignal(1);
        const [title] = createResource(() => props.load(count()));
        props.listen((item, index) => item.title + (index + count()));
        return <label text={name + props.item.title + title()} />;
      };`);
    generate();
    const runtime = readFileSync(join(out, 'runtime/solid/Counter.ts'), 'utf8');
    expect(runtime).toContain('hsInvoke<number>(count, [])');
    expect(runtime).toMatch(/hsRead<\{\s*title: string;\s*\}>\(props, "item"\).title/);
    expect(runtime).toMatch(/item: \{\s*title: string;\s*\}, index: number/);
    expect(runtime).toMatch(/useContext<\{\s*name: string;\s*format: \(name: string\) => string;\s*\}>\(source\)/);
    expect(runtime).not.toMatch(/@roku-sdk|\bawait\b|\bas any\b/);
    const report = JSON.parse(readFileSync(join(out, 'solid/solid-project.json'), 'utf8'));
    expect(report.transpileOptions).toEqual({});
  });

  it('preserves nullable, quoted and deliberately dynamic fields in the checked screen', () => {
    writeFileSync(entry, `interface Row { 'short-title': string; count: number | null; data: any }
      export function Counter(props: { row: Row; label?: string }) {
        const title = props.row['short-title'] + props.row.count + props.row.data.name;
        return <label text={props.label ?? title} />;
      }`);
    generate();
    const runtime = readFileSync(join(out, 'runtime/solid/Counter.ts'), 'utf8');
    expect(runtime).toContain('"short-title": string;');
    expect(runtime).toContain('count: number | null;');
    expect(runtime).toContain('data: any;');
    expect(runtime).toContain('hsRead<string | undefined>(props, "label")');
    expect(runtime).not.toContain('data: unknown');
  });

  it('allows typed resources and app timers without an anchor, global scope or standalone queue', () => {
    writeFileSync(entry, `let mounts = 0;
      export const Counter: Component<{ load: () => Promise<string> }> = props => {
        mounts++;
        const [title] = request(props.load);
        setTimeout(() => {}, 10);
        return <label text={title.loading ? "Waiting" : title()} />;
      };
      import { createResource as request, type Component } from '@roku-sdk/solid';`);
    generate();
    const runtime = readFileSync(join(out, 'runtime/solid/Counter.ts'), 'utf8');
    const report = JSON.parse(readFileSync(join(out, 'solid/solid-project.json'), 'utf8'));
    expect(runtime).toContain('createResource as request');
    expect(runtime).toContain('hsResourceField(title, "loading")');
    expect(runtime).toContain('@hs-src/hosanna-solid/host');
    expect(runtime).not.toMatch(/hsSharedCell|hsSetAppScope|hsSolidInitAsync/);
    expect(report.transpileOptions).toEqual({});
    expect(report.anchors).toEqual([]);
    expect(report.requires).toContain('hosanna:resources');
  });

  it('links typed navigation calls and focus boundaries to the hosted runtime without an anchor', () => {
    writeFileSync(entry, `import { useContext } from '@roku-sdk/solid';
      import { ScreenControllerProvider as Pages, ScreenControllerContext, RootFocusBoundary,
        FocusBoundary, useFocusActions, useFocusable, onPress } from '@roku-sdk/navigation';
      const home = {};
      const Button = () => {
        const { isFocused } = useFocusable({ focusId: home, onKey: { OK: onPress(() => {}) } });
        return <label text={isFocused() ? 'Ready' : 'Waiting'} />;
      };
      const Stack = () => {
        const screens = useContext(ScreenControllerContext);
        const root = useFocusActions();
        screens.setScreen(() => <FocusBoundary focusId={home} initialFocus={home}><Button /></FocusBoundary>);
        root.setFocus(home);
        return <group>{screens.getScreen()}</group>;
      };
      export const Counter = () => <RootFocusBoundary initialFocus={home}>
        <Pages fallback={() => <group />}><Stack /></Pages>
      </RootFocusBoundary>;`);
    generate();
    const runtime = readFileSync(join(out, 'runtime/solid/Counter.ts'), 'utf8');
    expect(runtime).toContain('ScreenControllerProvider as Pages');
    expect(runtime).toContain('@hs-src/hosanna-solid/navigation');
    expect(runtime).toContain('hsView(Pages');
    expect(runtime).toContain('hsView("RootFocusBoundary"');
    expect(runtime).not.toMatch(/@roku-sdk|hsMount|hsSetAppScope/);
  });

  it('links typed FlexGrid calls, keys and highlight components only to the hosted adapter', () => {
    writeFileSync(entry, `import { type CellRenderProps, type FlexGridConfig, createFlexGrid,
        defineFlexGrid, fixedFocusStrategy, RemoteKey } from '@roku-sdk/flex-grid';
      import { createFocusHighlightPlugin } from '@roku-sdk/flex-grid/focus-highlight';
      import { Tween } from '@roku-sdk/components';
      import type { Component } from '@roku-sdk/solid';
      const Card: Component<CellRenderProps<string>> = props => <label text={props.item ?? 'Loading'} width={props.width} />;
      const Grid = defineFlexGrid<string>();
      const config: FlexGridConfig<string> = {
        numRows: 2, numCols: 3, cellSize: [300, 200], focusId: {}, getCellComponent: () => Card,
        focus: { horizontal: { strategy: fixedFocusStrategy }, vertical: { strategy: fixedFocusStrategy } },
        handleAdditionalKeyEvents: [RemoteKey.Play],
        plugins: [createFocusHighlightPlugin({
          render: ({ width }) => <Tween targetNode={{}} field="width" targetValue={width()} duration={0.3} />
        })],
      };
      export const Counter = () => <Grid {...config} rows={[['One']]} />;
      export const Other = () => {
        const handle = createFlexGrid(config);
        handle.updateRows(0, [['One']]);
        return handle.element;
      };`);
    generate();
    const runtime = readFileSync(join(out, 'runtime/solid/Counter.ts'), 'utf8');
    expect(runtime).toContain('@hs-src/hosanna-solid/hosted-flex-grid');
    // The hosted adapter calls a generic Component. A required width prop narrows that contract.
    expect(runtime).toMatch(/render: \(\{ width \}\) =>/);
    expect(runtime).toContain('hsInvoke<number>(width, [])');
    expect(runtime).toContain('hsView("Tween"');
    expect(runtime).toContain('"play"');
    expect(runtime).toContain('createFlexGrid(config)');
    expect(runtime).not.toMatch(/@roku-sdk|hosanna-solid\/flex-grid|hsSetAppScope/);
  });

  it('enables compiled await without changing ordinary BaseApp promise timing', () => {
    writeFileSync(entry, 'export async function load() { return await Promise.resolve(3); }');
    generate();
    const report = JSON.parse(readFileSync(join(out, 'solid/solid-project.json'), 'utf8'));
    expect(report.transpileOptions).toEqual({ enableAsyncAwait: true });
  });

  it('leaves ordinary projects alone', () => {
    rmSync(join(project, 'hosanna.json'));
    expect(loadEffectiveRegistry(project).extraFolders).not.toContain('src/hosanna-solid');
    generate();
    expect(existsSync(join(out, 'runtime/solid'))).toBe(false);
    expect(existsSync(join(out, 'types/solid'))).toBe(false);
  });

  it('watches the app and screen roots even when an ancestor is hidden', async () => {
    const watcher = watchGeneration(join(project, 'src'), { generatedFolder: out });
    try {
      await once(watcher, 'ready');
      expect(Object.keys(watcher.getWatched())).toEqual(expect.arrayContaining([join(project, 'src'), join(project, 'solid')]));
    } finally {
      await watcher.close();
    }
  });

  it.each([true, '../Counter.tsx', 'solid/Counter.ts'])('rejects an invalid screen entry (%#)', value => {
    writeFileSync(join(project, 'hosanna.json'), JSON.stringify({ 'solid-entry': value }));
    expect(generate).toThrow(/solid-entry.*TSX/);
  });

  it.each([
    counter,
    counter.replace('{ createSignal }', '{ createSignal, type Component as Screen }')
      .replace('function Counter(props: CounterProps)', 'const Counter: Screen<CounterProps> = props =>'),
    counter.replace('function Counter(props: CounterProps)', 'const Counter: Screen<CounterProps> = props =>')
      + "\nimport type { Component as Screen } from '@roku-sdk/solid';",
  ])('preserves the typed props and host return type of a generated import (%#)', text => {
    writeFileSync(entry, text);
    generate();
    const declaration = readFileSync(join(out, 'types/solid/Counter.d.ts'), 'utf8');
    expect(declaration).not.toContain('@roku-sdk');
    expect(declaration).toContain('CounterProps');
    expect(declaration).toContain('Child');
    const caller = join(project, 'src/caller.ts');
    writeFileSync(join(project, 'src/properties.d.ts'), 'export type Child = { node: true } | undefined;');
    writeFileSync(caller, `import { Counter } from '@hs-generated/solid/Counter';
      declare function mount(screen: () => import('@hs-src/hosanna-solid/properties').Child): void;
      mount(() => Counter({ initial: 0 }));
      mount(() => Counter({ initial: 'bad' }));`);
    const program = ts.createProgram([caller], {
      strict: true, noEmit: true, types: [],
      paths: { '@hs-generated/*': [join(out, 'types/*')], '@hs-src/hosanna-solid/*': [join(project, 'src/*')] },
    });
    const diagnostics = program.getSemanticDiagnostics();
    expect(diagnostics.map(d => d.code)).toEqual([2322]);
    expect(diagnostics[0].file?.getLineAndCharacterOfPosition(diagnostics[0].start ?? 0).line).toBe(3);
  });

  it('regenerates a changed child in watch mode and removes obsolete output when the import or opt-in goes away', () => {
    const src = join(project, 'src');
    const child = join(project, 'solid/Badge.tsx');
    generate();
    const parent = join(out, 'runtime/solid/Counter.ts');
    utimesSync(parent, 1, 1);
    writeFileSync(child, badge.replace('Total', 'Changed'));
    handleFileChange(child, ChangeType.Change, src, { generatedFolder: out });
    expect(readFileSync(join(out, 'runtime/solid/Badge.ts'), 'utf8')).toContain('Changed');
    expect(statSync(parent).mtimeMs).toBe(1000);
    writeFileSync(entry, 'export const Counter = () => <group />;');
    generate();
    expect(existsSync(join(out, 'runtime/solid/Badge.ts'))).toBe(false);
    expect(existsSync(join(out, 'types/solid/Badge.d.ts'))).toBe(false);
    writeFileSync(join(out, 'runtime/solid/handwritten.ts'), 'export const keep = true;');
    rmSync(join(project, 'hosanna.json'));
    generate();
    expect(existsSync(join(out, 'runtime/solid/Counter.ts'))).toBe(false);
    expect(existsSync(join(out, 'types/solid/Counter.d.ts'))).toBe(false);
    expect(existsSync(join(out, 'solid/solid-project.json'))).toBe(false);
    expect(existsSync(join(out, 'runtime/solid/handwritten.ts'))).toBe(true);
  });

  it.each([
    [counter.replace('value={count()}', 'value="wrong"'), /Counter\.tsx:6:\d+.*TS2322.*number/],
    [counter.replace('createSignal(props.initial)', "createSignal<number>('bad')"), /Counter\.tsx:5:\d+.*TS2345/],
    [counter.replace('createSignal }', 'createSignal, createComputed }'), /Counter\.tsx:1:\d+.*Unsupported.*createComputed/],
    ["export const load = () => fetch('https://example.org');", /Counter\.tsx.*fetch/],
    ["import 'unavailable';\n" + counter, /Counter\.tsx:1:\d+.*Unsupported.*unavailable/],
    ["import { createPool } from '@roku-sdk/flex-grid';", /Counter\.tsx:1:\d+.*Unsupported.*createPool/],
    ["import { createBobPlugin } from '@roku-sdk/flex-grid/bob-in-the-middle';", /Counter\.tsx:1:\d+.*Unsupported.*bob-in-the-middle/],
    ["import { useModal } from '@roku-sdk/navigation';\n" + counter, /Counter\.tsx:1:\d+.*Unsupported.*navigation/],
    ["import * as sdk from '@roku-sdk/solid';\n" + counter, /Counter\.tsx:1:\d+.*named/],
    ["export default function Counter() { return <group />; }", /Counter\.tsx:1:\d+.*named/],
    ["import { Badge } from './Badge.js';", /Counter\.tsx:1:\d+.*extensionless/],
  ])('rejects invalid TSX and imports at the original location (%#)', (text, diagnostic) => {
    writeFileSync(entry, text);
    expect(generate).toThrow(diagnostic);
    expect(existsSync(join(out, 'runtime/solid'))).toBe(false);
  });
});
