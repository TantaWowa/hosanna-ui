import { mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { generateNodeLibraryMocks } from './node-library-generator';

describe('node-library-generator', () => {
  it('generates web mock wrappers from the HsSGNode top interface', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'node-lib-src-'));
    const generated = path.join(root, 'src-generated');
    try {
      mkdirSync(path.join(root, 'lib'), { recursive: true });
      mkdirSync(generated, { recursive: true });
      writeFileSync(path.join(root, 'lib', 'AnalyticsNode.ts'), `
        import { node } from '@hs-src/hosanna-bridge-lib/decorators';
        import { HsSGNode } from '@hs-src/hosanna-bridge-lib/node-library';
        import { ISGNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

        export interface IAnalyticsNode extends ISGNode {
          trackingId: string;
          enabled: boolean;
          lastEvent: Record<string, unknown>;
          trackEvent(name: string, properties?: Record<string, unknown>): void;
        }

        @node('AnalyticsNode', 'Group')
        export class AnalyticsNode extends HsSGNode<IAnalyticsNode> {
          start() {}

          trackEvent(name: string, properties: Record<string, unknown> = {}) {
            this.top.lastEvent = { name, properties };
          }
        }
      `);

      const count = generateNodeLibraryMocks(root, generated);
      const outputPath = path.join(generated, 'node-library', 'register-node-library-mocks.ts');
      const output = readFileSync(outputPath, 'utf8');

      expect(count).toBe(1);
      expect(output).toContain("import { AnalyticsNode } from '../../lib/AnalyticsNode';");
      expect(output).toContain('class WebAnalyticsNode extends WebSGGroup');
      expect(output).toContain("this.addFields({ trackingId: '', enabled: false, lastEvent: {} });");
      expect(output).toContain('(this.__hsInstance as unknown as { top: unknown }).top = this;');
      expect(output).toContain('this.__hsInstance.start();');
      expect(output).toContain('trackEvent(name: unknown, properties?: unknown)');
      expect(output).toContain("registerWebSgNodeFactory('AnalyticsNode', WebAnalyticsNode);");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('generates a task wrapper with the run() state machine', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'node-lib-task-'));
    const generated = path.join(root, 'src-generated');
    try {
      mkdirSync(generated, { recursive: true });
      writeFileSync(path.join(root, 'UploadTask.ts'), `
        import { taskNode } from '@hs-src/hosanna-bridge-lib/decorators';
        import { HsSGTask } from '@hs-src/hosanna-bridge-lib/node-library';
        import { ISGNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

        export interface IUploadTask extends ISGNode {
          args: Record<string, unknown>;
          output: Record<string, unknown>;
        }

        @taskNode('UploadTask')
        export class UploadTask extends HsSGTask<IUploadTask> {
          run() {
            return { uploaded: true, args: this.top.args };
          }
        }
      `);

      const count = generateNodeLibraryMocks(root, generated);
      const output = readFileSync(path.join(generated, 'node-library', 'register-node-library-mocks.ts'), 'utf8');

      expect(count).toBe(1);
      expect(output).toContain('class WebUploadTask extends WebSGTask');
      expect(output).toContain('this.addFields({ args: {}, output: {} });');
      expect(output).toContain("this.observeFieldScoped('control', () => this.__hsOnControlChanged());");
      expect(output).toContain('Promise.resolve().then(() => this.__hsExecute());');
      expect(output).toContain('runWithGlobalAA(taskAA, () => this.__hsInstance.run())');
      expect(output).toContain(`this.state = 'run';`);
      expect(output).toContain(`this.__hsFinish(value, 'done')`);
      expect(output).toContain(`this.state = 'stop';`);
      // the wrapper never calls start() for tasks and never redefines control/state
      expect(output).not.toContain('this.__hsInstance.start');
      expect(output).not.toContain('addFields({ control');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('collects fields and functions from inherited top interfaces', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'node-lib-inherit-'));
    const generated = path.join(root, 'src-generated');
    try {
      mkdirSync(generated, { recursive: true });
      writeFileSync(path.join(root, 'Base.ts'), `
        export interface IBaseContract {
          baseField: string;
          baseAction(value: number): void;
        }
      `);
      writeFileSync(path.join(root, 'Derived.ts'), `
        import { node } from '@hs-src/hosanna-bridge-lib/decorators';
        import { HsSGNode } from '@hs-src/hosanna-bridge-lib/node-library';
        import { IBaseContract } from './Base';

        export interface IDerivedNode extends IBaseContract {
          ownField: boolean;
        }

        @node('DerivedNode', 'Group')
        export class DerivedNode extends HsSGNode<IDerivedNode> {
          baseAction(value: number) {}
        }
      `);

      const count = generateNodeLibraryMocks(root, generated);
      const output = readFileSync(path.join(generated, 'node-library', 'register-node-library-mocks.ts'), 'utf8');

      expect(count).toBe(1);
      expect(output).toContain("baseField: ''");
      expect(output).toContain('ownField: false');
      expect(output).toContain('baseAction(value: unknown)');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('skips reserved node member names with a warning', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'node-lib-reserved-'));
    const generated = path.join(root, 'src-generated');
    try {
      mkdirSync(generated, { recursive: true });
      writeFileSync(path.join(root, 'ReservedNode.ts'), `
        import { node } from '@hs-src/hosanna-bridge-lib/decorators';
        import { HsSGNode } from '@hs-src/hosanna-bridge-lib/node-library';
        import { ISGNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

        export interface IReservedNode extends ISGNode {
          visible: boolean;
          safeField: string;
          render(): void;
          safeAction(): void;
        }

        @node('ReservedNode', 'Group')
        export class ReservedNode extends HsSGNode<IReservedNode> {
          render() {}
          safeAction() {}
        }
      `);

      const count = generateNodeLibraryMocks(root, generated);
      const output = readFileSync(path.join(generated, 'node-library', 'register-node-library-mocks.ts'), 'utf8');

      expect(count).toBe(1);
      expect(output).toContain("safeField: ''");
      expect(output).toContain('safeAction()');
      expect(output).not.toContain('visible: false');
      expect(output).not.toContain("case 'render'");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('does not write a registration file when no node classes are present', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'node-lib-src-empty-'));
    const generated = path.join(root, 'src-generated');
    try {
      writeFileSync(path.join(root, 'Plain.ts'), 'export class Plain {}');
      mkdirSync(generated, { recursive: true });

      const count = generateNodeLibraryMocks(root, generated);

      expect(count).toBe(0);
      expect(existsSync(path.join(generated, 'node-library', 'register-node-library-mocks.ts'))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
