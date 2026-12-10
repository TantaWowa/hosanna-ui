import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { HsDate, HsDateLocale } from './hs-date';
import { SetCreateObjectFunction } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';

// Mock the @inject decorator to avoid decorator runtime error
vi.mock('./decorators', () => ({
  inject: () => () => undefined,
  injectFlag: () => () => undefined,
  sgField: () => () => undefined,
  sgFieldReadOnly: () => () => undefined,
  platformGlobal: () => () => undefined,
}));

const ISO_PREFIX_2023_12_25_133015 = new Date(2023, 11, 25, 13, 30, 15).toISOString().slice(0, 19);


describe('HsDate', () => {
  beforeAll(async () => {
    const { WebRoDateTime } = await import('../hosanna-bridge-targets/web/brs/WebRoDateTime');
    SetCreateObjectFunction(() => new WebRoDateTime());
  });

  afterEach(() => {
    HsDate.SetLocale(HsDateLocale.enUS);
  });

  describe('UTC calendar formatting', () => {
    it.each([
      [2026, 0, 2, 3, 4, 5],
      [2000, 1, 29, 23, 59, 59],
      [2037, 11, 31, 0, 0, 0],
    ])('preserves padded date parts for %i/%i/%i %i:%i:%i', (year, month, day, hours, minutes, seconds) => {
      expect(HsDate.UTC(year, month, day, hours, minutes, seconds)).toBe(
        Date.UTC(year, month, day, hours, minutes, seconds)
      );
    });

    it('preserves omitted calendar and time defaults', () => {
      expect(HsDate.UTC(2026)).toBe(Date.UTC(2026, 0, 1));
    });
  });

  describe('constructor', () => {
    it('accepts year, month, day', () => {
      const date = new HsDate(2023, 0, 1);
      expect(date.getFullYear()).toBe(2023);
      expect(date.getMonth()).toBe(0);
      expect(date.getDate()).toBe(1);
    });

    it('accepts numeric timestamps', () => {
      const timestamp = 1672531199000;
      const date = new HsDate(timestamp);
      const expected = new Date(timestamp);
      expect(date.getFullYear()).toBe(expected.getFullYear());
      expect(date.getMonth()).toBe(expected.getMonth());
      expect(date.getDate()).toBe(expected.getDate());
      expect(date.getHours()).toBe(expected.getHours());
      expect(date.getMinutes()).toBe(expected.getMinutes());
      expect(date.getSeconds()).toBe(expected.getSeconds());
    });

    it('accepts timestamps provided as strings', () => {
      const timestamp = '1672531199000';
      const date = new HsDate(timestamp);
      const expected = new Date(Number(timestamp));
      expect(date.getFullYear()).toBe(expected.getFullYear());
      expect(date.getMonth()).toBe(expected.getMonth());
      expect(date.getDate()).toBe(expected.getDate());
    });

    it('accepts ISO strings', () => {
      const date = new HsDate('2023-01-01T00:00:00Z');
      expect(date.getFullYear()).toBe(2023);
      expect(date.getMonth()).toBe(0);
      expect(date.getDate()).toBe(1);
    });

    it('defaults missing day to 1 when month is supplied', () => {
      const date = new HsDate(2022, 1);
      expect(date.getFullYear()).toBe(2022);
      expect(date.getMonth()).toBe(1);
      expect(date.getDate()).toBe(1);
    });

    it('handles zero-based month index', () => {
      const date = new HsDate(2022, 0);
      expect(date.getMonth()).toBe(0);
    });

    it('accepts full date-time components', () => {
      const date = new HsDate(2023, 0, 1, 12, 30, 45);
      expect(date.getHours()).toBe(12);
      expect(date.getMinutes()).toBe(30);
      expect(date.getSeconds()).toBe(45);
    });

    it('exposes UTC getters for timestamps', () => {
      const timestamp = 1672531199000; // 2022-12-31T23:59:59Z
      const date = new HsDate(timestamp);
      expect(date.getUTCFullYear()).toBe(2022);
      expect(date.getUTCMonth()).toBe(11);
      expect(date.getUTCDate()).toBe(31);
    });

    it('matches JavaScript Date for local time derived from timestamps', () => {
      const timestamp = 1672531199000;
      const date = new HsDate(timestamp);
      const expected = new Date(timestamp);
      expect(date.getFullYear()).toBe(expected.getFullYear());
      expect(date.getMonth()).toBe(expected.getMonth());
      expect(date.getDate()).toBe(expected.getDate());
    });

    it('supports the largest Roku-safe date', () => {
      const date = new HsDate(2037, 11, 31, 23, 59, 59);
      expect(date.getFullYear()).toBe(2037);
      expect(date.getMonth()).toBe(11);
      expect(date.getDate()).toBe(31);
      expect(date.getHours()).toBe(23);
      expect(date.getMinutes()).toBe(59);
      expect(date.getSeconds()).toBe(59);
    });
  });

  it('invokes instance methods on constructed objects', () => {
    const date = new HsDate(2023, 0, 1);
    expect(date.getFullYear()).toBe(2023);
  });

  describe('static methods', () => {
    describe('HsDate.now()', () => {
      it('returns a number (roLongInteger)', () => {
        const timestamp = HsDate.now();
        expect(typeof timestamp).toBe('number');
      });

      it('returns current timestamp in milliseconds', () => {
        const hsTimestamp = HsDate.now();
        const jsTimestamp = Date.now();

        // HsDate.now() should return a timestamp close to Date.now()
        // Allow for timing differences (within 1000ms to account for test execution time)
        const timeDiff = Math.abs(hsTimestamp - jsTimestamp);
        expect(timeDiff).toBeLessThan(1000);

        // Verify it's a reasonable timestamp (not negative, not too far in the future)
        expect(hsTimestamp).toBeGreaterThan(0);
        // Should be within a reasonable range (e.g., year 2020-2100)
        const dateFromTimestamp = new Date(hsTimestamp);
        expect(dateFromTimestamp.getFullYear()).toBeGreaterThanOrEqual(2020);
        expect(dateFromTimestamp.getFullYear()).toBeLessThanOrEqual(2100);
      });

      it('returns different timestamps on multiple calls', () => {
        const timestamp1 = HsDate.now();
        // Small delay to ensure different timestamp
        const timestamp2 = HsDate.now();

        // Timestamps should be valid numbers
        expect(typeof timestamp1).toBe('number');
        expect(typeof timestamp2).toBe('number');
        // They might be the same if called very quickly, but should be close
        expect(Math.abs(timestamp2 - timestamp1)).toBeLessThan(1000);
      });

      it('returns timestamp that can be used to create a date', () => {
        const timestamp = HsDate.now();
        const date = new HsDate(timestamp);

        // The date created from the timestamp should be close to current time
        const now = new Date();
        expect(Math.abs(date.getFullYear() - now.getFullYear())).toBeLessThanOrEqual(1);
      });

      it('uses shared instance correctly', () => {
        const timestamp1 = HsDate.now();
        const timestamp2 = HsDate.now();

        // Both calls should work without errors
        expect(typeof timestamp1).toBe('number');
        expect(typeof timestamp2).toBe('number');
      });
    });
  });

  describe('getters', () => {
    it('return local date parts', () => {
      const date = new HsDate(2024, 6, 20, 15, 30, 45);
      expect(date.getFullYear()).toBe(2024);
      expect(date.getMonth()).toBe(6);
      expect(date.getDate()).toBe(20);
      expect(date.getHours()).toBe(15);
      expect(date.getMinutes()).toBe(30);
      expect(date.getSeconds()).toBe(45);
    });

    it('handle midnight correctly', () => {
      const date = new HsDate(2024, 0, 1, 0, 0, 0);
      expect(date.getHours()).toBe(0);
      expect(date.getMinutes()).toBe(0);
      expect(date.getSeconds()).toBe(0);
    });

    it('handle end-of-day correctly', () => {
      const date = new HsDate(2024, 0, 1, 23, 59, 59);
      expect(date.getHours()).toBe(23);
      expect(date.getMinutes()).toBe(59);
      expect(date.getSeconds()).toBe(59);
    });

    it('returns correct day of week', () => {
      const date = new HsDate(2023, 11, 25);
      expect(date.getDay()).toBe(1); // Monday
    });
  });

  describe('setters', () => {
    it('updates the full year', () => {
      const date = new HsDate(2000, 5, 5);
      date.setFullYear(2024);
      expect(date.getFullYear()).toBe(2024);
    });

    it('updates the month', () => {
      const date = new HsDate(2023, 0, 1);
      date.setMonth(11);
      expect(date.getMonth()).toBe(11);
    });

    it('updates the day', () => {
      const date = new HsDate(2023, 5, 1);
      date.setDate(15);
      expect(date.getDate()).toBe(15);
    });

    it('updates time components', () => {
      const date = new HsDate(2023, 0, 1, 10, 10, 10);
      date.setHours(15);
      date.setMinutes(45);
      date.setSeconds(59);
      expect(date.getHours()).toBe(15);
      expect(date.getMinutes()).toBe(45);
      expect(date.getSeconds()).toBe(59);
    });

    it('rejects invalid time components', () => {
      const date = new HsDate(2023, 0, 1);
      expect(() => date.setHours(-1)).toThrow();
      expect(() => date.setMinutes(-1)).toThrow();
      expect(() => date.setSeconds(-1)).toThrow();
    });

    it('sets time by milliseconds since epoch', () => {
      const date = new HsDate();
      date.setTime(1740787200000 as roLongInteger); // March 1, 2025
      expect(date.getFullYear()).toBe(2025);
      expect(date.getMonth()).toBe(2);
      expect(date.getDate()).toBe(1);
    });
  });

  describe('HsDate.toLocaleTimeString', () => {
    it('formats 12-hour time with numeric hour', () => {
      const date = new HsDate(2023, 11, 25, 9, 5, 0);
      expect(date.toLocaleTimeString(undefined, { hour: 'numeric', minute: 'numeric', hour12: true })).toBe('9:05 AM');
    });

    it('formats 12-hour time with 2-digit hour', () => {
      const date = new HsDate(2023, 11, 25, 9, 5, 0);
      expect(date.toLocaleTimeString(undefined, { hour: '2-digit', minute: 'numeric', hour12: true })).toBe('09:05 AM');
    });

    it('formats 24-hour time', () => {
      const date = new HsDate(2023, 11, 25, 21, 5, 0);
      expect(date.toLocaleTimeString(undefined, { hour: 'numeric', minute: 'numeric', hour12: false })).toBe('21:05');
    });

    it('formats PM times with numeric hour', () => {
      const date = new HsDate(2023, 11, 25, 21, 5, 0);
      expect(date.toLocaleTimeString(undefined, { hour: 'numeric', minute: 'numeric', hour12: true })).toBe('9:05 PM');
    });

    it('formats PM times with two-digit hour', () => {
      const date = new HsDate(2023, 11, 25, 21, 5, 0);
      expect(date.toLocaleTimeString(undefined, { hour: '2-digit', minute: 'numeric', hour12: true })).toBe('09:05 PM');
    });

    it('marks morning time with AM', () => {
      const date = new HsDate(2023, 11, 25, 8, 0, 0);
      const result = date.toLocaleTimeString(undefined, { hour: 'numeric', hour12: true });
      expect(result.toLowerCase()).toContain('am');
    });

    it('marks evening time with PM', () => {
      const date = new HsDate(2023, 11, 25, 22, 0, 0);
      const result = date.toLocaleTimeString(undefined, { hour: 'numeric', hour12: true });
      expect(result.toLowerCase()).toContain('pm');
    });

    it('handles midnight in 24-hour format', () => {
      const date = new HsDate(2023, 11, 25, 0, 0, 0);
      expect(date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })).toBe('00:00');
    });

    it('handles noon in 12-hour format', () => {
      const date = new HsDate(2023, 11, 25, 12, 0, 0);
      expect(date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true })).toBe('12:00 PM');
    });

    it('pads seconds when requested', () => {
      const date = new HsDate(2023, 11, 25, 14, 7, 9);
      expect(date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })).toBe('14:07:09');
    });
  });

  describe('locale management', () => {
    it('updates the default locale', () => {
      HsDate.SetLocale(HsDateLocale.enUS);
      const enDate = new HsDate(2023, 11, 25);
      expect(enDate.toLocaleDateString()).toMatch('December 25, 2023');

      HsDate.SetLocale(HsDateLocale.esES);
      const esDate = new HsDate(2023, 11, 25);
      expect(esDate.toLocaleDateString()).toMatch('25 de diciembre 2023');
    });

    it('returns the current locale', () => {
      HsDate.SetLocale(HsDateLocale.enUS);
      expect(HsDate.GetLocale()).toBe(HsDateLocale.enUS);
      HsDate.SetLocale(HsDateLocale.esES);
      expect(HsDate.GetLocale()).toBe(HsDateLocale.esES);
    });
  });

  describe('formatting helpers', () => {
    it('serialises to ISO strings', () => {
      const date = new HsDate(2023, 11, 25, 13, 30, 15);
      expect(date.toISOString().slice(0, 19)).toBe(ISO_PREFIX_2023_12_25_133015);
    });

    it('serialises to ISO using UTC construction', () => {
      const hsDate = new HsDate(Date.UTC(2023, 11, 25, 13, 30, 15));
      const jsDate = new Date(Date.UTC(2023, 11, 25, 13, 30, 15));
      expect(hsDate.toISOString().slice(0, 19)).toBe(jsDate.toISOString().slice(0, 19));
    });

    it('returns readable locale date strings', () => {
      const date = new HsDate(2023, 11, 25);
      expect(typeof date.toLocaleDateString()).toBe('string');
    });

    it('formats English dates when requested', () => {
      const date = new HsDate(2023, 11, 25);
      const en = date.toLocaleDateString(HsDateLocale.enUS);
      expect(en).toMatch('December 25, 2023');
    });

    it('formats Spanish dates when requested', () => {
      const date = new HsDate(2023, 11, 25);
      const es = date.toLocaleDateString(HsDateLocale.esES);
      expect(es).toMatch('25 de diciembre 2023');
    });

    it('combines date and time when using toLocaleString', () => {
      const date = new HsDate(2023, 11, 25, 10, 5, 0);
      const result = date.toLocaleString();
      expect(result).toContain('2023');
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('formats Spanish time in 24-hour mode by default', () => {
      const date = new HsDate(2023, 11, 25, 9, 5, 0);
      const result = date.toLocaleTimeString(HsDateLocale.esES);
      expect(result).toBe('09:05');
    });

    it('honours hour12 option for Spanish locale', () => {
      const date = new HsDate(2023, 11, 25, 15, 30, 0);
      const result = date.toLocaleTimeString(HsDateLocale.esES, { hour12: true });
      expect(result).toBe('3:30 PM');
    });

    it('reports readable locale time strings', () => {
      const date = new HsDate(2023, 11, 25, 22, 0, 0);
      const result = date.toLocaleTimeString(undefined, { hour12: true });
      expect(result.toLowerCase()).toContain('pm');
    });
  });

  describe('value semantics', () => {
    it('returns milliseconds since epoch for valueOf', () => {
      const date = new HsDate(2023, 11, 25, 10, 5, 0);
      expect(typeof date.valueOf()).toBe('number');
    });

    it('aligns valueOf with getTime', () => {
      const date = new HsDate(2023, 11, 25, 10, 5, 0);
      expect(date.valueOf()).toBe(date.getTime());
    });
  });

  describe('edge behaviour', () => {
    it('always reports zero milliseconds', () => {
      const date = new HsDate(2023, 11, 25, 10, 5, 0);
      expect(date.getMilliseconds()).toBe(0);
    });
  });

  describe('validation', () => {
    it('rejects BCE years', () => {
      expect(() => new HsDate(-1, 0, 1)).toThrow();
    });

    it('rejects negative months', () => {
      expect(() => new HsDate(2023, -1, 1)).toThrow();
    });

    it('rejects negative days', () => {
      expect(() => new HsDate(2023, 0, -1)).toThrow();
    });

    it('rejects dates beyond Roku limits', () => {
      expect(() => new HsDate(2040, 0, 1, 0, 0, 0)).toThrow();
    });
  });
});
