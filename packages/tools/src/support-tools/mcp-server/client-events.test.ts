/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';

/**
 * Tests for HosannaDebuggerClient event subscription (NotifyKeyEvent).
 *
 * We test the handleMessage routing and on/off wiring without needing
 * a real WebSocket by extracting the message-handling logic.
 */

// Minimal mock of the client internals to test event routing
function createTestClient() {
  const eventEmitter = new EventEmitter();
  const messageBuffers = new Map<string, unknown[]>();
  messageBuffers.set('__extension__', []);
  const pendingRequests = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void; timeout: NodeJS.Timeout }>();

  function handleMessage(bufferKey: string, message: any): void {
    if (message && typeof message === 'object' && !Array.isArray(message)) {
      const rec = message as Record<string, unknown>;
      const id = rec.id as string | undefined;
      if (id && pendingRequests.has(id)) {
        const pending = pendingRequests.get(id)!;
        clearTimeout(pending.timeout);
        pendingRequests.delete(id);
        pending.resolve(message);
        return;
      }

      if (rec.command === 'NotifyKeyEvent') {
        const msgPayload = typeof rec.message === 'string' ? JSON.parse(rec.message as string) : rec.message;
        eventEmitter.emit('keyEvent', msgPayload);
        return;
      }
    }

    const buffer = messageBuffers.get(bufferKey);
    if (buffer) {
      buffer.push(message);
      if (buffer.length > 1000) {
        buffer.shift();
      }
    }
  }

  return {
    eventEmitter,
    handleMessage,
    messageBuffers,
    pendingRequests,
    on(event: 'keyEvent', listener: (data: any) => void) {
      eventEmitter.on(event, listener);
      return this;
    },
    off(event: 'keyEvent', listener: (data: any) => void) {
      eventEmitter.off(event, listener);
      return this;
    },
  };
}

describe('HosannaDebuggerClient event subscription', () => {
  let client: ReturnType<typeof createTestClient>;

  beforeEach(() => {
    client = createTestClient();
  });

  it('should emit keyEvent when NotifyKeyEvent message arrives with object payload', () => {
    const listener = vi.fn();
    client.on('keyEvent', listener);

    client.handleMessage('__extension__', {
      command: 'NotifyKeyEvent',
      message: { key: 'Select', id: 'myButton', _hid: 'hid_123', name: 'Button' },
    });

    expect(listener).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledWith({
      key: 'Select',
      id: 'myButton',
      _hid: 'hid_123',
      name: 'Button',
    });
  });

  it('should emit keyEvent when NotifyKeyEvent message arrives with stringified payload', () => {
    const listener = vi.fn();
    client.on('keyEvent', listener);

    client.handleMessage('__extension__', {
      command: 'NotifyKeyEvent',
      message: JSON.stringify({ key: 'Down', id: 'navItem', _hid: 'hid_456', name: 'NavItem' }),
    });

    expect(listener).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledWith({
      key: 'Down',
      id: 'navItem',
      _hid: 'hid_456',
      name: 'NavItem',
    });
  });

  it('should not buffer NotifyKeyEvent messages', () => {
    const listener = vi.fn();
    client.on('keyEvent', listener);

    client.handleMessage('__extension__', {
      command: 'NotifyKeyEvent',
      message: { key: 'Left', id: '', _hid: '', name: '' },
    });

    const buffer = client.messageBuffers.get('__extension__')!;
    expect(buffer).toHaveLength(0);
    expect(listener).toHaveBeenCalledOnce();
  });

  it('should not emit keyEvent for non-NotifyKeyEvent commands', () => {
    const listener = vi.fn();
    client.on('keyEvent', listener);

    client.handleMessage('__extension__', {
      command: 'GetFocusedView',
      id: 'req_1',
      message: { id: 'someView', _hid: 'hid_789', name: 'SomeView' },
    });

    expect(listener).not.toHaveBeenCalled();
  });

  it('should still resolve pending requests normally', () => {
    const resolveFn = vi.fn();
    const rejectFn = vi.fn();
    const timeout = setTimeout(() => {}, 30000);

    client.pendingRequests.set('req_42', { resolve: resolveFn, reject: rejectFn, timeout });

    client.handleMessage('__extension__', {
      id: 'req_42',
      command: 'GetFocusedView',
      message: { id: 'focused', _hid: 'hid_100', name: 'FocusedView' },
    });

    expect(resolveFn).toHaveBeenCalledOnce();
    expect(client.pendingRequests.has('req_42')).toBe(false);
    clearTimeout(timeout);
  });

  it('should support off() to remove listeners', () => {
    const listener = vi.fn();
    client.on('keyEvent', listener);
    client.off('keyEvent', listener);

    client.handleMessage('__extension__', {
      command: 'NotifyKeyEvent',
      message: { key: 'Up', id: '', _hid: '', name: '' },
    });

    expect(listener).not.toHaveBeenCalled();
  });

  it('should support multiple listeners', () => {
    const listener1 = vi.fn();
    const listener2 = vi.fn();
    client.on('keyEvent', listener1);
    client.on('keyEvent', listener2);

    client.handleMessage('__extension__', {
      command: 'NotifyKeyEvent',
      message: { key: 'Right', id: 'btn', _hid: 'h1', name: 'Btn' },
    });

    expect(listener1).toHaveBeenCalledOnce();
    expect(listener2).toHaveBeenCalledOnce();
  });

  it('should buffer non-NotifyKeyEvent messages without id', () => {
    client.handleMessage('__extension__', {
      command: 'SomeOtherEvent',
      message: { data: 'test' },
    });

    const buffer = client.messageBuffers.get('__extension__')!;
    expect(buffer).toHaveLength(1);
  });
});
