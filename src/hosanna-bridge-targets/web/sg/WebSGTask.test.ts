import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IROSGNodeEvent } from '../../common/sg-api';
import { WebRoMessagePort } from '../brs/WebRoMessagePort';
import { WebSGTask } from './WebSGTask';
import { WebSGNode } from './WebSGNode';
import { addWebGlobals, createWebTaskGlobalAA, runWithGlobalAA } from './sg-global-functions-web';

describe('WebSGTask scoped observers', () => {
  beforeEach(() => {
    addWebGlobals();
    SetGlobalAA({ __hs_container: {}, __hs_pre_init_commands: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('preserves registration scope, event payload and nested foreground callbacks', () => {
    const task = new WebSGTask();
    const foreground = GetGlobalAA();
    const taskScope = createWebTaskGlobalAA('scope-test', foreground, task);
    const registration = vi.spyOn(WebSGNode.prototype, 'observeFieldScoped');
    const observed: unknown[] = [];
    task.addField('signal', 'integer', true);
    task.addField('foregroundSignal', 'integer', true);
    task.addField('detail', 'string', false);
    task.setField('detail', 'context');
    expect(task.observeField('foregroundSignal', () => {
      observed.push(GetGlobalAA());
    })).toBe(true);
    runWithGlobalAA(taskScope, () => {
      expect(task.observeFieldScoped('signal', (event: IROSGNodeEvent<number>) => {
        observed.push(GetGlobalAA());
        expect(event.getData()).toBe(7);
        expect(event.getField()).toBe('signal');
        expect(event.getRoSGNode()).toBe(task);
        task.setField('foregroundSignal', 1);
        observed.push(GetGlobalAA());
      }, ['detail'])).toBe(true);
    });
    expect(registration).toHaveBeenLastCalledWith('signal', expect.any(Function), ['detail']);

    task.setField('signal', 7);

    expect(observed).toEqual([taskScope, foreground, taskScope]);
    expect(GetGlobalAA()).toBe(foreground);
  });

  it('restores the notifying scope when a task observer throws', () => {
    const task = new WebSGTask();
    const foreground = GetGlobalAA();
    const taskScope = createWebTaskGlobalAA('throwing-task', foreground, task);
    task.addField('signal', 'integer', true);
    runWithGlobalAA(taskScope, () => {
      task.observeFieldScoped('signal', () => {
        expect(GetGlobalAA()).toBe(taskScope);
        throw new Error('observer failure');
      });
    });

    expect(() => task.setField('signal', 1)).toThrow('observer failure');
    expect(GetGlobalAA()).toBe(foreground);
  });

  it.each([undefined, 1])('rejects a missing or invalid context runner (%s) without registering an unscoped callback', runner => {
    const task = new WebSGTask();
    task.addField('signal', 'integer', true);
    const callback = vi.fn();
    vi.stubGlobal('hs_runWithGlobalAA', runner);

    expect(() => task.observeFieldScoped('signal', callback)).toThrow(
      'WebSGTask observers require addWebGlobals() before registration',
    );
    task.setField('signal', 1);
    expect(callback).not.toHaveBeenCalled();
  });

  it('keeps scoped port delivery and unregistration independent from foreground callbacks', () => {
    const task = new WebSGTask();
    const foreground = GetGlobalAA();
    const taskScope = createWebTaskGlobalAA('port-task', foreground, task);
    const port = new WebRoMessagePort();
    const callback = vi.fn();
    task.addField('signal', 'integer', true);
    expect(task.observeField('signal', callback)).toBe(true);
    runWithGlobalAA(taskScope, () => {
      expect(task.observeField('signal', port)).toBe(true);
    });
    task.setField('signal', 1);
    expect(port.GetMessage().getData()).toBe(1);
    expect(callback).toHaveBeenCalledOnce();

    runWithGlobalAA(taskScope, () => {
      expect(task.unobserveFieldScoped('signal')).toBe(true);
    });
    task.setField('signal', 2);
    expect(port.GetMessage()).toBeNull();
    expect(callback).toHaveBeenCalledTimes(2);
    expect(task.unobserveFieldScoped('signal')).toBe(true);
    task.setField('signal', 3);
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('preserves rejection of string observers', () => {
    const task = new WebSGTask();
    expect(() => task.observeFieldScoped('state', 'onState')).toThrow(
      'String-based observer not supported on web - use function or port',
    );
  });
});
