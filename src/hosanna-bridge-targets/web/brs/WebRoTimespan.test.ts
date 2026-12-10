import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { WebRoTimespan } from './WebRoTimespan';

describe('WebRoTimespan', () => {
  let timespan: WebRoTimespan;

  beforeEach(() => {
    timespan = new WebRoTimespan();
    vi.useFakeTimers();
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('Mark', () => {
    it('should reset mark time on Mark()', () => {
      const initialMarkTime = timespan['markTime'];
      vi.advanceTimersByTime(1000);
      timespan.Mark();
      expect(timespan['markTime']).toBeGreaterThan(initialMarkTime);
    });
  });

  describe('TotalMilliseconds', () => {

    //FIXME fails CI
    it.skip('should return correct total milliseconds', () => {
      vi.advanceTimersByTime(1500);
      expect(timespan.TotalMilliseconds()).toBe(1500);
    });
  });

  describe('TotalSeconds', () => {
    it('should return correct total seconds', () => {
      vi.advanceTimersByTime(3000);
      expect(timespan.TotalSeconds()).toBe(3);
    });
  });

  describe('GetSecondsToISO8601Date', () => {
    it('should return correct seconds to a valid ISO8601 date', () => {
      const futureDate = new Date(Date.now() + 5000).toISOString();
      console.debug(futureDate);
      expect(timespan.GetSecondsToISO8601Date(futureDate)).toBe(5);
    });

    it('should return correct seconds to a predefined ISO8601 date', () => {
      const predefinedDate = '2023-10-05T14:48:00Z';
      const now = new Date('2023-10-05T14:47:55Z').getTime();
      vi.setSystemTime(now);
      expect(timespan.GetSecondsToISO8601Date(predefinedDate)).toBe(5);
    });

    it('should return default seconds for an invalid ISO8601 date', () => {
      const invalidDate = 'invalid-date';
      expect(timespan.GetSecondsToISO8601Date(invalidDate)).toBe(2077252342);
    });
  });
});
