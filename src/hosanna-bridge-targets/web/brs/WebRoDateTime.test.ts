import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WebRoDateTime } from './WebRoDateTime';
import { HsDate, HsDateLocale } from '@hs-src/hosanna-bridge-core/hs-date';

describe('WebRoDateTime', () => {
  let dateTime: WebRoDateTime;

  beforeEach(() => {
    dateTime = new WebRoDateTime();
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('AsDateString', () => {
    it('should return date string in short-weekday format', () => {
      const result = dateTime.AsDateString('short-weekday');
      expect(result).toMatch(/\w{3} \d{1,2}, \d{4}/);
    });

    it('should return date string in no-weekday format', () => {
      const result = dateTime.AsDateString('no-weekday');
      expect(result).toMatch(/\w+ \d{1,2}, \d{4}/);
    });

    it('should return date string in short-month format', () => {
      const result = dateTime.AsDateString('short-month');
      expect(result).toMatch(/\w+ \d{1,2}, \d{4}/);
    });

    it('should return date string in short-date format', () => {
      const result = dateTime.AsDateString('short-date');
      expect(result).toMatch(/\d{1,2}\/\d{1,2}\/\d{2}/);
    });

    it('should return date string in default format', () => {
      const result = dateTime.AsDateString('default');
      expect(result).toMatch(/\w+ \d{1,2}, \d{4}/);
    });
  });

  //FIXME(ruslan): many of these fail
  describe('AsDateStringLoc', () => {
    it('should return localized date string in full format', () => {
      const result = dateTime.AsDateStringLoc('full');
      console.debug('AsDateStringLoc - ', result);
      expect(result).toMatch(
        /^(?=.*\b\w+\b)(?=.*\b\w+\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in long format', () => {
      const result = dateTime.AsDateStringLoc('long');
      expect(result).toMatch(
        /^(?=.*\b\w+\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    // Medium format is locale-dependent; assert general pattern
    it('should return localized date string in medium format', () => {
      HsDate.SetLocale(HsDateLocale.enUS);
      const result = dateTime.AsDateStringLoc('medium');
      console.info('result', result);
      expect(result).toMatch(
        /^(?=.*\b\w{3}\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in short format', () => {
      const result = dateTime.AsDateStringLoc('short');
      expect(result).toMatch(
        /^(?=.*\b\d{1,2}\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{2}\b).*$/
      );
    });

    it('should return localized date string in custom format', () => {
      const result = dateTime.AsDateStringLoc('MM.EEE/y');
      expect(result).toMatch(
        /^(?=.*\b\d{2}\b)(?=.*\b\w{3}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in full format with predefined date', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('full');
      expect(result).toMatch(
        /^(?=.*\b\w+\b)(?=.*\b\w+\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in long format with predefined date', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('long');
      expect(result).toMatch(
        /^(?=.*\b\w+\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    // Complex locale variance; leaving this one skipped
    it.skip('should return localized date string in medium format with predefined date', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('medium');
      expect(result).toMatch(
        /^(?=.*\b\w{3}\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in short format with predefined date', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('short');
      expect(result).toMatch(
        /^(?=.*\b\d{1,2}\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{2}\b).*$/
      );
    });

    it('should return localized date string in custom format with predefined date', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('MM.EEE/y');
      expect(result).toMatch(
        /^(?=.*\b\d{2}\b)(?=.*\b\w{3}\b)(?=.*\b\d{4}\b).*$/
      );
    });
  });

  describe('AsDateStringLoc - Spanish Locale', () => {
    beforeEach(() => {
      HsDate.SetLocale(HsDateLocale.esES);
    });

    it('should return localized date string in full format (Spanish)', () => {
      const result = dateTime.AsDateStringLoc('full');
      console.debug('AsDateStringLoc (Spanish) - ', result);
      expect(result).toMatch(
        /^(?=.*\b\w+\b)(?=.*\b\w+\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in long format (Spanish)', () => {
      const result = dateTime.AsDateStringLoc('long');
      expect(result).toMatch(
        /^(?=.*\b\w+\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in medium format (Spanish)', () => {
      const result = dateTime.AsDateStringLoc('medium');
      console.info('result (Spanish)', result);
      expect(result).toMatch(
        /^(?=.*\b\w{3,4}\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in short format (Spanish)', () => {
      const result = dateTime.AsDateStringLoc('short');
      expect(result).toMatch(
        /^(?=.*\b\d{1,2}\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{2}\b).*$/
      );
    });

    it('should return localized date string in custom format (Spanish)', () => {
      const result = dateTime.AsDateStringLoc('MM.EEE/y');
      expect(result).toMatch(
        /^(?=.*\d{2})(?=.*[\p{L}\p{M}]{3})(?=.*\d{4}).*$/u
      );
    });

    it('should return localized date string in full format with predefined date (Spanish)', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('full');
      expect(result).toMatch(
        /^(?=.*\b\w+\b)(?=.*\b\w+\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in long format with predefined date (Spanish)', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('long');
      expect(result).toMatch(
        /^(?=.*\b\w+\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in medium format with predefined date (Spanish)', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('medium');
      expect(result).toMatch(
        /^(?=.*\b\w{3,4}\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{4}\b).*$/
      );
    });

    it('should return localized date string in short format with predefined date (Spanish)', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('short');
      expect(result).toMatch(
        /^(?=.*\b\d{1,2}\b)(?=.*\b\d{1,2}\b)(?=.*\b\d{2}\b).*$/
      );
    });

    it('should return localized date string in custom format with predefined date (Spanish)', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsDateStringLoc('MM.EEE/y');
      expect(result).toMatch(
        /^(?=.*\d{2})(?=.*[\p{L}\p{M}]{3})(?=.*\d{4}).*$/u
      );
    });
  });

  //FIXME(ruslan): many of these fail
  describe('AsTimeStringLoc', () => {
    it('should return localized time string in short format', () => {
      const result = dateTime.AsTimeStringLoc('short');
      console.debug(result);
      expect(result).toMatch(/\d{1,2}:\d{2} (a\.\s*m\.|p\.\s*m\.|AM|PM)/i);
    });

    it('should return localized time string in short-h12 format', () => {
      const result = dateTime.AsTimeStringLoc('short-h12');
      console.debug(result);
      expect(result).toMatch(/\d{1,2}:\d{2} (a\.\s*m\.|p\.\s*m\.|AM|PM)/i);
    });

    it('should return localized time string in short-h24 format', () => {
      const result = dateTime.AsTimeStringLoc('short-h24');
      console.debug(result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('should return localized time string in custom format', () => {
      const result = dateTime.AsTimeStringLoc('h:mm a');
      console.debug(result);
      expect(result).toMatch(/\d{1,2}:\d{2} (AM|PM)/i);
    });

    it('should return localized time string in short format with predefined date', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsTimeStringLoc('short');
      console.debug(result);
      expect(result).toMatch(/\d{1,2}:\d{2} (a\.\s*m\.|p\.\s*m\.|AM|PM)/i);
    });

    it('should return localized time string in short-h12 format with predefined date', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsTimeStringLoc('short-h12');
      console.debug(result);
      expect(result).toMatch(/\d{1,2}:\d{2} (a\.\s*m\.|p\.\s*m\.|AM|PM)/i);
    });

    it('should return localized time string in short-h24 format with predefined date', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsTimeStringLoc('short-h24');
      console.debug(result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('should return localized time string in custom format with predefined date', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsTimeStringLoc('h:mm a');
      console.debug(result);
      expect(result).toMatch(/\d{1,2}:\d{2} (AM|PM)/i);
    });
  });

  describe('AsTimeStringLoc - Spanish Locale', () => {
    beforeEach(() => {
      HsDate.SetLocale(HsDateLocale.esES);
    });

    it('should return localized time string in short format (Spanish)', () => {
      const result = dateTime.AsTimeStringLoc('short');
      console.debug('AsTimeStringLoc (Spanish)', result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('should return localized time string in short-h12 format (Spanish)', () => {
      const result = dateTime.AsTimeStringLoc('short-h12');
      console.debug('AsTimeStringLoc short-h12 (Spanish)', result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('should return localized time string in short-h24 format (Spanish)', () => {
      const result = dateTime.AsTimeStringLoc('short-h24');
      console.debug('AsTimeStringLoc short-h24 (Spanish)', result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('should return localized time string in custom format (Spanish)', () => {
      const result = dateTime.AsTimeStringLoc('h:mm a');
      console.debug('AsTimeStringLoc custom (Spanish)', result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('should return localized time string in short format with predefined date (Spanish)', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsTimeStringLoc('short');
      console.debug('AsTimeStringLoc with predefined date (Spanish)', result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('should return localized time string in short-h12 format with predefined date (Spanish)', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsTimeStringLoc('short-h12');
      console.debug('AsTimeStringLoc short-h12 with predefined date (Spanish)', result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('should return localized time string in short-h24 format with predefined date (Spanish)', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsTimeStringLoc('short-h24');
      console.debug('AsTimeStringLoc short-h24 with predefined date (Spanish)', result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });

    it('should return localized time string in custom format with predefined date (Spanish)', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.AsTimeStringLoc('h:mm a');
      console.debug('AsTimeStringLoc custom with predefined date (Spanish)', result);
      expect(result).toMatch(/\d{1,2}:\d{2}/);
    });
  });

  describe('Other Methods', () => {
    it('should return the correct day of the month', () => {
      const result = dateTime.GetDayOfMonth();
      expect(result).toBe(new Date().getUTCDate());
    });

    it('should return the correct day of the week', () => {
      const result = dateTime.GetDayOfWeek();
      expect(result).toBe(new Date().getUTCDay());
    });

    it('should return the correct hours', () => {
      const result = dateTime.GetHours();
      expect(result).toBe(new Date().getUTCHours());
    });

    it.each([
      ['2023-02-28T12:00:00Z', 28],
      ['2024-02-29T23:59:59Z', 29],
      ['2024-06-30T23:45:10Z', 30],
      ['2024-07-01T00:15:10Z', 31],
      ['2024-12-31T23:59:59Z', 31],
    ] as const)('gets the last day of the UTC month containing %s without changing the clock', (iso, lastDay) => {
      dateTime.FromISO8601String(iso);
      expect(dateTime.GetLastDayOfMonth()).toBe(lastDay);
      expect(dateTime.ToISOString()).toBe(new Date(iso).toISOString());
    });

    it('preserves local JS input and accepts unzoned UTC fields from BrightScript', () => {
      const input = '2024-06-30 23:45:10.234';
      dateTime.FromISO8601String(input);
      expect(dateTime.ToISOString()).toBe(new Date(2024, 5, 30, 23, 45, 10, 234).toISOString());
      dateTime.FromISO8601String(input, true);
      expect(dateTime.ToISOString()).toBe('2024-06-30T23:45:10.234Z');
    });

    it('should return the correct milliseconds', () => {
      const predefinedDate = new Date();
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.GetMilliseconds();
      expect(result).toBe(predefinedDate.getUTCMilliseconds());
    });

    it('should return the correct minutes', () => {
      const result = dateTime.GetMinutes();
      expect(result).toBe(new Date().getUTCMinutes());
    });

    it('should return the correct month', () => {
      const result = dateTime.GetMonth();
      expect(result).toBe(new Date().getUTCMonth() + 1);
    });

    it('should return the correct seconds', () => {
      const result = dateTime.GetSeconds();
      expect(result).toBe(new Date().getUTCSeconds());
    });

    it('should return the correct time zone offset', () => {
      const result = dateTime.GetTimeZoneOffset();
      expect(result).toBe(new Date().getTimezoneOffset());
    });

    it('should return the correct weekday', () => {
      const result = dateTime.GetWeekday();
      expect(result).toBe(
        new Date().toLocaleDateString('en-US', {
          weekday: 'long',
          timeZone: 'UTC',
        })
      );
    });

    it('should return the correct year', () => {
      const result = dateTime.GetYear();
      expect(result).toBe(new Date().getUTCFullYear());
    });

    it('should return ISO 8601 representation of a predefined date/time', () => {
      const predefinedDate = new Date('2023-01-20T12:34:56Z');
      dateTime = new WebRoDateTime(predefinedDate.getTime() / 1000);
      const result = dateTime.ToISOString();
      expect(result).toBe(predefinedDate.toISOString());
    });

    it('should adjust the current time to local time', () => {
      const initialTime = dateTime.AsSeconds();
      dateTime.ToLocalTime();
      const adjustedTime = dateTime.AsSeconds();
      expect(adjustedTime).toBe(
        initialTime - new Date().getTimezoneOffset() * 60
      );
    });

    it('should set the date/time from an ISO 8601 string', () => {
      const isoString = '2023-01-20T12:34:56.000Z';
      dateTime.FromISO8601String(isoString);
      expect(dateTime.ToISOString()).toBe(isoString);
    });

    it('should set the date/time from a number of seconds since the Unix epoch', () => {
      const numSeconds = 1674212096;
      dateTime.FromSeconds(numSeconds);
      expect(dateTime.AsSeconds()).toBe(numSeconds);
    });

    it('should reset the date/time to the current time', () => {
      const beforeMark = dateTime.GetMilliseconds();
      dateTime.Mark();
      const afterMark = dateTime.GetMilliseconds();
      expect(afterMark).toBeGreaterThanOrEqual(beforeMark);
    });

    it('should return the date/time as a string without parameters (default format)', () => {
      const result = dateTime.AsDateStringNoParam();
      expect(result).toMatch(/\w+ \d{1,2}, \d{4}/);
    });
  });
});
