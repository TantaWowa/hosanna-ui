import { describe, beforeEach, it, expect, vi } from 'vitest';
import { VirtualRoMessagePort } from './VirtualRoMessagePort';

describe('VirtualRoMessagePort', () => {
  let messagePort: VirtualRoMessagePort;

  beforeEach(() => {
    messagePort = new VirtualRoMessagePort();
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('Initialization', () => {
    it('should initialize with an empty message queue', () => {
      expect(messagePort['messageQueue']).toEqual([]);
    });
  });

  describe('Message Queue Operations', () => {
    it('should push a message to the queue', () => {
      const message = { type: 'test' };
      messagePort.pushMessage(message);
      expect(messagePort['messageQueue']).toContain(message);
    });

    it('should return and remove the first message from the queue with GetMessage', () => {
      const message1 = { type: 'test1' };
      const message2 = { type: 'test2' };
      messagePort.pushMessage(message1);
      messagePort.pushMessage(message2);
      expect(messagePort.GetMessage()).toBe(message1);
      expect(messagePort['messageQueue']).not.toContain(message1);
    });

    it('drains mixed bursts in order and drops consumed references before compaction', () => {
      const first = { consume: () => messagePort.pushMessage('from callback') };
      messagePort.pushMessage(first);
      for (let i = 0; i < 4096; i++) messagePort.pushMessage(i);
      messagePort.GetMessage().consume();
      expect(messagePort['messageQueue']).not.toContain(first);
      const received = [];
      for (let i = 0; i < 4096; i++) {
        if (i === 2048) {
          expect(messagePort.PeekMessage()).toBe(i);
          expect(messagePort['messageQueue'].length).toBeLessThan(4096);
          messagePort.pushMessage('last');
        }
        received.push(messagePort.GetMessage());
      }
      expect(received).toEqual(Array.from({ length: 4096 }, (_, index) => index));
      expect(messagePort.GetMessage()).toBe('from callback');
      expect(messagePort.GetMessage()).toBe('last');
      expect(messagePort.PeekMessage()).toBeNull();
      expect(messagePort.GetMessage()).toBeNull();
      expect(messagePort['messageQueue']).toHaveLength(0);
      messagePort.pushMessage(first);
      expect(messagePort.GetMessage()).toBe(first);
    });

    it('should return null if GetMessage is called on an empty queue', () => {
      expect(messagePort.GetMessage()).toBeNull();
    });

    it('should return the first message from the queue without removing it with PeekMessage', () => {
      const message = { type: 'test' };
      messagePort.pushMessage(message);
      expect(messagePort.PeekMessage()).toBe(message);
      expect(messagePort['messageQueue']).toContain(message);
    });
  });

  describe('Unsupported Operations', () => {
    it('should throw an error when WaitMessage is called', () => {
      expect(() => messagePort.WaitMessage(1000)).toThrowError('WaitMessage is not supported in the Web target');
    });
  });
});
