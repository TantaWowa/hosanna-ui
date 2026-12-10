import { describe, it, expect, beforeAll, vi } from 'vitest';
import { WebRoInputEvent } from './WebRoInputEvent';

describe('WebRoInputEvent', () => {
  beforeAll(() => {
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('constructor', () => {
    it('should create an instance with a random id and optional response', () => {
      const event = new WebRoInputEvent();
      expect(event).toBeInstanceOf(WebRoInputEvent);
      expect(event.IsInput()).toBe(false);

      const response = { key: 'value' };
      const eventWithResponse = new WebRoInputEvent(response);
      expect(eventWithResponse).toBeInstanceOf(WebRoInputEvent);
      expect(eventWithResponse.IsInput()).toBe(true);
    });
  });

  describe('GetInfo', () => {
    it('should return correct info object', () => {
      const event = new WebRoInputEvent();
      const info = event.GetInfo();
      expect(info).toHaveProperty('type', '');
      expect(info).toHaveProperty('id');
      expect(info).toHaveProperty('command', '');
      expect(info).toHaveProperty('direction', '');
      expect(info).toHaveProperty('duration', '');
    });
  });
});
