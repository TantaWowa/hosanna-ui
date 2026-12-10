/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IAsyncEvent } from '@hs-src/hosanna-ui/async/AsyncApi';
import { IAsyncManager } from '@hs-src/hosanna-ui/async/AbstractAsyncHandler';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { WebSGNode } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGNode';
import { createWebTaskGlobalAA, runWithGlobalAA } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { TaskIdRigCommands } from './TaskIdRigCommands';

describe('TaskIdRigCommands', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('probes isolated task AA and IoC while sharing global and scene fields', () => {
    const fieldName = 'scopeProbeValue';
    const appGlobalNode = new WebSGNode();
    prepareUITestEnv({
      __hs_container: {
        [fieldName]: 'render-ioc-value',
      },
      [fieldName]: 'render-aa-value',
      global: appGlobalNode,
    });
    const appAA = GetGlobalAA();
    const appScene = appAA.scene as WebSGNode;
    appGlobalNode.addField(fieldName, 'string', false);
    appGlobalNode.setField(fieldName, 'render-global-value');
    appScene.addField(fieldName, 'string', false);
    appScene.setField(fieldName, 'render-scene-value');

    const taskAA = createWebTaskGlobalAA('probe-task-1', appAA as any);
    (taskAA.__hs_container as Record<string, unknown>).hsFetch = {};
    (taskAA.__hs_container as Record<string, unknown>).developerUtils = { getFlag: vi.fn() };
    const events: IAsyncEvent<any>[] = [];
    const asyncManager = {
      taskId: 'probe-task-1',
      taskNode: { id: 'probe-task-1' },
      completeCommandWithEvent(event: IAsyncEvent<any>) {
        events.push(event);
      },
      cancelCommand() {
        return undefined;
      },
    } as unknown as IAsyncManager;

    runWithGlobalAA(taskAA, () => {
      const commands = runWithGlobalAA(taskAA, () => new TaskIdRigCommands(asyncManager, {}));
      commands.probeGlobalAAScope({
        id: 'cmd-1',
        scope: 'TaskIdRigCommands',
        handler: 'ProbeGlobalAAScope',
        args: {
          fieldName,
          taskValue: 'task-value',
        },
      });
    });

    expect(events).toHaveLength(1);
    expect(events[0]!.data).toMatchObject({
      taskId: 'probe-task-1',
      fieldName,
      taskAAValueBefore: undefined,
      taskIOCValueBefore: undefined,
      taskAAValueAfter: 'task-value',
      taskIOCValueAfter: 'task-value',
      globalValueFromRender: 'render-global-value',
      sceneValueFromRender: 'render-scene-value',
      globalValueAfterTask: 'task-value:global',
      sceneValueAfterTask: 'task-value:scene',
    });
    expect(GetGlobalAA()).toBe(appAA);
    expect((GetGlobalAA() as any)[fieldName]).toBe('render-aa-value');
    expect(AppUtils.resolve<string>(fieldName, false)).toBe('render-ioc-value');
    expect(appGlobalNode.getField(fieldName)).toBe('task-value:global');
    expect(appScene.getField(fieldName)).toBe('task-value:scene');
  });

  it('keeps render callback AA and IoC changes out of the next task dispatch', () => {
    const fieldName = 'scopeProbeValue';
    const appGlobalNode = new WebSGNode();
    prepareUITestEnv({
      __hs_container: {
        [fieldName]: 'render-ioc-start',
      },
      [fieldName]: 'render-aa-start',
      global: appGlobalNode,
    });
    const appAA = GetGlobalAA();
    const taskAA = createWebTaskGlobalAA('probe-task-1', appAA as any);
    (taskAA.__hs_container as Record<string, unknown>).hsFetch = {};
    (taskAA.__hs_container as Record<string, unknown>).developerUtils = { getFlag: vi.fn() };
    const events: IAsyncEvent<any>[] = [];
    const asyncManager = {
      taskId: 'probe-task-1',
      taskNode: { id: 'probe-task-1' },
      completeCommandWithEvent(event: IAsyncEvent<any>) {
        events.push(event);
      },
      cancelCommand() {
        return undefined;
      },
    } as unknown as IAsyncManager;
    const commands = runWithGlobalAA(taskAA, () => new TaskIdRigCommands(asyncManager, {}));

    runWithGlobalAA(taskAA, () => {
      commands.probeGlobalAAScope({
        id: 'cmd-1',
        scope: 'TaskIdRigCommands',
        handler: 'ProbeGlobalAAScope',
        args: { fieldName, taskValue: 'task-first' },
      });
    });

    (GetGlobalAA() as any)[fieldName] = 'render-aa-callback';
    AppUtils.register(fieldName, 'render-ioc-callback');

    runWithGlobalAA(taskAA, () => {
      commands.probeGlobalAAScope({
        id: 'cmd-2',
        scope: 'TaskIdRigCommands',
        handler: 'ProbeGlobalAAScope',
        args: { fieldName, taskValue: 'task-second' },
      });
    });

    expect(events).toHaveLength(2);
    expect(events[1]!.data).toMatchObject({
      taskAAValueBefore: 'task-first',
      taskIOCValueBefore: 'task-first',
      taskAAValueAfter: 'task-second',
      taskIOCValueAfter: 'task-second',
    });
    expect((GetGlobalAA() as any)[fieldName]).toBe('render-aa-callback');
    expect(AppUtils.resolve<string>(fieldName, false)).toBe('render-ioc-callback');
  });
});
