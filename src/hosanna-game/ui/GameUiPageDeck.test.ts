import { describe, expect, it } from 'vitest';
import { GameUiPageDeck } from './GameUiPageDeck';

describe('GameUiPageDeck', () => {
  it('clamps navigation and restores focus independently per page', () => {
    const deck = new GameUiPageDeck([{ id: 'course', title: 'Course' }, { id: 'routes', title: 'Routes' }]);
    deck.rememberFocus('seed');
    expect(deck.next()).toBe(true);
    deck.rememberFocus('dead-ends');
    expect(deck.label).toBe('Routes · 2/2');
    expect(deck.next()).toBe(false);
    expect(deck.previous()).toBe(true);
    expect(deck.rememberedFocus()).toBe('seed');
  });
});
