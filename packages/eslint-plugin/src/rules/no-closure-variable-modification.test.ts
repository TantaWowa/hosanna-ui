import { describe, expect, it } from 'vitest';
import { Linter, RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from './no-closure-variable-modification';

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
    parser,
  },
});

describe('no-closure-variable-modification', () => {
  it('should pass valid code without closure variable modification', () => {
    ruleTester.run('no-closure-variable-modification', rule, {
      valid: [
        "let x = 1; x = 2;", // Top level modification is fine
        "function outer() { let local = 1; local = 2; }", // Local variable modification is fine
        "function outer() { const inner = () => { let local = 1; local = 2; }; }", // Inner local is fine
        "const obj = { prop: 1 }; function outer() { obj.prop = 2; }", // Object property modification is fine
      ],
      invalid: [],
    });
  });

  it('should report errors for closure variable modification in nested functions', () => {
    ruleTester.run('no-closure-variable-modification', rule, {
      valid: [],
      invalid: [
        {
          code: `
            let counter = 0;
            function increment() {
              counter = counter + 1; // Modifying closure variable
            }
          `,
          errors: [
            {
              messageId: 'closureVariableModification',
            },
          ],
        },
        {
          code: `
            let value = 42;
            const func = () => {
              value = value * 2; // Modifying closure variable
            };
          `,
          errors: [
            {
              messageId: 'closureVariableModification',
            },
          ],
        },
      ],
    });
  });

  it('should report errors for update expressions on closure variables', () => {
    ruleTester.run('no-closure-variable-modification', rule, {
      valid: [],
      invalid: [
        {
          code: `
            let count = 0;
            function increment() {
              count++; // Modifying closure variable
            }
          `,
          errors: [
            {
              messageId: 'closureVariableModification',
            },
          ],
        },
        {
          code: `
            let index = 0;
            const next = () => {
              index--; // Modifying closure variable
            };
          `,
          errors: [
            {
              messageId: 'closureVariableModification',
            },
          ],
        },
      ],
    });
  });

  it('should allow reading closure variables without modification', () => {
    ruleTester.run('no-closure-variable-modification', rule, {
      valid: [
        "let value = 42; function read() { return value; }", // Reading is fine
        "const config = { enabled: true }; function check() { return config.enabled; }", // Reading object properties is fine
        `
          // Test setup patterns should be allowed
          describe('TestSuite', () => {
            let sharedVar;
            beforeEach(() => {
              sharedVar = 'test';
            });
            it('should work', () => {
              sharedVar = 'modified';
              expect(sharedVar).toBe('modified');
            });
          });
        `,
      ],
      invalid: [],
    });
  });

  it('should handle deeply nested functions', () => {
    ruleTester.run('no-closure-variable-modification', rule, {
      valid: [],
      invalid: [
        {
          code: `
            let globalVar = 1;
            function outer() {
              function inner() {
                function deeplyNested() {
                  globalVar = 2; // Modifying deeply captured variable
                }
              }
            }
          `,
          errors: [
            {
              messageId: 'closureVariableModification',
            },
          ],
        },
      ],
    });
  });

  it('should not flag modifications to locally declared variables', () => {
    ruleTester.run('no-closure-variable-modification', rule, {
      valid: [
        `
          function outer() {
            let localVar = 1;
            function inner() {
              localVar = 2; // This is modifying a locally declared variable, not a closure variable
            }
          }
        `,
        `
          function someMethod() {
            setTimeout(() => {
              const lastVisitedScreens = this.getLastOpenedScreen();
              if (lastVisitedScreens) {
                let lastLoadedButton;
                let sectionIdx = 0;
                let foundSectionIdx = 0;
                for (const section of this.viewData) {
                  for (const button of section.buttons) {
                    if (button.label === lastVisitedScreens) {
                      lastLoadedButton = button;
                      foundSectionIdx = sectionIdx;
                      break;
                    }
                  }
                  if (lastLoadedButton) break;
                  sectionIdx++;
                }
                if (lastLoadedButton) {
                  this.selectedSectionIndex = foundSectionIdx;
                  this.present(lastLoadedButton.view());
                }
              }
            }, 500);
          }
        `,
      ],
      invalid: [
        {
          code: `
            let outerVar = 1;
            function someFunction() {
              setTimeout(() => {
                outerVar = 2; // This SHOULD be flagged - modifying a closure variable
              }, 500);
            }
          `,
          errors: [
            {
              messageId: 'closureVariableModification',
            },
          ],
        },
        {
          code: `
            let outerVar = 1;
            setTimeout(() => {
              outerVar = 2; // This SHOULD be flagged - modifying a closure variable
            }, 500);
          `,
          errors: [
            {
              messageId: 'closureVariableModification',
            },
          ],
        },
      ],
    });
  });
});

describe('synchronous live bindings', () => {
  function lint(code: string, enabled = true) {
    const options = enabled ? [{ allowSynchronousCaptures: true }] : [];
    return new Linter().verify(code, [{
      files: ['**/*.ts'],
      languageOptions: { parser },
      plugins: { hosanna: { rules: { capture: rule } } },
      rules: { 'hosanna/capture': ['error', ...options] },
    }], { filename: 'example.ts' }).map(message => message.messageId);
  }

  it('allows shared locals and parameters only when opted in', () => {
    const code = 'function make(n: number) { let value = 0; return () => { value = ++n; }; }';
    expect(lint(code)).toEqual([]);
    expect(lint(code, false)).toEqual(['closureVariableModification', 'closureVariableModification']);
    expect(lint('function make() { if (ready) { let n = 0; return () => () => ++n; } }')).toEqual([]);
  });

  it.each([
    'let n = 0; function make() { return () => ++n; }',
    'async function make() { let n = 0; return () => ++n; }',
    'function make() { let n = 0; return async () => () => ++n; }',
    'function make() { for (let n of values) visit(() => ++n); }',
    'function make() { try { read(); } catch (e) { visit(() => { e = 1; }); } }',
  ])('retains the diagnostic for %s', code => {
    expect(lint(code)).toEqual(['closureVariableModification']);
  });
});
