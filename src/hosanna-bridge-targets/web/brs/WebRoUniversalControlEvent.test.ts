import { describe, expect, it } from 'vitest';
import { WebRoUniversalControlEvent } from './WebRoUniversalControlEvent';

describe('WebRoUniversalControlEvent', () => {
  it('maps press, release, and held codes', () => {
    const press = new WebRoUniversalControlEvent(2);
    const release = new WebRoUniversalControlEvent(102);
    const held = new WebRoUniversalControlEvent(1002);

    expect(press.GetInt()).toBe(2);
    expect(press.GetKey()).toBe(2);
    expect(press.IsPress()).toBe(true);
    expect(release.IsRelease()).toBe(true);
    expect(release.GetKey()).toBe(2);
    expect(held.IsHeld()).toBe(true);
    expect(held.GetKey()).toBe(2);
  });
});
