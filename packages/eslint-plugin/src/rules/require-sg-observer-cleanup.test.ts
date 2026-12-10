import { describe, expect, it } from 'vitest';
import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from './require-sg-observer-cleanup';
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

describe('require-sg-observer-cleanup', () => {
  it('is exported and enabled as warn in recommended config', () => {
    expect(plugin.rules['require-sg-observer-cleanup']).toBeDefined();
    expect(
      plugin.configs.recommended.rules['@hosanna-eslint/require-sg-observer-cleanup']
    ).toBe('warn');
  });

  it('allows paired observers, one-shot self-unobserving callbacks, BaseApp, and dynamic helpers', () => {
    ruleTester.run('require-sg-observer-cleanup', rule, {
      valid: [
        // Paired across createRenderer / onReleaseRenderer with different local variable names
        `class ImageView {
          createRenderer(poster: any) {
            poster.observeFieldScoped('loadStatus', 'onLoadStatus');
          }
          onReleaseRenderer(renderer: any) {
            renderer.unobserveFieldScoped('loadStatus');
          }
        }`,
        // One-shot observer cleaned up inside callback
        `function queryStore(store: any) {
          store.observeFieldScoped('catalog', () => {
            store.unobserveFieldScoped('catalog');
          });
        }`,
        // Module-level attach/remove helpers
        `export function attachRetry(poster: any) {
          poster.observeFieldScoped('loadStatus', 'onRetry');
        }
        export function removeRetry(poster: any) {
          poster.unobserveFieldScoped('loadStatus');
        }`,
        // Dynamic field wrapper pair
        `export function observeNodeField(node: any, field: string, cb: string) {
          node.observeField(field, cb);
        }
        export function unobserveNodeField(node: any, field: string) {
          node.unobserveField(field);
        }`,
        // BaseApp singleton is exempt
        `class BaseApp {
          scene: any;
          init() {
            this.scene.observeFieldScoped('currentDesignResolution', 'onRes');
          }
        }`,
        `class MyApp extends BaseApp {
          scene: any;
          start() {
            this.scene.observeFieldScoped('deepLink', 'onLink');
          }
        }`,
      ],
      invalid: [],
    });
  });

  it('flags unpaired observeField, observeFieldScoped, and observeFieldScopedEx calls', () => {
    ruleTester.run('require-sg-observer-cleanup', rule, {
      valid: [],
      invalid: [
        {
          code: `class PosterCard {
            createRenderer(poster: any) {
              poster.observeFieldScoped('loadStatus', 'onLoadStatus');
            }
          }`,
          errors: [
            {
              messageId: 'unpairedSgObserver',
              data: { method: 'observeFieldScoped', field: '"loadStatus"', scope: 'class' },
            },
          ],
        },
        {
          code: `class VideoWidget {
            createRenderer(video: any) {
              video.observeField('state', 'onState');
              video.observeFieldScoped('position', 'onPosition');
            }
            onReleaseRenderer(video: any) {
              video.unobserveField('state');
            }
          }`,
          errors: [
            {
              messageId: 'unpairedSgObserver',
              data: { method: 'observeFieldScoped', field: '"position"', scope: 'class' },
            },
          ],
        },
        {
          code: `function attachLeak(node: any) {
            node.observeFieldScopedEx('focusedChild', 'onFocus', []);
          }`,
          errors: [
            {
              messageId: 'unpairedSgObserver',
              data: { method: 'observeFieldScopedEx', field: '"focusedChild"', scope: 'module' },
            },
          ],
        },
      ],
    });
  });
});
