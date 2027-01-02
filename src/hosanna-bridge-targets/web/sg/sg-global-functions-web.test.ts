/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

// Mock modules that use inject decorator to avoid dependency issues
vi.mock('@hs-src/hosanna-bridge-core/Promises', () => ({
  HsPromise: class {},
  PortPromise: class {},
  createPortPromise: vi.fn(),
}));

vi.mock('@hs-src/hosanna-ui/async/AsyncApi', () => ({
  AsyncCommand: class {},
  AsyncCommandState: {},
  IAsyncCommand: {},
  IAsyncEvent: {},
  IAsyncCommandHandler: {},
  JsonData: {},
}));

vi.mock('@hs-src/hosanna-ui/lib/logging', () => ({
  remote: { log: vi.fn() }
}));

import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { remote } from '@hs-src/hosanna-ui/lib/logging';
import { addWebGlobals, __resetAsyncManagerInfo, createWebTaskGlobalAA, runWithGlobalAA } from './sg-global-functions-web';
import { registerWebSgNodeFactory, SGFactoryFunctions } from './WebFactoryFunctions';
import {
  claimWebComponentLibrary,
  getWebComponentLibraryScope,
  publishWebComponentLibrary,
  releaseWebComponentLibrary,
} from './WebComponentLibraryRegistry';
import { WebSGCollection } from './WebSGCollection';
import { WebSGNode } from './WebSGNode';
import { WebSGTask } from './WebSGTask';
import { TaskControl } from '../../common/sg-api';

describe('Web Global Functions', () => {
  /** Vitest defines `__REMOTE_LOGGING__` false; opt in so `installConsoleRemoteForwardPolyfill` runs for these tests. */
  beforeEach(() => {
    (globalThis as any).__HS_TEST_ENABLE_CONSOLE_REMOTE_FORWARD = true;
  });

  afterAll(() => {
    delete (globalThis as any).__HS_TEST_ENABLE_CONSOLE_REMOTE_FORWARD;
  });

  beforeEach(() => {
    // Clear globalThis before each test
    const globalsToRemove = [
      'GetPlatform',
      'CreateObject',
      'GetGlobalAA',
      'SetGlobalAA',
      'ReadAsciiFile',
      'WriteAsciiFile',
      'Type',
      'hs_SetAsyncManagerGeneratedInfo',
      'hs_GetAsyncManagerGeneratedInfo',
      'hs_console_time',
      'hs_console_timeEnd',
      'hs_native_log',
      'hs_core_init',
      'hs_native_roku',
      'structuredClone',
      'hs_GetRandomUUID',
      'hs_resolveAsyncFunctionPointer',
      'hs_createWebTaskGlobalAA',
      'hs_runWithGlobalAA',
      'roUtils',
      'roRenderThreadQueue',
      '__hosannaWebFileSystem'
    ];

    for (const key of globalsToRemove) {
      delete (globalThis as any)[key];
    }

    // Remove console.transpileError if it exists
    if ((console as any).transpileError) {
      delete (console as any).transpileError;
    }
    if ((console as any).remote) {
      delete (console as any).remote;
    }

    // Reset async manager info before re-adding globals
    __resetAsyncManagerInfo();

    // Re-add globals for each test
    addWebGlobals();
  });

  describe('hs_resolveAsyncFunctionPointer', () => {
    it('should return function pointer directly when given a function', () => {
      const testFn = (arg: string) => `Hello ${arg}`;
      const resolved = (globalThis as any).hs_resolveAsyncFunctionPointer(testFn);

      expect(resolved).toBe(testFn);
      expect(typeof resolved).toBe('function');
      expect(resolved('World')).toBe('Hello World');
    });

    it('should return a no-op function when given non-function value', () => {
      const resolved = (globalThis as any).hs_resolveAsyncFunctionPointer('not-a-function');

      expect(typeof resolved).toBe('function');
      expect(resolved()).toBeUndefined();
    });

    it('should return a no-op function when given null', () => {
      const resolved = (globalThis as any).hs_resolveAsyncFunctionPointer(null);

      expect(typeof resolved).toBe('function');
      expect(resolved()).toBeUndefined();
    });

    it('should return a no-op function when given undefined', () => {
      const resolved = (globalThis as any).hs_resolveAsyncFunctionPointer(undefined);

      expect(typeof resolved).toBe('function');
      expect(resolved()).toBeUndefined();
    });

    it('should preserve function context and arguments', () => {
      const testFn = (a: number, b: number, c: number) => a + b + c;
      const resolved = (globalThis as any).hs_resolveAsyncFunctionPointer(testFn);

      expect(resolved(1, 2, 3)).toBe(6);
      expect(resolved(10, 20, 30)).toBe(60);
    });

    it('should work with arrow functions', () => {
      const arrowFn = (x: number) => x * 2;
      const resolved = (globalThis as any).hs_resolveAsyncFunctionPointer(arrowFn);

      expect(resolved(5)).toBe(10);
    });

    it('should work with functions that have up to 5 parameters', () => {
      const fiveParamFn = (a: any, b: any, c: any, d: any, e: any) => [a, b, c, d, e];
      const resolved = (globalThis as any).hs_resolveAsyncFunctionPointer(fiveParamFn);

      expect(resolved(1, 2, 3, 4, 5)).toEqual([1, 2, 3, 4, 5]);
    });

    it('should preserve callable behavior when resolved with an explicit generic signature', () => {
      const fn = (x: number) => String(x);
      const resolved = globalThis.hs_resolveAsyncFunctionPointer(fn);
      expect(resolved(42)).toBe('42');
    });

    it('should work with explicit type parameter on hs_resolveAsyncFunctionPointer', () => {
      const fn = (a: number, b: number) => a + b;
      const resolved = globalThis.hs_resolveAsyncFunctionPointer<(a: number, b: number) => number>(fn);
      expect(resolved(3, 4)).toBe(7);
    });
  });

  describe('native node resolution', () => {
    const create = (name: string) => CreateObject<WebSGNode>('rOsGnOdE', name);

    it('keeps live child identity and stops cycles in update records', () => {
      const root = create('Group');
      const handle = create('Rectangle');
      const record: { children: object[] } = { children: [handle] };
      record.children.push(record);
      root.update({ children: [record] });
      const parent = root.getChild(0);
      expect(parent.getChildCount()).toBe(1);
      expect(parent.getChild(0)).toBe(handle);
      parent.update({ children: [root, parent] });
      expect(root.getParent()).not.toBe(parent);
      expect(parent.getChildCount()).toBe(1);
    });

    it('routes application records through their own constructor and update method', () => {
      class Badge extends WebSGNode {
        override update(...args: [fields: object, addFields?: boolean]) {
          expect(args).toHaveLength(2);
          super.update(...args);
        }
      }
      SGFactoryFunctions.localbadge = Badge;
      try {
        const parent = create('Group');
        parent.update({ children: [{ SUBTYPE: 'LocalBadge', caption: 'First' }] }, true);
        const badge = parent.getChild(0);
        expect(badge).toBeInstanceOf(Badge);
        expect(badge.getField('caption')).toBe('First');
      } finally {
        delete SGFactoryFunctions.localbadge;
      }
    });

    it.each([false, true])('resolves child records without rewriting keys (addFields=%s)', addFields => {
      const group = create('Group');
      const first = group.createChild('Rectangle');
      const record = Object.freeze({ subType: 'Label', SUBTYPE: 'Rectangle', id: 'two', extra: 31 });
      const leaf = { SuBtYpE: 'rECTangle', width: 42 };
      group.update({
        children: [
          record, { subtype: '' }, { subtype: 'Unknown' }, { subtype: 'constructor' },
          { subtype: undefined }, { subType: 12 }, { CHILDREN: [leaf] }, { children: [leaf, { ...leaf }] },
        ],
      }, addFields);
      expect(group.children.map(item => item.subtype())).toEqual([
        'Rectangle', 'Rectangle', 'Group', 'Group', 'Group', 'Group',
      ]);
      expect(group.getChild(0)).toBe(first);
      const second = group.getChild(1);
      expect(second.getParent()).toBe(group);
      expect(second.getField('id')).toBe('two');
      expect(second.hasField('extra')).toBe(addFields);
      expect(second.hasField('SUBTYPE')).toBe(false);
      expect(group.getChild(4).getChildCount()).toBe(0);
      const last = group.getChild(5);
      expect(last.getChildCount()).toBe(2);
      expect(last.getChild(0).subtype()).toBe('Rectangle');
      expect(last.getChild(0).getField('width')).toBe(42);
      expect(last.getChild(0).getParent()).toBe(last);
      expect(last.getChild(1)).not.toBe(last.getChild(0));
      group.update({ children: [record, record] });
      expect(group.getChildCount()).toBe(7);
      expect(group.getChild(6)).not.toBe(second);
    });

    it.each(['MarkupGrid', 'MarkupList', 'PosterGrid', 'RowList'])('constructs %s with its native kind', name => {
      const node = create(name.toUpperCase());
      expect(node).toBeInstanceOf(WebSGCollection);
      expect(node.subtype()).toBe(name);
      expect(node.parentSubtype(name)).toBe('ArrayGrid');
      expect(node.isSubtype('ArRaYgRiD')).toBe(true);
      expect(node.isSubtype('nOdE')).toBe(true);
      expect(node.isSubtype('LabelList')).toBe(false);
      expect(new SGFactoryFunctions[name.toLowerCase()]().subtype()).toBe(name);
    });

    it('retains Roku alias identity, parent spelling, defaults and rejection of unknown constructors', () => {
      const group = create('gROup');
      const alias = create('RenderableNode');
      group.addField('alias', 'string', false);
      group.setField('alias', 'custom');
      expect(group.subtype()).toBe('Group');
      expect(group.focusable).toBe(false);
      expect(alias.focusable).toBe(false);
      expect(group.isSubtype('renderableNODE')).toBe(true);
      expect(alias.subtype()).toBe('Group');
      expect(alias.isSubtype('Group')).toBe(false);
      expect(alias.isSubtype('Node')).toBe(true);
      expect(create('Node').isSubtype('Node')).toBe(true);
      expect(group.parentSubtype('BifDisplay')).toBe('Group');
      expect(() => create('BifDisplay')).toThrow('No constructor found for SGNode: BifDisplay');
      expect(create('ContentNode').focusable).toBe(false);
      expect(create('monospacelabel').subtype()).toBe('MonospaceLabel');
      expect(create('ZoomRowList').isSubtype('ArrayGrid')).toBe(false);
      expect(create('Task').parentSubtype('task')).toBe('TaskNode');
      expect(create('Scene').parentSubtype('Scene')).toBe('PaletteGroup');
      expect(create('').subtype()).toBe('Node');
      for (const name of ['MissingExampleClass', 'constructor', '__proto__', 'toString']) {
        expect(() => create(name)).toThrow('No constructor found for SGNode: ' + name);
      }
    });

    it('passes no native arguments or defaults to custom overrides and prioritizes them over library exports', () => {
      const scope = getWebComponentLibraryScope();
      const owner = {};
      const original = SGFactoryFunctions.group;
      class Custom extends WebSGNode {
        constructor(...args: unknown[]) {
          super();
          expect(args).toEqual([]);
        }
      }
      expect(claimWebComponentLibrary(scope, 'Sample', owner)).toBe(true);
      try {
        publishWebComponentLibrary(scope, 'sample', owner, new Map([['card', WebSGNode]]));
        expect(create('sample:CARD')).toBeInstanceOf(WebSGNode);
        registerWebSgNodeFactory('SAMPLE:Card', Custom);
        registerWebSgNodeFactory('Group', Custom);
        expect(create('Sample:card')).toBeInstanceOf(Custom);
        const node = create('GROUP');
        expect(node).toBeInstanceOf(Custom);
        expect(node.focusable).toBe(true);
      } finally {
        SGFactoryFunctions.group = original;
        delete SGFactoryFunctions['sample:card'];
        releaseWebComponentLibrary(scope, 'sample', owner);
      }
    });
  });

  describe('generated node library mocks', () => {
    it('instantiates registered node wrappers through CreateObject and delegates fields/functions', () => {
      class AnalyticsNode {
        top: unknown;
        context: unknown;
        trackingId = '';
        started = false;
        tracked = '';

        start() {
          this.started = true;
        }

        trackEvent(name: string) {
          this.tracked = name;
        }
      }

      class WebAnalyticsNode extends WebSGNode {
        instance = new AnalyticsNode();

        constructor() {
          super();
          this.addField('trackingId', 'string', false);
          this.instance.top = this;
          this.instance.context = this;
          this.observeFieldScoped('trackingId', () => {
            this.instance.trackingId = this.trackingId;
          });
          this.instance.start();
        }

        trackEvent(name: string) {
          return this.instance.trackEvent(name);
        }
      }

      registerWebSgNodeFactory('AnalyticsNode', WebAnalyticsNode);

      const node = (globalThis as any).CreateObject('roSGNode', 'AnalyticsNode') as WebAnalyticsNode;
      node.setField('trackingId', 'abc');
      node.trackEvent('screen_view');

      expect(node).toBeInstanceOf(WebAnalyticsNode);
      expect(node.instance.top).toBe(node);
      expect(node.instance.context).toBe(node);
      expect(node.instance.started).toBe(true);
      expect(node.instance.trackingId).toBe('abc');
      expect(node.instance.tracked).toBe('screen_view');
    });

    it('runs registered task wrappers when control is RUN', () => {
      class AnalyticsTask {
        start(args: unknown) {
          return args;
        }
      }

      class WebAnalyticsTask extends WebSGTask {
        instance = new AnalyticsTask();
        args?: unknown;
        output?: unknown;

        constructor() {
          super();
          this.addField('args', 'assocarray', false);
          this.addField('output', 'assocarray', false);
          this.observeFieldScoped('control', () => {
            if (this.control === TaskControl.Run) {
              this.output = this.instance.start(this.args);
            }
          });
        }
      }

      registerWebSgNodeFactory('AnalyticsTask', WebAnalyticsTask);

      const task = (globalThis as any).CreateObject('roSGNode', 'AnalyticsTask') as WebAnalyticsTask;
      const args = { event: 'screen_view' };
      task.args = args;
      task.control = TaskControl.Run;

      expect(task).toBeInstanceOf(WebAnalyticsTask);
      expect(task.output).toEqual(args);
    });
  });

  describe('GetPlatform', () => {
    it('should return "Web"', () => {
      const platform = (globalThis as any).GetPlatform();
      expect(platform).toBe('Web');
    });
  });

  describe('GetGlobalAA and SetGlobalAA', () => {
    it('should return empty object initially', () => {
      const aa = (globalThis as any).GetGlobalAA();
      // GetGlobalAA() automatically initializes __hs_pre_init_commands array
      expect(aa).toEqual({ __hs_pre_init_commands: [] });
    });

    it('should set and get global AA', () => {
      const testAA = { test: 'value', number: 42 };
      (globalThis as any).SetGlobalAA(testAA);

      const aa = (globalThis as any).GetGlobalAA();
      // GetGlobalAA() automatically initializes __hs_pre_init_commands if missing
      expect(aa).toEqual({ ...testAA, __hs_container: {}, __hs_pre_init_commands: [] });
    });

    it('should update existing global AA', () => {
      (globalThis as any).SetGlobalAA({ first: 'value' });
      (globalThis as any).SetGlobalAA({ second: 'value' });

      const aa = (globalThis as any).GetGlobalAA();
      // GetGlobalAA() automatically initializes __hs_pre_init_commands if missing
      expect(aa).toEqual({ second: 'value', __hs_container: {}, __hs_pre_init_commands: [] });
    });
  });

  describe('task-scoped GlobalAA', () => {
    it('returns the app AA outside a scoped run', () => {
      const appAA = { app: 'value', scene: {}, global: {} };
      (globalThis as any).SetGlobalAA(appAA);

      expect((globalThis as any).GetGlobalAA()).toMatchObject({ app: 'value' });
    });

    it('returns the task AA inside runWithGlobalAA and restores the app AA after scope', () => {
      const appAA = { scene: {}, global: {} };
      (globalThis as any).SetGlobalAA(appAA);
      const taskAA = createWebTaskGlobalAA('task-1', (globalThis as any).GetGlobalAA());

      const scopedAA = runWithGlobalAA(taskAA, () => (globalThis as any).GetGlobalAA());

      expect(scopedAA).toBe(taskAA);
      expect((globalThis as any).GetGlobalAA()).not.toBe(taskAA);
      expect((globalThis as any).GetGlobalAA().scene).toBe(appAA.scene);
    });

    it('restores nested scopes in stack order', () => {
      const appAA = { scene: {}, global: {} };
      (globalThis as any).SetGlobalAA(appAA);
      const outerAA = createWebTaskGlobalAA('outer-task', (globalThis as any).GetGlobalAA());
      const innerAA = createWebTaskGlobalAA('inner-task', (globalThis as any).GetGlobalAA());
      const observed: unknown[] = [];

      runWithGlobalAA(outerAA, () => {
        observed.push((globalThis as any).GetGlobalAA());
        runWithGlobalAA(innerAA, () => {
          observed.push((globalThis as any).GetGlobalAA());
        });
        observed.push((globalThis as any).GetGlobalAA());
      });

      expect(observed).toEqual([outerAA, innerAA, outerAA]);
      expect((globalThis as any).GetGlobalAA()).not.toBe(outerAA);
    });

    it('restores the previous scope when the callback throws', () => {
      const appAA = { scene: {}, global: {} };
      (globalThis as any).SetGlobalAA(appAA);
      const taskAA = createWebTaskGlobalAA('throwing-task', (globalThis as any).GetGlobalAA());

      expect(() => runWithGlobalAA(taskAA, () => {
        throw new Error('boom');
      })).toThrow('boom');

      expect((globalThis as any).GetGlobalAA()).not.toBe(taskAA);
    });

    it('creates isolated task container state while sharing scene and app-global objects', () => {
      const scene = {};
      const global = {};
      const appAA = {
        scene,
        global,
        __hs_container: { appOnly: true },
        __hs_ioc: { resolve: vi.fn() },
        __hs_pre_init_commands: ['app-command'],
      };

      const taskAA = createWebTaskGlobalAA('task-42', appAA as any);

      expect(taskAA.__hs_container).toEqual({});
      expect(taskAA.__hs_container).not.toBe(appAA.__hs_container);
      expect(taskAA.__hs_ioc).toBeUndefined();
      expect(taskAA.__hs_pre_init_commands).toEqual([]);
      expect(taskAA.__hs_pre_init_commands).not.toBe(appAA.__hs_pre_init_commands);
      expect(taskAA.scene).toBe(scene);
      expect(taskAA.global).toBe(global);
      expect(taskAA.isAsyncManagerTask).toBe(true);
      expect(taskAA.__hs_task_id).toBe('task-42');
    });

    it('sets task top when provided while keeping scene and app-global shared', () => {
      const scene = {};
      const global = {};
      const top = { getScene: vi.fn(() => scene) };
      const taskAA = createWebTaskGlobalAA('task-with-top', { scene, global } as any, top);

      expect(taskAA.top).toBe(top);
      expect(taskAA.top.getScene()).toBe(scene);
      expect(taskAA.scene).toBe(scene);
      expect(taskAA.global).toBe(global);
    });

    it('shares scene and app-global by live reference when app AA is populated after task creation', () => {
      const appAA: any = {
        __hs_container: { appOnly: true },
      };

      const taskAA = createWebTaskGlobalAA('early-task', appAA as any);
      const scene = {};
      const global = {};

      appAA['scene'] = scene;
      appAA['global'] = global;

      expect(taskAA.scene).toBe(scene);
      expect(taskAA.global).toBe(global);
    });

    it('exposes task-scoped helpers through addWebGlobals', () => {
      expect(typeof (globalThis as any).hs_createWebTaskGlobalAA).toBe('function');
      expect(typeof (globalThis as any).hs_runWithGlobalAA).toBe('function');
    });
  });

  describe('hs_SetAsyncManagerGeneratedInfo and hs_GetAsyncManagerGeneratedInfo', () => {
    it('should set and get async manager info', () => {
      const testInfo = { command: 'test', handler: 'testHandler' };
      (globalThis as any).hs_SetAsyncManagerGeneratedInfo(testInfo);

      const info = (globalThis as any).hs_GetAsyncManagerGeneratedInfo();
      expect(info).toEqual(testInfo);
    });

    it('should return undefined initially', () => {
      const info = (globalThis as any).hs_GetAsyncManagerGeneratedInfo();
      expect(info).toEqual({});
    });
  });

  describe('hs_GetRandomUUID', () => {
    it('should return a valid UUID string', () => {
      const uuid = (globalThis as any).hs_GetRandomUUID();
      expect(typeof uuid).toBe('string');
      expect(uuid.length).toBeGreaterThan(0);
    });

    it('should return different UUIDs on each call', () => {
      const uuid1 = (globalThis as any).hs_GetRandomUUID();
      const uuid2 = (globalThis as any).hs_GetRandomUUID();
      expect(uuid1).not.toBe(uuid2);
    });
  });

  describe('hs_console_time and hs_console_timeEnd', () => {
    it('should be functions', () => {
      expect(typeof (globalThis as any).hs_console_time).toBe('function');
      expect(typeof (globalThis as any).hs_console_timeEnd).toBe('function');
    });

    it('should not throw when called', () => {
      expect(() => {
        (globalThis as any).hs_console_time('test');
        (globalThis as any).hs_console_timeEnd('test');
      }).not.toThrow();
    });
  });

  describe('hs_native_roku', () => {
    it('should be a function', () => {
      expect(typeof (globalThis as any).hs_native_roku).toBe('function');
    });

    it('should not throw when called', () => {
      expect(() => {
        (globalThis as any).hs_native_roku('some code');
      }).not.toThrow();
    });
  });

  describe('task bootstrap globals', () => {
    it('installs web shims needed by shared async task initialization', () => {
      expect(typeof (globalThis as any).hs_native_log).toBe('function');
      expect(typeof (globalThis as any).hs_core_init).toBe('function');
    });

    it('does not throw when shared task bootstrap hooks are called on web', () => {
      expect(() => {
        (globalThis as any).hs_native_log('task bootstrap');
        (globalThis as any).hs_core_init();
      }).not.toThrow();
    });
  });

  describe('structuredClone', () => {
    it('should clone objects', () => {
      const original = { a: 1, b: { c: 2 } };
      const cloned = (globalThis as any).structuredClone(original);

      expect(cloned).toEqual(original);
      expect(cloned).not.toBe(original);
      expect(cloned.b).not.toBe(original.b);
    });

    it('should clone arrays', () => {
      const original = [1, 2, { a: 3 }];
      const cloned = (globalThis as any).structuredClone(original);

      expect(cloned).toEqual(original);
      expect(cloned).not.toBe(original);
      expect(cloned[2]).not.toBe(original[2]);
    });

    it('should handle nested structures', () => {
      const original = {
        level1: {
          level2: {
            level3: 'deep'
          }
        }
      };
      const cloned = (globalThis as any).structuredClone(original);

      expect(cloned.level1.level2.level3).toBe('deep');
      expect(cloned.level1.level2).not.toBe(original.level1.level2);
    });
  });

  describe('console.transpileError', () => {
    it('should be added to console', () => {
      expect(typeof (console as any).transpileError).toBe('function');
    });

    it('should log warnings when called', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      (console as any).transpileError('test description', 'source code', 'transpiled', 'workaround');

      expect(consoleSpy).toHaveBeenCalledWith('[TRANSPILE ERROR]', {
        description: 'test description',
        sourceCode: 'source code',
        transpiledCode: 'transpiled',
        workaround: 'workaround'
      });

      consoleSpy.mockRestore();
    });
  });

  describe('console.remote', () => {
    it('should be added to console', () => {
      expect(typeof (console as any).remote).toBe('function');
    });
  });

  describe('console.time / timeLog / timeEnd remote forward', () => {
    it('forwards timer calls to remote.log with prefixed messages', () => {
      const remoteLog = vi.mocked(remote.log);
      remoteLog.mockClear();

      console.time('rtest');
      expect(remoteLog).toHaveBeenCalledWith(
        expect.objectContaining({
          level: 'debug',
          message: expect.stringContaining('[console.time] rtest')
        })
      );

      remoteLog.mockClear();
      console.timeLog('rtest', 'mid');
      expect(remoteLog).toHaveBeenCalledWith(
        expect.objectContaining({
          level: 'info',
          message: expect.stringMatching(/\[console\.timeLog\] rtest: [\d.]+ ms mid/)
        })
      );

      remoteLog.mockClear();
      console.timeEnd('rtest');
      expect(remoteLog).toHaveBeenCalledWith(
        expect.objectContaining({
          level: 'info',
          message: expect.stringMatching(/\[console\.timeEnd\] rtest: [\d.]+ ms/)
        })
      );
    });
  });

  describe('Type', () => {
    it('should be a function', () => {
      expect(typeof (globalThis as any).Type).toBe('function');
    });

    it('should return "TODO"', () => {
      const result = (globalThis as any).Type({});
      expect(result).toBe('TODO');
    });
  });

  describe('WriteAsciiFile', () => {
    it('returns a rejected filesystem write result', () => {
      const writeFile = vi.fn(() => false);
      (globalThis as any).SetGlobalAA({ __hs_container: { fileSystem: { writeFile } } });

      try {
        expect((globalThis as any).WriteAsciiFile('tmp:/rejected.txt', 'text')).toBe(false);
        expect(writeFile).toHaveBeenCalledWith('tmp:/rejected.txt', 'text');
      } finally {
        (globalThis as any).SetGlobalAA({});
      }
    });

    it('uses the globally active filesystem when the app container is stale', () => {
      const activeWriteFile = vi.fn(() => true);
      const staleWriteFile = vi.fn(() => false);
      (globalThis as any).__hosannaWebFileSystem = {
        readBytes: vi.fn(),
        writeBytes: vi.fn(),
        writeFile: activeWriteFile,
      };
      (globalThis as any).SetGlobalAA({
        __hs_container: { fileSystem: { writeFile: staleWriteFile } },
      });

      try {
        expect((globalThis as any).WriteAsciiFile('cachefs:/bundle/_version', '2')).toBe(true);
        expect(activeWriteFile).toHaveBeenCalledWith('cachefs:/bundle/_version', '2');
        expect(staleWriteFile).not.toHaveBeenCalled();
      } finally {
        delete (globalThis as any).__hosannaWebFileSystem;
        (globalThis as any).SetGlobalAA({});
      }
    });
  });

  describe('ReadAsciiFile', () => {
    it('uses the globally active filesystem when the app container is stale', () => {
      const activeReadFile = vi.fn(() => '{"loaded":true}');
      const staleReadFile = vi.fn(() => null);
      (globalThis as any).__hosannaWebFileSystem = {
        readBytes: vi.fn(),
        writeBytes: vi.fn(),
        readFile: activeReadFile,
      };
      (globalThis as any).SetGlobalAA({
        __hs_container: { fileSystem: { readFile: staleReadFile } },
      });

      try {
        expect(
          (globalThis as any).ReadAsciiFile(
            'cachefs:/hosanna-assets/lumen-wow/content/lumen-wow-content.json'
          )
        ).toBe('{"loaded":true}');
        expect(activeReadFile).toHaveBeenCalledWith(
          'cachefs:/hosanna-assets/lumen-wow/content/lumen-wow-content.json'
        );
        expect(staleReadFile).not.toHaveBeenCalled();
      } finally {
        delete (globalThis as any).__hosannaWebFileSystem;
        (globalThis as any).SetGlobalAA({});
      }
    });
  });

  describe('roUtils', () => {
    it('should be defined', () => {
      expect((globalThis as any).roUtils).toBeDefined();
    });
  });

  describe('roRenderThreadQueue', () => {
    it('should be defined', () => {
      expect((globalThis as any).roRenderThreadQueue).toBeDefined();
    });
  });

  describe('addWebGlobals', () => {
    it('should add all required globals', () => {
      const requiredGlobals = [
        'GetPlatform',
        'CreateObject',
        'GetGlobalAA',
        'SetGlobalAA',
        'ReadAsciiFile',
        'WriteAsciiFile',
        'Type',
        'hs_SetAsyncManagerGeneratedInfo',
        'hs_GetAsyncManagerGeneratedInfo',
        'hs_console_time',
        'hs_console_timeEnd',
        'hs_native_log',
        'hs_core_init',
        'hs_native_roku',
        'structuredClone',
        'hs_GetRandomUUID',
        'hs_resolveAsyncFunctionPointer'
      ];

      for (const globalName of requiredGlobals) {
        expect((globalThis as any)[globalName]).toBeDefined();
        expect(typeof (globalThis as any)[globalName]).toBe('function');
      }
    });
  });
});
