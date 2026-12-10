import { describe, expect, it } from 'vitest';
import { NumberGame } from './NumberGame';

describe('NumberGame', () => {
  it('gives hints, scores a correct guess, and starts another round', () => {
    const game = new NumberGame();
    game.submit();
    expect(game.message).toBe('Try a higher number.');
    game.move(2);
    game.submit();
    expect(game.score).toBe(1);
    game.submit();
    expect(game.score).toBe(1);
    expect(game.message).toBe('Try a higher number.');
    game.move(1);
    game.submit();
    expect(game.score).toBe(2);
  });

  it('keeps guesses within 1 to 9 and reports a lower hint', () => {
    const game = new NumberGame();
    game.move(-20);
    expect(game.guess).toBe(1);
    game.move(20);
    expect(game.guess).toBe(9);
    game.submit();
    expect(game.message).toBe('Try a lower number.');
  });
});
