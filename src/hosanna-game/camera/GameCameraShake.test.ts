import { describe, expect, it } from 'vitest';
import { GameCameraShake } from './GameCameraShake';

describe('GameCameraShake', () => {
  it('is inert until kicked or driven', () => {
    const shake = new GameCameraShake();
    shake.update(16);
    expect(shake.isActive()).toBe(false);
    expect(shake.getOffsetX()).toBe(0);
    expect(shake.getOffsetY()).toBe(0);
  });

  it('kicks produce bounded offsets that decay to rest over the duration', () => {
    const shake = new GameCameraShake({ amplitude: 7 });
    shake.kick(1, 300);
    let sawOffset = false;
    for (let i = 0; i < 18; i++) {
      shake.update(16);
      expect(Math.abs(shake.getOffsetX())).toBeLessThanOrEqual(7);
      expect(Math.abs(shake.getOffsetY())).toBeLessThanOrEqual(7);
      if (shake.getOffsetX() !== 0 || shake.getOffsetY() !== 0) {
        sawOffset = true;
      }
    }
    expect(sawOffset).toBe(true);
    shake.update(16);
    expect(shake.isActive()).toBe(false);
    expect(shake.getOffsetX()).toBe(0);
    expect(shake.getOffsetY()).toBe(0);
  });

  it('a weaker kick never downgrades a stronger one in flight', () => {
    const shake = new GameCameraShake();
    shake.kick(1, 1000);
    shake.update(16);
    const strongIntensity = shake.getIntensity();
    shake.kick(0.2, 1000);
    shake.update(0);
    expect(shake.getIntensity()).toBeGreaterThanOrEqual(strongIntensity * 0.9);
  });

  it('a bigger-amplitude kick swings wider and is not cut short by a base kick', () => {
    const base = new GameCameraShake({ amplitude: 7 });
    base.kick(1, 300);
    base.update(40);
    const baseSwing = base.getSwing();

    const bomb = new GameCameraShake({ amplitude: 7 });
    bomb.kick(1, 900, 24);
    bomb.update(40);
    expect(bomb.getSwing()).toBeGreaterThan(baseSwing * 2);
    expect(Math.abs(bomb.getOffsetX())).toBeLessThanOrEqual(24);

    // A routine base-amplitude kick mid-decay must NOT downgrade the bomb.
    const swingBefore = bomb.getSwing();
    bomb.kick(1, 300);
    bomb.update(0);
    expect(bomb.getSwing()).toBeGreaterThanOrEqual(swingBefore * 0.95);
  });

  it('setIntensity drives offsets directly and combines with kicks via max', () => {
    const shake = new GameCameraShake({ amplitude: 10 });
    shake.setIntensity(0.5);
    shake.update(50);
    expect(shake.isActive()).toBe(true);
    expect(Math.abs(shake.getOffsetX())).toBeLessThanOrEqual(5);
    shake.kick(1, 200);
    expect(shake.getIntensity()).toBe(1);
    shake.setIntensity(0);
    shake.update(250);
    expect(shake.isActive()).toBe(false);
  });

  it('reduced-motion disable zeroes offsets while kicks still decay', () => {
    const shake = new GameCameraShake();
    shake.kick(1, 100);
    shake.setEnabled(false);
    shake.update(16);
    expect(shake.getOffsetX()).toBe(0);
    expect(shake.getOffsetY()).toBe(0);
    expect(shake.isActive()).toBe(false);
    shake.update(100);
    shake.setEnabled(true);
    shake.update(0);
    expect(shake.isActive()).toBe(false);
  });

  it('beginCamera/endCamera nudge and exactly restore the camera', () => {
    const shake = new GameCameraShake({ amplitude: 9 });
    shake.kick(1, 500);
    shake.update(40);
    const camera = { x: 120, y: 64 };
    shake.beginCamera(camera);
    expect(camera.x).toBe(120 + shake.getOffsetX());
    expect(camera.y).toBe(64 + shake.getOffsetY());
    // Double-begin must not stack.
    shake.beginCamera(camera);
    shake.endCamera(camera);
    expect(camera.x).toBe(120);
    expect(camera.y).toBe(64);
  });

  it('is deterministic: identical call sequences produce identical offsets', () => {
    const a = new GameCameraShake();
    const b = new GameCameraShake();
    a.kick(0.8, 400);
    b.kick(0.8, 400);
    for (let i = 0; i < 10; i++) {
      a.update(17);
      b.update(17);
      expect(a.getOffsetX()).toBe(b.getOffsetX());
      expect(a.getOffsetY()).toBe(b.getOffsetY());
    }
  });
});
