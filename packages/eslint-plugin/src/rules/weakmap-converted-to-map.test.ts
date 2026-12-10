import { describe, expect, it } from 'vitest';
import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from './weakmap-converted-to-map';
import pluginModule from '../index';

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    parser,
  },
});

const plugin = pluginModule as {
  rules: Record<string, import('eslint').Rule.RuleModule>;
  configs: { recommended: { rules: Record<string, string> } };
};

describe('weakmap-converted-to-map', () => {
  it('is exported and enabled as warn in recommended config', () => {
    expect(plugin.rules['weakmap-converted-to-map']).toBeDefined();
    expect(plugin.configs.recommended.rules['@hosanna-eslint/weakmap-converted-to-map']).toBe('warn');
  });

  it('allows Map, Set, and non-WeakMap identifiers', () => {
    ruleTester.run('weakmap-converted-to-map', rule, {
      valid: [
        `const cache = new Map<string, number>();`,
        `const seen = new Set<string>();`,
        `const obj = { WeakMap: 1, WeakSet: 2 };`,
      ],
      invalid: [],
    });
  });

  it('flags WeakMap and WeakSet usage on Roku', () => {
    ruleTester.run('weakmap-converted-to-map', rule, {
      valid: [],
      invalid: [
        {
          code: `const wm = new WeakMap<object, string>();`,
          errors: [{ messageId: 'weakCollectionConvertedToStrong', data: { name: 'WeakMap' } }],
        },
        {
          code: `const ws = new WeakSet<object>();`,
          errors: [{ messageId: 'weakCollectionConvertedToStrong', data: { name: 'WeakSet' } }],
        },
        {
          code: `let ref: WeakMap<object, number> | undefined;`,
          errors: [{ messageId: 'weakCollectionConvertedToStrong', data: { name: 'WeakMap' } }],
        },
        {
          code: `const proto = WeakMap.prototype;`,
          errors: [{ messageId: 'weakCollectionConvertedToStrong', data: { name: 'WeakMap' } }],
        },
      ],
    });
  });

  it('respects hs:disable-next-line hs-1128 via wrapped plugin rule', () => {
    ruleTester.run('weakmap-converted-to-map', plugin.rules['weakmap-converted-to-map'], {
      valid: [
        `// hs:disable-next-line hs-1128\nconst wm = new WeakMap<object, string>();`,
      ],
      invalid: [
        {
          code: `const wm = new WeakMap<object, string>();`,
          errors: [{ messageId: 'weakCollectionConvertedToStrong' }],
        },
      ],
    });
  });
});
