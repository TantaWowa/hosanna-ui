import { describe, expect, it } from 'vitest';
import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import { join } from 'node:path';
import rule from './no-await-expression';
import noForOfOnNonArray from './no-for-of-on-non-array';
import { wrapRuleWithHsDisable } from '../utils/hs-disable';

function lint(code: string, enableAsyncAwait?: boolean, typed = false) {
  const options = enableAsyncAwait === undefined ? [] : [{ enableAsyncAwait }];
  return new Linter().verify(code, [{
    files: ['**/*.ts'],
    languageOptions: {
      parser,
      parserOptions: typed ? { projectService: true, tsconfigRootDir: join(__dirname, '../..') } : {},
    },
    plugins: { hosanna: { rules: {
      'no-await-expression': wrapRuleWithHsDisable(rule, 'no-await-expression'),
      'no-for-of-on-non-array': noForOfOnNonArray,
    } } },
    rules: {
      'hosanna/no-await-expression': ['error', ...options],
      'hosanna/no-for-of-on-non-array': 'error',
    },
  }], { filename: typed ? __filename : 'example.ts' });
}

describe('no-await-expression', () => {
  it.each([
    'const result = Promise.resolve(42);',
    'function regularFunction() { return 42; }',
    'const data = fetchData();',
    'someAsyncFunction().then(result => console.log(result));',
    'class Labels { async() { return "ok"; } }',
  ])('allows code without await by default: %s', code => {
    expect(lint(code)).toEqual([]);
  });

  it.each([
    'export async function label() { return "ok"; }',
    'class Client { public async read() { return 1; } }',
    'class Client { static async load() { return 1; } }',
    'const load = async () => 1;',
    'const load = async function () { return 1; };',
  ])('points at the async modifier without an await: %s', code => {
    const column = code.indexOf('async') + 1;
    for (const enabled of [undefined, false]) {
      expect(lint(code, enabled)).toMatchObject([{
        line: 1, column, endColumn: column + 5,
        message: expect.stringMatching(/HS-1032.*enableAsyncAwait.*return a promise explicitly/),
      }]);
    }
  });

  it.each([undefined, false])('counts only the function’s own awaits (enabled=%s)', enabled => {
    const code = `export async function outer() {
  return async () => await read();
}
class Client {
  public async load() {
    try { return await read(); }
    finally { await close(); }
  }
}`;
    expect(lint(code, enabled)).toMatchObject([
      { line: 1, column: 8, endColumn: 13, message: expect.stringMatching(/HS-1032.*promise/) },
      { line: 2, column: 22, endColumn: 27, messageId: 'awaitNotSupported' },
      { line: 6, column: 18, endColumn: 23, messageId: 'awaitNotSupported' },
      { line: 7, column: 15, endColumn: 20, messageId: 'awaitNotSupported' },
    ]);
    expect(lint(code, true)).toEqual([]);
  });

  it('checks for-await sources separately from synchronous iteration with type information', () => {
    const code = `async function* pages() { yield 1; }
async function consume(items: number[], stream: AsyncIterable<number>) {
  for await (const page of pages()) await use(page);
  for await (const item of stream) await use(item);
  for await (const item of items) await use(item);
  for (const item of items) await use(item);
  for (const item of stream) use(item);
}`;
    expect(lint(code, true, true)).toMatchObject([
      { line: 5, column: 7, endColumn: 12, message: expect.stringMatching(/HS-1151.*AsyncIterable.*for-of/) },
      { line: 7, column: 22, endColumn: 28, message: expect.stringMatching(/HS-1014.*non-array/) },
    ]);
  });

  it('ignores obsolete cleanup suppressions and honors current async codes', () => {
    const code = 'async function label() { return 1; }';
    expect(lint('// hs:disable-next-line HS-1153\n' + code)).toMatchObject([{ messageId: 'asyncDisabled' }]);
    expect(lint('// hs:disable-next-line HS-1032\n' + code)).toEqual([]);
  });

  it.each([
    'const result = await Promise.resolve(42);',
    'async function example() { const data = await fetchData(); return data; }',
    'const [a, b] = await Promise.all([promise1, promise2]);',
    'try { const result = await someOperation(); } catch (error) { report(error); }',
    'const load = async () => await read();',
    'async function load() { for await (const item of items) use(item); }',
    'async function load() { while (ready) { await read(); } }',
    'async function load() { for (;;) { await read(); break; } }',
    'async function load() { if (ready && await test()) use(); }',
    'async function load() { const [item] = await read(); }',
  ])('points at await by default or when disabled: %s', code => {
    const column = code.indexOf('await') + 1;
    for (const enabled of [undefined, false]) {
      expect(lint(code, enabled)).toMatchObject([{
        messageId: 'awaitNotSupported', column, endColumn: column + 5,
        message: expect.stringMatching(/HS-1032.*enableAsyncAwait.*\.then/),
      }]);
    }
  });

  it.each([
    'export async function label() { return "ok"; }',
    'class Client { async read() { return 1; } }',
    'const load = async () => 1;',
    'const load = async ({ id, title: name = "new" }) => await read(id, name);',
    'async function load() { const { data: items, error = "ok" } = await read(); return items; }',
    'async function load() { let [a, , b = a] = (await read())!; return [a, b]; }',
    'async function load() { const { "item": x, 1: y } = (await read()) as Data; return [x, y]; }',
    'async function load() { const [x] = (await read()) satisfies number[]; }',
    'async function load() { const [x] = <number[]>(await read()); }',
    'async function load() { if (await ready()) use(); else if (flag || await retry()) await save(); }',
    'async function load() { let x = 0; x = (await ready()) ? await read() : await retry(); return x; }',
    'const load = async () => use([flag && await read(), cached ?? await retry()], await done());',
    'const load = async () => (await test()) || (flag ? await read() : 0);',
    'class Client { async load() { try { return await read(); } finally { await close(); } } }',
    'const load = async () => { try { await read(); } catch (e) { await recover(e); } finally { await close(); } };',
    'async function load() { while (ready) { await read(); break; } }',
    'const load = async () => { for (;;) { try { await read(); continue; } finally { await close(); } } };',
    'async function load() { for (let i = 0, n = 3; i < n; i++) await read(i); }',
    'async function load() { let i = 0; for (i = 0; i < 3; i += 1) await read(i); }',
    'async function load() { for (let next = async () => await read(); ready;) await next(); }',
    'async function load() { for (const x of xs) { use(await x); } }',
    'async function load() { for (const x of await items()) { await read(x); } }',
    'async function* pages() { while (ready) yield await read(); do { yield 1; } while (ready); }',
    'const load = async () => { for await (const x of pages()) { await use(x); } };',
    `onMount(async () => {
      const res = await fetch(url);
      setContent(JSON.parse(await res.text()));
    });`,
    'const load = async (first: string, second = "!") => use(first, parse(await read()), await read(), second);',
    'const pass = async x => await use(await (read() as Promise<string>));',
    'class Client { async load() { this.target = use(await this.read()); return await this.target; } }',
    'async function load() { return await read(); } onMount(load);',
    'async function load() { const value = await read(); return value + 1; }',
    'async function load() { if (ready) { use(await read()); } else { await write(); } }',
    'const action = async () => { try { return await work(); } catch (error) { return fix(await retry(error)); } };',
    'async function load(items) { let chain = Promise.resolve(0); for (const item of items) { chain = chain.then(() => loadItem(item)); } await chain; }',
    'const action = async () => load().finally(() => cleanup());',
    'function create() { const state = { count: 1 }; const task = async () => { await read(); return state.count; }; state.count++; return task; }',
    'async function register() { for (const x of xs) { onMount(async () => use(await read(x))); } }',
    'function create() { let value = 1; const task = async value => await read(value); value = 2; return task; }',
  ])('accepts enabled syntax and workarounds: %s', code => {
    expect(lint(code, true)).toEqual([]);
  });

  it.each([
    ['await read();', 'outside'],
    ['const load = async () => 1 + await read();', 'position'],
    ['const load = async () => obj?.use(await read());', 'conditional'],
    ['async function load() { if (ready && (await read()) > 0) use(); }', 'position'],
    ['const load = async () => !await read();', 'position'],
    ['const load = async () => [...items, await read()];', 'position'],
    ['const load = async () => [1, , await read()];', 'position'],
    ['async function load() { const a = 1, b = await read(); }', 'position'],
    ['async function load() { (await read()).use(); }', 'position'],
    ['async function load() { use(...args, await read()); }', 'position'],
    ['async function load() { for await (const x of [1]) use(x); }', 'iterable'],
    ['async function load() { while (await ready()) await read(); }', 'header'],
    ['async function load() { for (let i = await read(); i < 2; i++) await read(); }', 'header'],
    ['async function load() { for (let i = 0; await ready(); i++) break; }', 'header'],
    ['async function load() { for (let i = 0; i < 2; i = await read()) await read(); }', 'header'],
    ['async function load() { do { await read(); } while (ready); }', 'loop'],
    ['async function load() { for (const key in data) await read(key); }', 'loop'],
    ['async function* pages() { for (;;) yield 1; }', 'loop', 'yield 1'],
    ['async function* pages() { while (await ready()) yield 1; }', 'position'],
    ['async function* pages() { do { yield 1; } while (await ready()); }', 'position'],
    ['async function load() { outer: while (ready) { await read(); break outer; } }', 'position'],
    ['async function load() { switch (value) { default: await read(); } }', 'switch'],
    ['async function load() { try { read(); } finally { const x = 1 + await cleanup(); } }', 'position'],
    ['async function load() { try { await read(); } finally { var localValue = 1; await close(); } }', 'nestedVar', 'localValue'],
    ['async function* pages() { yield* [1]; }', 'delegate', 'yield* [1]'],
    ['onMount(async function () { return await read(); });', 'expression', 'async'],
    ['class Client { static async load() { return await read(); } }', 'static', 'load'],
    ['const load = async (...items) => await read(items);', 'parameter', '...items'],
    ['const load = async ([id]: number[]) => await read(id);', 'parameter', '[id]: number[]'],
    ['const load = async ({ data: { id } }) => await read(id);', 'parameter', '{ id }'],
    ['async function load() { const [a] = read(); await use(a); }', 'binding', '[a]'],
    ['async function load() { const [a] = ready ? await read() : []; }', 'binding', '[a]'],
    ['async function load() { var [a] = await read(); }', 'binding', '[a]'],
    ['async function load() { const [a] = await read(), b = await read(); }', 'position'],
    ['async function load() { const [a = await read()] = await data(); }', 'bindingDefault'],
    ['async function load() { const { a = await read() } = await data(); }', 'bindingDefault'],
    ['async function load() { const { data: { id } } = await read(); }', 'pattern', '{ id }'],
    ['async function load() { const [[id]] = await read(); }', 'pattern', '[id]'],
    ['async function load() { const { ...rest } = await read(); }', 'pattern', '...rest'],
    ['async function load() { const [...rest] = await read(); }', 'pattern', '...rest'],
    ['async function load() { const { [key]: value } = await read(); }', 'pattern', '[key]: value'],
    ['async function load() { const { value: __hsItem } = await read(); }', 'name', '__hsItem'],
    ['async function load() { try { await read(); } catch ({ message }) {} }', 'caught', '{ message }'],
    ['async function load() { for (let [i] = [0]; i < 2; i++) await read(i); }', 'loopBinding', '[i]'],
    ['async function load() { for (var index = 0; index < 2; index++) await read(index); }', 'nestedVar', 'index'],
    ['async function load() { for (const { x } of xs) await read(x); }', 'loopBinding', '{ x }'],
    ['async function load(value: roLongInteger) { return await read(value); }', 'long', 'value: roLongInteger'],
    ['async function load(__hsStep) { return await read(); }', 'name', '__hsStep'],
    ['async function load() { if (ready) { var item = 1; } return await item; }', 'nestedVar', 'item'],
  ])('pinpoints unsupported syntax: %s', (code, messageId, token = 'await') => {
    const column = code.indexOf(token) + 1;
    expect(lint(code, true)).toMatchObject([{ messageId, line: 1, column, endColumn: column + token.length }]);
  });

  it.each([
    ['const load = async () => callback?.(await read());', /HS-1150.*if\/else/],
    ['const load = async () => 1 + await read();', /HS-1150.*const value = await/],
    ['const load = async () => { while (await ready()) { await read(); } };', /HS-1151.*loop body/],
    ['const load = async () => { do { await read(); } while (ready); };', /HS-1151.*promise chain/],
    ['async function load() { const { value = await read() } = await data(); }', /HS-1150.*if \(value === undefined\)/],
    ['async function load() { const [x] = read(); await use(x); }', /HS-1155.*awaited initializer/],
    ['async function load() { const [...rest] = await read(); }', /HS-1155.*temporary/],
    ['async function load() { for (const [x] of xs) await read(x); }', /HS-1155.*single identifier/],
    ['const load = async () => { switch (value) { default: await read(); } };', /HS-1152.*if\/else/],
    ['onMount(async function () { await read(); });', /HS-1154.*named module function.*onMount/],
  ] as const)('gives actionable advice for %s', (code, advice) => {
    expect(lint(code, true)).toMatchObject([{ message: expect.stringMatching(advice) }]);
  });

  it('reports a function exceeding the compiler block budget', () => {
    const code = `const load = async () => { ${'await read();'.repeat(200)} };`;
    expect(lint(code, true)).toMatchObject([{ messageId: 'complex', message: expect.stringContaining('HS-1156') }]);
  });

  it.each([
    'function create() { let count = 0; const load = async () => { await read(); return count; }; count = 1; }',
    'function create() { let count = 0; const load = async () => async () => await use(count); count++; }',
    'const load = async () => { let count = 0; const get = () => count; count++; return await use(get()); };',
  ])('identifies a reassigned capture: %s', code => {
    const messages = lint(code, true);
    expect(messages).toMatchObject([{ messageId: 'mutable', message: expect.stringMatching(/HS-1155.*state.count/) }]);
    expect(code.slice(messages[0].column - 1, messages[0].endColumn! - 1)).toBe('count');
  });
});
