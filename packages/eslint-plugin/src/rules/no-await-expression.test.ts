import { describe, expect, it } from 'vitest';
import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from './no-await-expression';
import { wrapRuleWithHsDisable } from '../utils/hs-disable';

function lint(code: string, enableAsyncAwait?: boolean) {
  const options = enableAsyncAwait === undefined ? [] : [{ enableAsyncAwait }];
  return new Linter().verify(code, [{
    files: ['**/*.ts'],
    languageOptions: { parser },
    plugins: { hosanna: { rules: { 'no-await-expression': wrapRuleWithHsDisable(rule, 'no-await-expression') } } },
    rules: { 'hosanna/no-await-expression': ['error', ...options] },
  }], { filename: 'example.ts' });
}

describe('no-await-expression', () => {
  it.each([
    'const result = Promise.resolve(42);',
    'function regularFunction() { return 42; }',
    'const data = fetchData();',
    'someAsyncFunction().then(result => console.log(result));',
    'async function allowedAsyncFunction() { return 42; }',
  ])('allows code without await by default: %s', code => {
    expect(lint(code)).toEqual([]);
  });

  it.each([
    'const result = await Promise.resolve(42);',
    'async function example() { const data = await fetchData(); return data; }',
    'const [a, b] = await Promise.all([promise1, promise2]);',
    'try { const result = await someOperation(); } catch (error) { report(error); }',
    'const load = async () => await read();',
    'async function load() { for await (const item of items) use(item); }',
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
    ['const load = async () => ready && await read();', 'conditional'],
    ['const load = async () => ready ? await read() : 0;', 'conditional'],
    ['const load = async () => obj?.use(await read());', 'conditional'],
    ['async function load() { if (await ready()) use(); }', 'position'],
    ['async function load() { const a = 1, b = await read(); }', 'position'],
    ['async function load() { (await read()).use(); }', 'position'],
    ['async function load() { use(...args, await read()); }', 'position'],
    ['async function load() { for (const x of xs) { use(await x); } }', 'loop'],
    ['const load = async () => { for await (const x of xs) { use(x); } };', 'loop'],
    ['const load = async () => { while (ready) { await read(); } };', 'loop'],
    ['async function load() { switch (value) { default: await read(); } }', 'switch'],
    ['const load = async () => { try { await read(); } finally { cleanup(); } };', 'finally'],
    ['async function load() { try { read(); } finally { await cleanup(); } }', 'finally'],
    ['onMount(async function () { return await read(); });', 'expression', 'async'],
    ['class Client { static async load() { return await read(); } }', 'static', 'load'],
    ['const load = async (...items) => await read(items);', 'parameter', '...items'],
    ['const load = async ({ id }) => await read(id);', 'parameter', '{ id }'],
    ['async function load() { const [a] = await read(); }', 'binding', '[a]'],
    ['async function load(value: roLongInteger) { return await read(value); }', 'long', 'value: roLongInteger'],
    ['async function load(__hsStep) { return await read(); }', 'name', '__hsStep'],
    ['async function load() { if (ready) { var item = 1; } return await item; }', 'nestedVar', 'item'],
  ])('pinpoints unsupported syntax: %s', (code, messageId, token = 'await') => {
    const column = code.indexOf(token) + 1;
    expect(lint(code, true)).toMatchObject([{ messageId, line: 1, column, endColumn: column + token.length }]);
  });

  it.each([
    ['const load = async () => ready && await read();', /HS-1150.*if\/else/],
    ['const load = async () => 1 + await read();', /HS-1150.*const value = await/],
    ['const load = async () => { while (ready) { await read(); } };', /HS-1151.*promise chain/],
    ['const load = async () => { switch (value) { default: await read(); } };', /HS-1152.*if\/else/],
    ['const load = async () => { try { await read(); } finally { cleanup(); } };', /HS-1153.*\.finally/],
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
