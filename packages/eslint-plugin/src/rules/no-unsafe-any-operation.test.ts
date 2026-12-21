import type { Rule } from 'eslint';
import { describe, expect, it } from 'vitest';
import { lintLifecycleRule as lint } from '../__test__/lifecycle-rule-linter';
import pluginModule from '../index';

const name = 'no-unsafe-any-operation';
const plugin = pluginModule as {
  rules: Record<string, Rule.RuleModule>;
  configs: { strict: { rules: Record<string, string> } };
};
const rule = plugin.rules[name];

describe(name, () => {
  it('requires type information and is enabled as an error in strict', () => {
    expect(plugin.configs.strict.rules['@hosanna-eslint/' + name]).toBe('error');
    expect(lint(rule, 'function f(x: any) { x.update(); }', false)).toEqual([]);
  });

  it.each([
    `interface User { update(): void }
     function typed(u: User) { u.update(); }
     function f(x: any) {
       const stored = { x };
       const u: User = x;
       typed(x);
       u.update();
       (x as User).update();
       if (typeof x === 'string') x.toUpperCase();
       if (Array.isArray(x)) x.push(2);
       return stored;
     }`,
    'function f(x: any) {\n// hs:disable-next-line HS-1163\nx.update();\n}',
    'function f(x: any) {\n// hs:disable-next-line no-unsafe-any-operation\nx[0];\n}',
    'function f(x: any) { const { name }: { name: string } = x; return name; }',
    'function f({ name }: { name: string }) { return name; }',
    'function f() { missing.update(); }',
    'const first = 1;\n// hs:exclude-from-platform roku\nfunction web(raw: any) {\nreturn raw.read();\n}',
  ])('permits typed operations and explicit overrides in %s', code => {
    expect(lint(rule, code)).toEqual([]);
  });

  it.each([
    'function f(user: any) { user.update(); }',
    'function f(user) { user?.children[0].go(); }',
    'function f(user: any) { const a = user; a[0] = 1; }',
    'function f(user: any) { const a: string = user.name; }',
    'function f(user: any) { (user.name as string).trim(); }',
    'function id<T>(a: T) { return a; } function f(x: any) { id(x)(); }',
    'function f(x: { cb: any }) { x.cb(); }',
    'function f(x: any, a: string[]) { return a[x]; }',
    'function f(x: any) { return new x(); }',
    'function f(x: any) { return 2 + x; }',
    'function f(x: any) { x *= 2; }',
    'function f(x: any) { x++; }',
    'function f(x: any) { return [...x]; }',
    'function f(x: any) { for (const item of x) {} }',
    'function f(x: any) { const { name } = x; }',
    'function f({ name }: any) { return name; }',
    'type Raw = any; function f(x: Raw) { const { name }: Raw = x; return name; }',
    'function f(x: any) { return { [x]: 1 }; }',
    'function f(x: any) { (x.user satisfies any).update(); }',
    "function f(x: any, other: any) { if (typeof x === 'string') { x.trim(); x = other; x.trim(); } }",
  ])('reports a single unsafe operation in %s', code => {
    expect(lint(rule, code)).toMatchObject([{ messageId: 'unsafeOperation', message: expect.stringContaining('HS-1163') }]);
  });
});
