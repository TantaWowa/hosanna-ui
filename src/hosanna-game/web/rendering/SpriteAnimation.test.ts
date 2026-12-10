import { describe, expect, it } from 'vitest';
import { SpriteAnimation } from './SpriteAnimation';

describe('SpriteAnimation', () => {
  it('advances frames by frame rate', () => {
    const animation = new SpriteAnimation('walk', ['a', 'b', 'c'], 10);

    expect(animation.getCurrentFrame()).toBe('a');
    animation.update(100);
    expect(animation.getCurrentFrame()).toBe('b');
    animation.update(200);
    expect(animation.getCurrentFrame()).toBe('a');
  });
});
