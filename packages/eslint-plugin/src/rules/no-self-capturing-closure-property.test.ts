import { describe, expect, it } from 'vitest';
import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from './no-self-capturing-closure-property';
import pluginModule from '../index';

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    parser,
  },
});

const plugin = pluginModule as {
  rules: Record<string, { meta?: { fixable?: string; messages?: Record<string, string> } }>;
  configs: { recommended: { rules: Record<string, string> } };
};

describe('no-self-capturing-closure-property', () => {
  it('is exported and enabled as error in recommended config', () => {
    expect(plugin.rules['no-self-capturing-closure-property']).toBeDefined();
    expect(
      plugin.configs.recommended.rules['@hosanna-eslint/no-self-capturing-closure-property']
    ).toBe('error');
    expect(plugin.rules['no-self-capturing-closure-property'].meta?.fixable).toBeUndefined();
  });

  it('allows valid non-self-capturing patterns', () => {
    ruleTester.run('no-self-capturing-closure-property', rule, {
      valid: [
        // 1. Closure assigned to obj.prop that does NOT reference obj
        `function wireFragment(fragment: { formatTitle?: (t: string) => string }) {
          fragment.formatTitle = (title: string) => title.trim();
        }`,
        // Captures only external values, not the target object
        `function wireFragment(fragment: any, prefix: string) {
          fragment.formatTitle = (title: string) => prefix + title;
        }`,
        // 2. Parameter shadows obj
        `function wireFragment(fragment: { applyEffectStyle?: (f: any) => void; refreshEffectStyles: () => void }) {
          fragment.applyEffectStyle = (fragment: { refreshEffectStyles: () => void }) => {
            fragment.refreshEffectStyles();
          };
        }`,
        // Inner local declaration shadows obj
        `function wireFragment(fragment: any, getOther: () => any) {
          fragment.applyEffectStyle = () => {
            const fragment = getOther();
            fragment.refreshEffectStyles();
          };
        }`,
        // Named function expression shadows obj
        `function wireFragment(fragment: any) {
          fragment.applyEffectStyle = function fragment() {
            return fragment;
          };
        }`,
        // Nested closure parameter shadows obj
        `function wireFragment(fragment: any) {
          fragment.applyEffectStyle = () => {
            return (fragment: any) => fragment.refreshEffectStyles();
          };
        }`,
        // 3. Class method using this
        `class FragmentController {
          refreshEffectStyles(_style: string) {}
          applyEffectStyle(style: string) {
            this.refreshEffectStyles(style);
          }
        }`,
        // Passing obj to a helper function rather than assigning onto obj
        `function wireFragment(fragment: any, register: (fn: () => void) => void) {
          register(() => {
            fragment.refreshEffectStyles();
          });
        }`,
        // Assigning closure onto a different object
        `function wireFragment(fragment: any, holder: any) {
          holder.onReset = () => fragment.refreshEffectStyles();
        }`,
        // 4. Clearing a closure property to undefined
        `function discardFragment(fragment: any) {
          fragment.applyEffectStyle = undefined;
        }`,
        // 5. this.prop assignments are excluded (handled separately by class lifecycle checks)
        `class FragmentHost {
          handler?: () => void;
          reset() {}
          wire() {
            this.handler = () => {
              this.reset();
            };
          }
        }`,
        // Property key or member name matching object name does not capture the variable
        `function wireFragment(fragment: any, other: any) {
          fragment.getMeta = () => ({ fragment: 1, value: other.fragment });
        }`,
        // Type-only reference (typeof) is erased at compile time
        `function wireFragment(fragment: { x: number; fn?: (arg: any) => any }) {
          fragment.fn = (arg: typeof fragment) => arg.x;
        }`,
        // Object literal method using this rather than capturing the variable
        `function makeObj() {
          const obj = {
            reset() {
              this.count = 0;
            },
            count: 1,
          };
          return obj;
        }`,
        // Immediately invoked expression (not storing a closure)
        `function initFragment(fragment: any) {
          fragment.value = (() => fragment.id)();
        }`,
      ],
      invalid: [],
    });
  });

  it('flags ViewFragmentProvider-style self-capturing closure property assignments', () => {
    ruleTester.run('no-self-capturing-closure-property', rule, {
      valid: [],
      invalid: [
        {
          // ViewFragmentProvider-style fragment.applyEffectStyle
          code: `function wireFragment(fragment: any, refreshEffectStyles: () => void) {
            fragment.applyEffectStyle = (style: string) => {
              fragment.refreshEffectStyles = style ? refreshEffectStyles : undefined;
            };
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'fragment.applyEffectStyle',
                object: 'fragment',
              },
            },
          ],
        },
        {
          // Function expression variant
          code: `function wireFragment(fragment: any) {
            fragment.applyEffectStyle = function (style: string) {
              fragment.refreshEffectStyles(style);
            };
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'fragment.applyEffectStyle',
                object: 'fragment',
              },
            },
          ],
        },
        {
          // Computed string literal key variant
          code: `function wireObj(obj: Record<string, any>) {
            obj["handler"] = () => obj.reset();
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'obj["handler"]',
                object: 'obj',
              },
            },
          ],
        },
        {
          // Computed identifier key variant
          code: `function wireObj(obj: Record<string, any>, key: string) {
            obj[key] = () => obj.reset();
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'obj[key]',
                object: 'obj',
              },
            },
          ],
        },
        {
          // Nested closure self-capture
          code: `function wireFragment(fragment: any) {
            fragment.applyEffectStyle = (style: string) => {
              setTimeout(() => {
                fragment.refreshEffectStyles(style);
              }, 0);
            };
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'fragment.applyEffectStyle',
                object: 'fragment',
              },
            },
          ],
        },
        {
          // Logical assignment variant
          code: `function wireObj(obj: any) {
            obj.handler ??= () => obj.reset();
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'obj.handler',
                object: 'obj',
              },
            },
          ],
        },
        {
          // TypeScript type-assertion wrappers on object or closure
          code: `function wireFragment(fragment: unknown) {
            (fragment as any).applyEffectStyle = ((style: string) => {
              (fragment as any).refreshEffectStyles(style);
            }) as any;
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'fragment.applyEffectStyle',
                object: 'fragment',
              },
            },
          ],
        },
        {
          // Shorthand object return captures variable
          code: `function wireObj(obj: any) {
            obj.snapshot = () => ({ obj });
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'obj.snapshot',
                object: 'obj',
              },
            },
          ],
        },
        {
          // Object literal property initializer capturing declared variable
          code: `function makeObj() {
            const obj = {
              reset() {},
              handler: () => {
                obj.reset();
              },
            };
            return obj;
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'obj.handler',
                object: 'obj',
              },
            },
          ],
        },
        {
          // Nested object literal property initializer capturing declared variable
          code: `function makeObj() {
            const obj = {
              reset() {},
              callbacks: {
                onClose: () => obj.reset(),
              },
            };
            return obj;
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'obj.callbacks.onClose',
                object: 'obj',
              },
            },
          ],
        },
        {
          // Reassigned object literal capturing variable
          code: `function makeObj() {
            let obj: any;
            obj = {
              handler: function () {
                obj.reset();
              },
            };
            return obj;
          }`,
          errors: [
            {
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: 'obj.handler',
                object: 'obj',
              },
            },
          ],
        },
      ],
    });
  });
});
