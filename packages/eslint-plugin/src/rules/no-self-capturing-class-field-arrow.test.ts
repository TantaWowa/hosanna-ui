import { describe, expect, it } from 'vitest';
import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from './no-self-capturing-class-field-arrow';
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

describe('no-self-capturing-class-field-arrow', () => {
  it('is exported and enabled as error in recommended config', () => {
    expect(plugin.rules['no-self-capturing-class-field-arrow']).toBeDefined();
    expect(
      plugin.configs.recommended.rules['@hosanna-eslint/no-self-capturing-class-field-arrow']
    ).toBe('error');
  });

  it('allows non-self-capturing class fields, regular methods, and fields cleared on teardown', () => {
    ruleTester.run('no-self-capturing-class-field-arrow', rule, {
      valid: [
        // Pure class-field arrow that does not capture `this`
        `class Formatter {
          private format = (value: string) => value.trim();
        }`,
        // Regular class method using `this`
        `class Screen {
          count = 0;
          onSelect() {
            this.count += 1;
          }
        }`,
        // Static class-field arrow
        `class Registry {
          static factory = () => this;
        }`,
        // Nested function expression rebinds `this` (outer arrow does not capture instance `this`)
        `class Wrapper {
          private make = () => function inner(this: { x: number }) { return this.x; };
        }`,
        `class WrapperUntyped {
          private make = () => function inner() { return (this as any).x; };
        }`,
        // Explicit teardown clears the field to undefined
        `class ManagedScreen {
          private onProgramSelected?: (id: string) => void = (id: string) => {
            this.openProgram(id);
          };
          openProgram(_id: string) {}
          onUnmount() {
            this.onProgramSelected = undefined;
          }
        }`,
        // Explicit teardown in release() clears the field
        `class ReleasedScreen {
          private onTick?: () => void = () => {
            this.step();
          };
          step() {}
          release() {
            this.onTick = undefined;
          }
        }`,
      ],
      invalid: [],
    });
  });

  it('flags class-field arrow functions capturing `this` without teardown cleanup', () => {
    ruleTester.run('no-self-capturing-class-field-arrow', rule, {
      valid: [],
      invalid: [
        {
          code: `class LiveScreen {
            private onProgramSelected = (id: string) => {
              this.selectProgram(id);
            };
            selectProgram(_id: string) {}
          }`,
          errors: [
            {
              messageId: 'selfCapturingClassFieldArrow',
              data: { name: 'onProgramSelected' },
            },
          ],
        },
        {
          code: `class CardView {
            readonly handlePress = (() => this.activate()) as () => void;
            activate() {}
          }`,
          errors: [
            {
              messageId: 'selfCapturingClassFieldArrow',
              data: { name: 'handlePress' },
            },
          ],
        },
        {
          code: `class UnrelatedTeardown {
            private onClick = () => {
              this.run();
            };
            private other?: () => void;
            run() {}
            onUnmount() {
              this.other = undefined;
            }
          }`,
          errors: [
            {
              messageId: 'selfCapturingClassFieldArrow',
              data: { name: 'onClick' },
            },
          ],
        },
      ],
    });
  });
});
