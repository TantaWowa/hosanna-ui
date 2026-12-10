import { afterEach, describe, expect, it, vi } from 'vitest';
import { VirtualSGNode } from '../../web/sg/VirtualSGNode';
import { WebRoMessagePort } from '../brs/WebRoMessagePort';
import { WebNodeFieldObserverManager } from './WebNodeFieldObserverManager';
import { IROSGNodeEvent } from '../../common/sg-api';
import { WebSGNode } from './WebSGNode';

describe('cross-task scoped field observation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('removes a task port without removing foreground observers or another task port', () => {
    const foreground = {};
    const playerTask = {};
    const otherTask = {};
    let scope = foreground;
    vi.stubGlobal('GetGlobalAA', () => scope);
    const manager = new WebNodeFieldObserverManager(new VirtualSGNode());
    const callback = vi.fn();
    manager.observeFieldScoped('state', callback);
    scope = playerTask;
    const playerPort = new WebRoMessagePort();
    expect(manager.observeFieldScopedEx('state', playerPort)).toBe(true);
    scope = otherTask;
    const otherPort = new WebRoMessagePort();
    manager.observeFieldScopedEx('state', otherPort);

    scope = playerTask;
    expect(manager.unobserveFieldScoped('state')).toBe(true);
    manager.notifyChange('state', 'playing');
    expect(callback).toHaveBeenCalledOnce();
    expect(playerPort.GetMessage()).toBeNull();
    expect(otherPort.GetMessage()).not.toBeNull();

    scope = foreground;
    manager.unobserveFieldScoped('state');
    manager.notifyChange('state', 'finished');
    expect(callback).toHaveBeenCalledOnce();
    expect(otherPort.GetMessage()).not.toBeNull();
    expect(manager.unobserveField('state')).toBe(true);
    expect(manager.notifyChange('state', 'stopped')).toBe(false);
  });

  it('exposes port registration on a web node alongside callback observers', () => {
    const scope = {};
    vi.stubGlobal('GetGlobalAA', () => scope);
    const node = new WebSGNode();
    node.addField('signal', 'integer', true);
    const port = new WebRoMessagePort();
    const callback = vi.fn((event: IROSGNodeEvent<number>) => expect(event.getData()).toBe(1));
    node.observeFieldScoped('signal', callback);
    expect(node.observeFieldScopedEx('signal', port)).toBe(true);

    node.setField('signal', 1);
    expect(port.GetMessage().getData()).toBe(1);
    expect(callback).toHaveBeenCalledOnce();
    expect(node.unobserveFieldScoped('signal')).toBe(true);
    node.setField('signal', 2);
    expect(port.GetMessage()).toBeNull();
    expect(callback).toHaveBeenCalledOnce();
  });
});
