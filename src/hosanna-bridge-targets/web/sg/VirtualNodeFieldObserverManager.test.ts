import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSGContentNode } from '../../web/sg/WebSGContentNode';
import { VirtualRoMessagePort } from '../brs/VirtualRoMessagePort';

describe('Roku browser inherited scoped field observers', () => {
  const createNode = () => new WebSGContentNode();
  let scope: Record<string, unknown>;
  const foreground = { taskId: 'foreground' };
  const videoTask = { taskId: 'video-0' };
  const otherTask = { taskId: 'default-0' };

  beforeEach(() => {
    scope = foreground;
    vi.stubGlobal('GetGlobalAA', () => scope);
    vi.stubGlobal('SetGlobalAA', (value: Record<string, unknown>) => { scope = value; });
    vi.stubGlobal('hs_runWithGlobalAA', <T>(owner: Record<string, unknown>, callback: () => T): T => {
      const previous = scope;
      scope = owner;
      try {
        return callback();
      } finally {
        scope = previous;
      }
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('cleans only the current task while foreground and other-task callbacks and ports survive', () => {
    const node = createNode();
    node.addField('signal', 'integer', true);
    const foregroundCallback = vi.fn(() => expect(GetGlobalAA()).toBe(foreground));
    const foregroundPort = new VirtualRoMessagePort();
    node.observeFieldScoped('signal', foregroundCallback);
    node.observeFieldScopedEx('signal', foregroundPort);
    scope = videoTask;
    const videoCallback = vi.fn(() => expect(GetGlobalAA()).toBe(videoTask));
    const videoPort = new VirtualRoMessagePort();
    node.observeFieldScoped('signal', videoCallback);
    expect(node.observeFieldScopedEx('signal', videoPort)).toBe(true);
    scope = otherTask;
    const otherCallback = vi.fn(() => expect(GetGlobalAA()).toBe(otherTask));
    const otherPort = new VirtualRoMessagePort();
    node.observeFieldScoped('signal', otherCallback);
    node.observeFieldScopedEx('signal', otherPort);

    scope = foreground;
    node.setField('signal', 1);
    for (const port of [foregroundPort, videoPort, otherPort]) {
      const event = port.GetMessage();
      expect(event.getRoSGNode()).toBe(node);
      expect(event.getData()).toBe(1);
    }
    scope = videoTask;
    expect(node.unobserveFieldScoped('signal')).toBe(true);
    expect(node.unobserveFieldScoped('signal')).toBe(false);
    node.setField('signal', 2);

    expect(GetGlobalAA()).toBe(videoTask);
    expect(foregroundCallback).toHaveBeenCalledTimes(2);
    expect(videoCallback).toHaveBeenCalledOnce();
    expect(otherCallback).toHaveBeenCalledTimes(2);
    expect(videoPort.GetMessage()).toBeNull();
    expect(foregroundPort.GetMessage().getData()).toBe(2);
    expect(otherPort.GetMessage().getData()).toBe(2);
  });

  it('restores sender scope after a throwing callback and retains ownership of nested registrations', () => {
    const node = createNode();
    node.addField('signal', 'integer', true);
    node.addField('nested', 'integer', true);
    const nested = vi.fn(() => expect(GetGlobalAA()).toBe(foreground));
    node.observeFieldScoped('signal', () => {
      expect(GetGlobalAA()).toBe(foreground);
      node.observeFieldScoped('nested', nested);
      throw new Error('observer failed');
    });

    scope = videoTask;
    expect(() => node.setField('signal', 1)).toThrow('observer failed');
    expect(GetGlobalAA()).toBe(videoTask);
    expect(node.unobserveFieldScoped('nested')).toBe(false);
    node.setField('nested', 1);
    expect(nested).toHaveBeenCalledOnce();
    expect(GetGlobalAA()).toBe(videoTask);
    scope = foreground;
    expect(node.unobserveFieldScoped('nested')).toBe(true);
    node.setField('nested', 2);
    expect(nested).toHaveBeenCalledOnce();
  });

  it('keeps unscoped removal explicitly global', () => {
    const node = createNode();
    node.addField('signal', 'integer', true);
    const callback = vi.fn();
    node.observeFieldScoped('signal', callback);
    scope = otherTask;
    const port = new VirtualRoMessagePort();
    node.observeFieldScopedEx('signal', port);
    scope = videoTask;

    expect(node.unobserveField('signal')).toBe(true);
    expect(node.unobserveField('signal')).toBe(false);
    node.setField('signal', 1);
    expect(callback).not.toHaveBeenCalled();
    expect(port.GetMessage()).toBeNull();
  });
});
