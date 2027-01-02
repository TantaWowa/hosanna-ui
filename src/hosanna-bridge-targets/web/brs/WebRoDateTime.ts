import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { ISGRODateTime } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';

let _dayjsInitialized = false;
function ensureDayjsInitialized() {
  if (!_dayjsInitialized) {
    dayjs.extend(utc);
    dayjs.extend(customParseFormat);
    _dayjsInitialized = true;
  }
}


export class WebRoDateTime extends WebBrsComponent implements ISGRODateTime {
  private markTime: number;

  constructor(seconds?: number) {
    super("roDateTime")
    ensureDayjsInitialized();

    this.markTime = seconds ? seconds * 1000 : Date.now();
  }

  // Keep integer milliseconds intact when a Task receives its own clock.
  clone(): WebRoDateTime {
    const copy = new WebRoDateTime();
    copy.markTime = this.markTime;
    return copy;
  }

  // Reset the date/time to the current time
  Mark(): void {
    this.markTime = Date.now();
  }

  // Return the date/time as a formatted string
  AsDateString(format: string): string {
    const date = new Date(this.markTime);
    switch (format) {
      case "short-weekday":
        return date.toLocaleDateString("en-US", { weekday: "short", year: "numeric", month: "long", day: "numeric" }).replace(",", "");
      case "no-weekday":
        return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
      case "short-month":
        return date.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "short", day: "numeric" }).replace(",", "");
      case "short-date":
        return date.toLocaleDateString("en-US", { year: "2-digit", month: "numeric", day: "numeric" });
      default:
        return date.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    }
  }

  // Returns the localized date of the device
  AsDateStringLoc(format: string): string {
    const date = new Date();
    const options = this.getDateFormatOptions(format);
    const locale = HsDate.GetLocale();

    if (options) {
      return date.toLocaleDateString(locale, options);
    } else {
      return this.customDateFormat(date, format);
    }
  }

  private getDateFormatOptions(format: string): Intl.DateTimeFormatOptions | null {
    switch (format) {
      case 'full':
        return { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
      case 'long':
        return { day: 'numeric', month: 'long', year: 'numeric' };
      case 'medium':
        return { year: 'numeric', month: 'short', day: 'numeric' };
      case 'short':
        return { year: '2-digit', month: 'numeric', day: 'numeric' };
      default:
        return null;
    }
  }

  private customDateFormat(date: Date, format: string): string {
    const locale = HsDate.GetLocale();
    const map: { [key: string]: string } = {
      'EEE': date.toLocaleDateString(locale, { weekday: 'short' }),
      'EEEE': date.toLocaleDateString(locale, { weekday: 'long' }),
      'd': date.getDate().toString(),
      'dd': date.getDate().toString().padStart(2, '0'),
      'M': (date.getMonth() + 1).toString(),
      'MM': (date.getMonth() + 1).toString().padStart(2, '0'),
      'MMM': date.toLocaleDateString(locale, { month: 'short' }),
      'MMMM': date.toLocaleDateString(locale, { month: 'long' }),
      'y': date.getFullYear().toString(),
      'yy': date.getFullYear().toString().slice(-2),
    };

    return format.replace(/EEEE|EEE|dd|d|MMMM|MMM|MM|M|yy|y/g, matched => map[matched]);
  }

  // Return the date/time as a string without parameters (default format)
  AsDateStringNoParam(): string {
    return this.AsDateString("long-date");
  }

  // Return the date/time as seconds since Unix epoch
  AsSeconds(): number {
    return Math.floor(this.markTime / 1000);
  }

  // Returns the localized time of the device
  AsTimeStringLoc(format: string): string {
    const date = new Date();
    const options = this.getTimeFormatOptions(format);
    const locale = HsDate.GetLocale();

    if (options) {
      return date.toLocaleTimeString(locale, options);
    } else {
      return this.customTimeFormat(date, format);
    }
  }

  private getTimeFormatOptions(format: string): Intl.DateTimeFormatOptions | null {
    switch (format) {
      case 'short':
        return { hour: 'numeric', minute: 'numeric', hour12: true };
      case 'short-h12':
        return { hour: 'numeric', minute: 'numeric', hour12: true };
      case 'short-h24':
        return { hour: 'numeric', minute: 'numeric', hour12: false };
      default:
        return null;
    }
  }

  private customTimeFormat(date: Date, format: string): string {
    const map: { [key: string]: string } = {
      'h': (date.getHours() % 12 || 12).toString(),
      'hh': (date.getHours() % 12 || 12).toString().padStart(2, '0'),
      'H': date.getHours().toString(),
      'HH': date.getHours().toString().padStart(2, '0'),
      'm': date.getMinutes().toString(),
      'mm': date.getMinutes().toString().padStart(2, '0'),
      'a': date.getHours() < 12 ? 'AM' : 'PM',
    };

    return format.replace(/hh|h|HH|H|mm|m|a/g, matched => map[matched]);
  }

  // HsDate passes local constructor fields without a zone. Native BrightScript
  // instead treats those same fields as UTC until ToLocalTime is called.
  FromISO8601String(dateString: string, assumeUtc = false): void {
    const dateParsed = assumeUtc ? dayjs.utc(dateString, undefined, true) : dayjs(dateString, undefined, true);
    this.markTime = dateParsed.isValid() ? dateParsed.toDate().getTime() : 0;
  }

  // Set the date/time from a number of seconds since the Unix epoch
  FromSeconds(numSeconds: number): void {
    this.markTime = numSeconds * 1000;
  }

  // Get day of the month
  GetDayOfMonth(): number {
    return new Date(this.markTime).getUTCDate();
  }

  // Get day of the week
  GetDayOfWeek(): number {
    return new Date(this.markTime).getUTCDay();
  }

  // Get the hour of the day
  GetHours(): number {
    return new Date(this.markTime).getUTCHours();
  }

  // Get the last day of the month
  GetLastDayOfMonth(): number {
    const date = new Date(this.markTime);
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    return date.getUTCDate();
  }

  // Get milliseconds
  GetMilliseconds(): number {
    return new Date(this.markTime).getUTCMilliseconds();
  }

  // Get minutes
  GetMinutes(): number {
    return new Date(this.markTime).getUTCMinutes();
  }

  // Get month
  GetMonth(): number {
    return new Date(this.markTime).getUTCMonth() + 1; // 1-based
  }

  // Get seconds
  GetSeconds(): number {
    return new Date(this.markTime).getUTCSeconds();
  }

  // The current system offset is independent of the stored date.
  GetTimeZoneOffset(): number {
    return new Date().getTimezoneOffset();
  }

  // Get the weekday as a string
  GetWeekday(): string {
    return new Date(this.markTime).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  }

  // Get the year
  GetYear(): number {
    return new Date(this.markTime).getUTCFullYear();
  }

  // Returns an ISO 8601 representation of the date/time value with milliseconds precision
  ToISOString(): string {
    return new Date(this.markTime).toISOString();
  }

  // Adjust the current time to local time
  ToLocalTime(): void {
    this.markTime -= new Date(this.markTime).getTimezoneOffset() * 60000;
  }
}
