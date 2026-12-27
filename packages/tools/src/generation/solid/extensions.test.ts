import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import * as ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChangeType, generateAll, handleFileChange } from '../generation-utils';

const core = '@tantawowa/hosanna-solid';
const meter = '@example/meter';
const original = 'export const Counter = () => <group />;';
const screen = `import { Meter as Bar, useElapsed as clock, type MeterProps } from '@example/meter';
export function Counter(props: Pick<MeterProps, 'count'>) {
  const seconds = clock();
  return <Bar count={props.count} seconds={seconds()} />;
}`;

describe('installed Solid extensions', () => {
  let project: string;
  let entry: string;
  let output: string;
  let pkg: string;
  const configure = (extensions?: unknown) => writeFileSync(join(project, 'hosanna.json'),
    JSON.stringify({ 'solid-entry': 'solid/Counter.tsx', 'solid-extensions': extensions }));
  const generate = () => generateAll(join(project, 'src'), output);
  const runtime = (module: string) => readFileSync(join(output, 'runtime/solid/' + module + '.ts'), 'utf8');
  const install = (name: string, config: object) => {
    const dir = join(project, 'node_modules', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, types: './index.tsx', hosannaSolid: config }));
    writeFileSync(join(dir, 'index.tsx'), 'export const Meter = () => <group />;');
  };

  beforeEach(() => {
    project = mkdtempSync(join(process.cwd(), '.solid-extensions-'));
    entry = join(project, 'solid/Counter.tsx');
    output = join(project, 'src-generated');
    pkg = join(project, 'node_modules', meter);
    mkdirSync(join(project, 'src/hosanna-solid'), { recursive: true });
    mkdirSync(join(project, 'solid'));
    // Only copy the extension's public inputs. Its own SDK dependencies must not
    // shadow the app's Roku types, even when all packages are installed locally.
    cpSync(join(process.cwd(), '../solid'), join(project, 'node_modules', core), {
      recursive: true, filter: file => basename(file) !== 'node_modules',
    });
    const bindings = JSON.parse(readFileSync(join(project, 'node_modules', core, 'package.json'), 'utf8')).hosannaSolid.bindings;
    for (const module of new Set((Object.values(bindings) as string[]).map(target => target.split('#')[0]))) {
      const file = module.replace('@hs-src/', 'src/') + '.ts';
      symlinkSync(join(process.cwd(), '../..', file), join(project, file));
    }
    cpSync(join(process.cwd(), '__tests__/solid-extension'), pkg, { recursive: true });
    configure([core, meter]);
    writeFileSync(entry, screen);
  });
  afterEach(() => rmSync(project, { recursive: true, force: true }));

  // Three complete SDK typechecks in one test, including a cold start.
  it('lowers the same installed TSX that the app checks, then restores the original generated app', { timeout: 20_000 }, () => {
    configure();
    writeFileSync(entry, original);
    generate();
    const before = runtime('Counter');
    configure([meter, core]);
    writeFileSync(entry, screen);
    generate();
    const module = 'extensions/@example/meter/index';
    expect(runtime('Counter')).toContain('from "./' + module + '"');
    expect(runtime('Counter')).toContain('hsView(Bar');
    expect(runtime('Counter')).toContain('hsInvoke<() => number>(clock, [])');
    const implementation = runtime(module);
    expect(implementation).toContain('from "@hs-src/hosanna-solid/host"');
    expect(implementation).toContain('setTimer: (callback: () => void, ms: number, repeat: boolean) => number;');
    expect(implementation).toContain('clearTimeout: (id: number) => void;');
    expect(implementation).toContain('onCleanup(');
    expect(implementation).toContain('hsRead<number>(props, "seconds")');
    expect(implementation).not.toContain('@roku-sdk/');
    const manifest = readFileSync(join(output, 'solid/solid-project.json'), 'utf8');
    expect(manifest).toContain(module + '.tsx');
    expect(manifest).not.toContain(project);
    configure();
    writeFileSync(entry, original);
    rmSync(join(project, 'node_modules'), { recursive: true });
    generate();
    expect(runtime('Counter')).toBe(before);
    expect(existsSync(join(output, 'runtime/solid/' + module + '.ts'))).toBe(false);
    expect(existsSync(join(output, 'types/solid/' + module + '.d.ts'))).toBe(false);
  });

  it('checks and links hosted app, screen and timer hooks through the installed package', () => {
    configure([core]);
    const source = `import { Application, Screen, NavController, useApp, useScreen, useTimer, useService,
      onAppear, onDisappear, onSuspend, onResume, type ScreenHandle } from '@tantawowa/hosanna-solid';
    function Page() {
      const app = useApp();
      const screen: ScreenHandle = useScreen();
      const log = useService<{ write(message: string): void }>('log');
      const timer = useTimer();
      onAppear(() => log.write('shown'));
      onDisappear(() => log.write('hidden'));
      onSuspend(() => log.write('suspended'));
      onResume(() => log.write('resumed'));
      const id = timer.setInterval(() => log.write(screen.id), 1000);
      screen.onKey((key, pressed) => {
        if (!pressed || key !== 'back') return false;
        timer.clearInterval(id);
        screen.dismiss({ animated: false });
        return true;
      });
      return <label text={app.launchArgs.contentId ?? screen.id} />;
    }
    export function Counter() {
      return <Application><Screen id="home"><NavController screen={Page} /></Screen></Application>;
    }`;
    writeFileSync(entry, source);
    generate();
    const generated = runtime('Counter');
    expect(generated).toContain('from "@hs-src/hosanna-solid/lifecycle"');
    expect(generated).toContain('hsView(Application');
    expect(generated).toContain('hsView(Screen');
    expect(generated).toContain('hsView(NavController');
    expect(generated).toMatch(/hsInvoke<\{\s*setInterval: [^;]+;\s*clearInterval: \(id: number\) => void;\s*\}>\(useTimer, \[\]\)/);
    writeFileSync(entry, source.replace('1000', "'soon'"));
    expect(generate).toThrow(/Counter\.tsx:.*TS2345.*number/);
  }, 20_000);

  it('keeps the receiver type when a screen updates an installed service', () => {
    configure([core]);
    const source = `import { useService } from '@tantawowa/hosanna-solid';
      export function Counter() {
        const history = useService<{ closed: number }>('history');
        history.closed = history.closed + 1;
        return <label text={String(history.closed)} />;
      }`;
    writeFileSync(entry, source);
    generate();
    const generated = runtime('Counter');
    expect(generated).toMatch(/hsInvoke<\{\s*closed: number;\s*\}>\(useService,/);
    expect(generated).toContain('history.closed = history.closed + 1;');
    writeFileSync(entry, source.replace('closed + 1', "closed + '1'"));
    expect(generate).toThrow(/Counter\.tsx:.*TS2322/);
  });

  it('reports bad props in the original app before writing anything', () => {
    writeFileSync(entry, screen.replace('seconds={seconds()}', 'seconds="bad"'));
    expect(generate).toThrow(/Counter\.tsx:4:.*TS2322.*number/);
    expect(existsSync(output)).toBe(false);
  });

  it('links hosted focus and native dialog hooks alongside SDK controls', { timeout: 20_000 }, () => {
    configure([core]);
    const source = `import { onPress, useFocusable } from '@roku-sdk/navigation';
import { NavController, useDialog, useFocus, useFocusManager, useFocusRestoration,
  type FocusId } from '@tantawowa/hosanna-solid';
function Home() {
  const focus = useFocusManager();
  const dialog = useDialog();
  const previous = useFocusRestoration('play');
  const menu: FocusId = {};
  const play = useFocus({ focusId: 'play', onKey: {
    OK: onPress(() => dialog.open({ title: 'Play?', buttons: ['Play', 'Cancel'],
      onClose: index => { if (index === 0) play.requestFocus(); } })),
    right: onPress(() => { previous.save(); focus.requestFocus(menu); }),
  } });
  useFocusable({ focusId: menu, onKey: { left: onPress(() => previous.restore()) } });
  return <label text={play.isFocused() ? 'Play' : dialog.isOpen() ? 'Confirm' : 'Menu'} />;
}
export function Counter() { return <NavController screen={Home} />; }`;
    writeFileSync(entry, source);
    generate();
    const code = runtime('Counter');
    expect(code).toContain('from "@hs-src/hosanna-solid/dialog"');
    expect(code).toContain('from "@hs-src/hosanna-solid/navigation"');
    expect(code).toMatch(/hsInvoke<\{\s*save: \(\) => boolean;\s*restore: \(\) => boolean;\s*\}>\(useFocusRestoration, \[/);
    expect(code).toContain('focus["requestFocus"](menu)');
    expect(code).toContain('dialog["open"](');
    writeFileSync(entry, source.replace('focus.requestFocus(menu)', 'focus.requestFocus(3)'));
    expect(generate).toThrow(/Counter\.tsx:.*TS2345.*FocusId/);
  });

  it('checks the current generated Task enum and typed resource before writing a hosted screen', { timeout: 15_000 }, () => {
    const handler = join(project, 'src/Movies.ts');
    const movies = `@commandCategory('Movies') export class MoviesHandler {
      @command('LoadMovies') load() {}
    }`;
    writeFileSync(handler, movies);
    const component = `import { Movies as Tasks } from '@hs-generated-async/AsyncManagerCommands';
      import { useTask, useCommand, createTaskResource as request } from '@tantawowa/hosanna-solid';
      export function Counter() {
        const Commands = { LoadMovies: useCommand<string, string[]>(Tasks.LoadMovies, 'movies') };
        const [titles, controls] = request(() => 'recent', Commands.LoadMovies);
        const [direct] = request<string, string[]>(() => 'top', Tasks.LoadMovies, 'movies');
        const title: string | undefined = titles()?.[0];
        const start = useTask('movies');
        const refresh = () => {
          const job = start<string[]>(Tasks.LoadMovies, 'all');
          job.promise.then(() => controls.refetch());
          job.cancel();
        };
        return <label text={titles.loading ? 'Wait' : titles.error ? 'Retry' : title ?? direct.latest?.[0]} />;
      }`;
    writeFileSync(entry, component);
    generate();
    const generated = runtime('Counter');
    expect(generated).toContain('@hs-generated-async/AsyncManagerCommands');
    expect(generated).toContain('Tasks.LoadMovies');
    expect(generated).toContain('@hs-src/hosanna-solid/tasks');
    expect(generated).toContain('hsResourceField(titles, "loading")');
    expect(generated).toContain('hsResourceField(titles, "error")');
    expect(generated).toContain('hsResourceField(direct, "latest")');
    expect(generated).toMatch(/const \[titles, controls\] = hsInvoke<\[\s*\(\) => string\[\] \| undefined,\s*\{\s*refetch: \(\) => void;/);
    expect(generated).toContain('controls["refetch"]()');
    expect(generated).toContain('job["cancel"]()');
    writeFileSync(entry, component.replace('title: string', 'title: number'));
    expect(generate).toThrow(/Counter\.tsx:.*TS2322[\s\S]*string/);
    writeFileSync(entry, component.replace("() => 'recent'", '() => 123'));
    expect(generate).toThrow(/Counter\.tsx:.*TS2769[\s\S]*Type 'number' is not assignable/);
    writeFileSync(entry, component);
    writeFileSync(handler, movies.replace('LoadMovies', 'Deleted'));
    expect(generate).toThrow(/Counter\.tsx:.*LoadMovies/);
    expect(runtime('Counter')).toBe(generated);
    const watch = (file: string) => handleFileChange(file, ChangeType.Change, join(project, 'src'), { generatedFolder: output });
    watch(handler);
    writeFileSync(entry, component.replaceAll('LoadMovies', 'Deleted'));
    watch(entry);
    expect(runtime('Counter')).toContain('Tasks.Deleted');
  });

  it('keeps the Task registry and unrelated generated modules private', () => {
    writeFileSync(entry, "import { Secret } from '@hs-generated-async/AsyncManager-generated-map';\n" + screen);
    expect(generate).toThrow(/Unsupported Solid import @hs-generated-async/);
    writeFileSync(entry, screen);
    const extension = join(pkg, 'index.tsx');
    writeFileSync(extension, "import { Movies } from '@hs-generated-async/AsyncManagerCommands';\n" + readFileSync(extension, 'utf8'));
    expect(generate).toThrow(/Unsupported Solid import @hs-generated-async/);
    configure();
    writeFileSync(entry, "import { Movies } from '@hs-generated-async/AsyncManagerCommands';\n" + original);
    expect(generate).toThrow(/Unsupported Solid import @hs-generated-async/);
  });

  it('drops the generated host struct when setup unlinks the last Solid entry', () => {
    const host = join(project, 'src/hosanna-solid/SolidScreen.ts');
    if (!existsSync(host)) symlinkSync(join(process.cwd(), '../../src/hosanna-solid/SolidScreen.ts'), host);
    generate();
    const struct = 'hosanna-solid/SolidScreen-generated-struct';
    const files = [join(output, 'runtime', struct + '.ts'), join(output, 'types', struct + '.d.ts'),
      join(output, 'types', struct + '.d.ts.map')];
    for (const file of files) expect(existsSync(file), file).toBe(true);
    const keep = join(output, 'runtime/hosanna-solid/custom.ts');
    writeFileSync(keep, 'export const keep = true;');
    rmSync(join(project, 'hosanna.json'));
    rmSync(join(project, 'src/hosanna-solid'), { recursive: true });
    generate();
    for (const file of files) expect(existsSync(file), file).toBe(false);
    expect(existsSync(keep)).toBe(true);
  });

  it('preserves handwritten output and linked folders when disabling Solid', () => {
    generate();
    const folder = join(output, 'runtime/hosanna-solid');
    mkdirSync(folder, { recursive: true });
    const authored = join(folder, 'SolidScreen-generated-struct.ts');
    writeFileSync(authored, 'export const keep = true;');
    const external = join(project, 'SolidScreen-generated-struct.d.ts');
    writeFileSync(external, '/* AUTO-GENERATED TYPES ONLY for editor UX */');
    symlinkSync(project, join(output, 'types/hosanna-solid'), 'dir');
    rmSync(join(project, 'hosanna.json'));
    generate();
    expect(existsSync(authored)).toBe(true);
    expect(existsSync(external)).toBe(true);
  });

  it('keeps public prop types on the non-JSX host side of the generated boundary', () => {
    generate();
    const caller = join(project, 'src/caller.ts');
    writeFileSync(caller, `import { Counter } from '@hs-generated/solid/Counter';
      Counter({ count: 1 });
      Counter({ count: 'wrong' });`);
    const program = ts.createProgram([caller], {
      strict: true, noEmit: true, types: [], skipLibCheck: true,
      module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
      paths: { '@hs-generated/*': [join(output, 'types/*')] },
    });
    expect(program.getSemanticDiagnostics().map(d => d.code)).toEqual([2322]);
  });

  it('binds typed collection rows, reactive cell props and selection to the installed SDK', { timeout: 20_000 }, () => {
    configure([core]);
    const app = `import { CollectionView, Shelf, Grid, useCollection, type CollectionCellProps } from '@tantawowa/hosanna-solid';
import { createSignal } from '@roku-sdk/solid';
type Place = { id: string; title: string };
function Tile(props: CollectionCellProps<Place>) {
  return <label width={props.width} text={props.focused() ? props.item.title : props.rowId} />;
}
export function Counter() {
  const [items, replace] = createSignal<Place[]>([{ id: 'a', title: 'Coast' }]);
  const list = useCollection<Place>();
  return <group>
    <label text={list.selected()?.item.title ?? list.focused()?.item.title ?? 'Empty'} />
    <CollectionView id="library" controller={list} width={1600} height={800}
      onItemSelected={entry => replace([{ id: entry.item.id, title: entry.item.title + '!' }])}>
      <Shelf id="recent" items={items()} cell={Tile} cellSize={[360, 160]} />
      <Grid id="all" items={items()} cell={Tile} cellSize={[360, 160]} columns={4} />
    </CollectionView>
  </group>;
}`;
    writeFileSync(entry, app);
    generate();
    const code = runtime('Counter');
    expect(code).toContain('from "@hs-src/hosanna-solid/collections"');
    expect(code).toContain('hsView(CollectionView');
    expect(code).toContain('hsView(Shelf');
    expect(code).toContain('hsView(Grid');
    expect(code).toMatch(/hsRead<\{\s*id: string;\s*title: string;\s*\}>\(props, "item"\).title/);
    expect(code).toMatch(/entry: \{\s*item: \{\s*id: string;\s*title: string;/);
    expect(code).toMatch(/function Tile\(props: \{\s*focused: \(\) => boolean;/);
    expect(code).toContain('list["selected"]()');
    expect(code).toContain('list["focused"]()');
    writeFileSync(entry, app.replace('columns={4}', 'columns="four"'));
    expect(generate).toThrow(/Counter\.tsx:.*TS2322.*number/);
  });

  it('rejects a nested package that would check against a different copy than the runtime', () => {
    cpSync(pkg, join(project, 'solid/node_modules', meter), { recursive: true });
    expect(generate).toThrow(/Counter\.tsx:1:.*@example\/meter.*different copy/);
  });

  it('diagnoses a stale SDK with a missing binding before compiling the app', () => {
    const host = join(project, 'src/hosanna-solid/host.ts');
    rmSync(host);
    writeFileSync(host, 'export function currentSolidHost() {}');
    expect(generate).toThrow(/useService.*host.*matching framework/);
  });

  it('includes extension-local modules and rejects undeclared dependencies', () => {
    writeFileSync(join(pkg, 'clock.ts'), 'export const period = 1000;');
    const file = join(pkg, 'index.tsx');
    writeFileSync(file, "import { period } from './clock';\n" + readFileSync(file, 'utf8').replace('1000', 'period'));
    generate();
    expect(runtime('extensions/@example/meter/clock')).toContain('period = 1000');
    const packageFile = join(pkg, 'package.json');
    const manifest = JSON.parse(readFileSync(packageFile, 'utf8'));
    delete manifest.hosannaSolid.requires;
    writeFileSync(packageFile, JSON.stringify(manifest));
    expect(generate).toThrow(/@example\/meter.*declare.*@tantawowa\/hosanna-solid/);
  });

  it('validates imports before type erasure even inside the installed extension', () => {
    const file = join(pkg, 'index.tsx');
    writeFileSync(file, "import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';\n" + readFileSync(file, 'utf8'));
    expect(generate).toThrow(/index\.tsx:1:.*Unsupported Solid import @hs-src/);
  });

  it('keeps relative imports inside the installed package, including symlinks', () => {
    const file = join(pkg, 'index.tsx');
    writeFileSync(join(project, 'outside.ts'), 'export const time = 1000;');
    symlinkSync(join(project, 'outside.ts'), join(pkg, 'clock.ts'));
    writeFileSync(file, "import { time } from './clock';\n" + readFileSync(file, 'utf8').replace('1000', 'time'));
    expect(generate).toThrow(/outside.*@example\/meter/);
  });

  it.each([
    [true, /solid-extensions.*array/],
    [['../meter'], /solid-extensions.*package/],
    [[core], /Unsupported Solid import @example\/meter.*solid-extensions/],
    [[meter], /@example\/meter.*requires.*@tantawowa\/hosanna-solid/],
    [[meter, core, core], /Duplicate.*@tantawowa\/hosanna-solid/],
    [[core, meter, 'absent-clock'], /absent-clock.*install/i],
  ])('rejects invalid registrations (%#)', (extensions, message) => {
    configure(extensions);
    expect(generate).toThrow(message as RegExp);
    expect(existsSync(output)).toBe(false);
  });

  it('rejects competing bindings and disallows third-party access to private framework modules', () => {
    configure([core, meter, 'other-meter']);
    install('other-meter', { bindings: { Meter: './index.tsx' } });
    expect(generate).toThrow(/Meter.*@example\/meter.*other-meter/);
    install('other-meter', { bindings: { Other: '@hs-src/hosanna-solid/host' } });
    expect(generate).toThrow(/other-meter.*Other.*index\.tsx/);
  });

  it('does not silently link a value missing from the package binding list', () => {
    writeFileSync(entry, "import { Missing } from '@example/meter';\n" + screen);
    expect(generate).toThrow(/Counter\.tsx:1:.*@example\/meter.*Missing/);
  });

  it('resolves a named extension alias before applying SDK-specific call transforms', () => {
    writeFileSync(entry, screen.replaceAll('clock', 'createResource'));
    generate();
    expect(runtime('Counter')).toContain('hsInvoke<() => number>(createResource, [])');
    expect(runtime('Counter')).not.toContain('@hs-src/hosanna-solid/resources');
  });

  it('exposes screen and controller declarations without project-specific Roku globals or skipLibCheck', { timeout: 20_000 }, () => {
    const caller = join(project, 'consumer.ts');
    writeFileSync(caller, `import type { NavigationScreen, NavigationActions, TabActions, HostedApp, ScreenHandle, ScreenTimer } from '@tantawowa/hosanna-solid';
import { useApp, useScreen, useTimer } from '@tantawowa/hosanna-solid';
const app: HostedApp = useApp();
const screen: ScreenHandle = useScreen();
const timer: ScreenTimer = useTimer();
const title: string = app.launchArgs.contentId ?? screen.id;
timer.setTimeout(() => screen.dismiss(), 200);
declare const page: NavigationScreen;
declare const nav: NavigationActions;
declare const tabs: TabActions;
nav.push(page);
nav.replace(() => page());
nav.pop();
tabs.selectTab(tabs.selectedTab());
// @ts-expect-error A page factory has no required arguments.
nav.push((id: number) => page());
// @ts-expect-error Tab ids must be strings.
tabs.selectTab(1);`);
    const program = ts.createProgram([caller], {
      strict: true, noEmit: true, types: [], skipLibCheck: false, target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    });
    expect(ts.getPreEmitDiagnostics(program).map(d => d.messageText)).toEqual([]);
  });

  it('checks typed navigation factories and links tab declarations to the installed controllers', { timeout: 20_000 }, () => {
    configure([core]);
    const app = `import { NavController, Tab, TabController, useNavigation as navigate, useTabs } from '@tantawowa/hosanna-solid';
import { onPress, useFocusable } from '@roku-sdk/navigation';
function Details(props: { number: number }) {
  const nav = navigate();
  useFocusable({ onKey: { OK: onPress(() => nav.replace(() => <label text="Done" />)), back: onPress(() => nav.pop()) } });
  return <label text={String(props.number)} />;
}
function Home() {
  const nav = navigate();
  const { push: open } = nav;
  const tabs = useTabs();
  const ids: number[] = [];
  ids.push(1);
  ids.pop();
  useFocusable({ onKey: {
    OK: onPress(() => nav.push(() => <Details number={2} />)),
    left: onPress(() => open(() => <Details number={1} />)),
    right: onPress(() => tabs.selectTab('next')),
  } });
  return <label text={tabs.selectedTab().replace('next', 'second')} />;
}
export function Counter() {
  return <TabController initialTab="home">
    <Tab id="home" screen={Home} />
    <Tab id="next" screen={() => <NavController screen={Home} />} />
  </TabController>;
}`;
    writeFileSync(entry, app);
    generate();
    const code = runtime('Counter');
    expect(code).toContain('hsView(TabController');
    expect(code).toContain('SolidTab as Tab');
    expect(code).toContain('hsView(Tab,');
    expect(code).toContain('hsView(NavController');
    expect(code).toMatch(/hsInvoke<\{\s*push: \(arg0: \(\) => unknown, arg1\?: unknown\) => void;[^}]*\}>\(navigate, \[\]\)/);
    expect(code).toContain('hsInvoke<void>(open, [');
    expect(code).toMatch(/hsInvoke<\{[^}]*selectTab: \(id: string\) => void;\s*\}>\(useTabs, \[\]\)/);
    expect(code).toContain('nav["push"](');
    expect(code).toContain('nav["pop"]()');
    expect(code).toContain('nav["replace"](');
    expect(code).toContain('tabs["selectedTab"]().replace(');
    expect(code).toContain('hsAppend(ids, 1)');
    expect(code).toContain('(ids as any[]).pop()');
    writeFileSync(entry, app.replace('number={2}', 'number="two"'));
    expect(generate).toThrow(/Counter\.tsx:.*TS2322.*number/);
  });

  it('rejects a type-only implementation even when the authored screen type checks', () => {
    const file = join(pkg, 'index.tsx');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/export function useElapsed[\s\S]*?\n\}/,
      'export declare function useElapsed(): () => number;'));
    expect(generate).toThrow(/@example\/meter.*runtime.*useElapsed/);
  });
});
