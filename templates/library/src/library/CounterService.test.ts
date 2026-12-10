import { describe, expect, it } from 'vitest';
import { CounterService } from './CounterService';

describe('CounterService', () => {
  it('increments, resets, and keeps instances independent', () => {
    const first = new CounterService();
    const second = new CounterService();
    expect(first.getCount()).toBe(0);
    expect(first.increment()).toBe(1);
    expect(first.increment()).toBe(2);
    expect(second.getCount()).toBe(0);
    first.reset();
    expect(first.getCount()).toBe(0);
    expect(first.increment()).toBe(1);
  });
});
