import { describe, expect, it } from 'vitest';
import { VIDEO_CAPTURE_PLATFORMS } from './mcp-tools';

describe('video capture MCP platform contract', () => {
  it('offers only Roku and its browser emulator', () => {
    expect(VIDEO_CAPTURE_PLATFORMS).toEqual(['roku', 'web']);
  });
});
