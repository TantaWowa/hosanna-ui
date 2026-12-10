import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WebRoInput } from './WebRoInput';
import { WebRoMessagePort } from './WebRoMessagePort';

describe('WebRoInput', () => {
  let webRoInput: WebRoInput;

  beforeEach(() => {
    webRoInput = new WebRoInput();
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  it('should initialize with undefined port', () => {
    expect(webRoInput.GetMessagePort()).toBeUndefined();
  });

  it('should return true for EnableTransportEvents', () => {
    expect(webRoInput.EnableTransportEvents()).toBe(true);
  });

  it('should return true for EventResponse', () => {
    const aa = {}; // Mock event data
    expect(webRoInput.EventResponse(aa)).toBe(true);
  });

  it('should get and set the message port', () => {
    const port = new WebRoMessagePort();
    webRoInput.SetMessagePort(port);
    expect(webRoInput.GetMessagePort()).toBe(port);
  });
});
