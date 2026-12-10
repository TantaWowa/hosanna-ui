import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { ISGITimeSpan } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';

dayjs.extend(utc);
dayjs.extend(customParseFormat);

export class WebRoTimespan extends WebBrsComponent implements ISGITimeSpan {
  private markTime: number;

  constructor() {
    super("roTimespan");
    this.markTime = Date.now();
    dayjs.extend(utc);
    dayjs.extend(customParseFormat);
  }

  /** Resets the timespan object to the current time */
  Mark(): void {
    this.markTime = Date.now();
  }

  /** Returns the total milliseconds from the mark time to now */
  TotalMilliseconds(): number {
    return Date.now() - this.markTime;
  }

  /** Returns the total seconds from the mark time to now */
  TotalSeconds(): number {
    return Math.floor((Date.now() - this.markTime) / 1000);
  }

  /** Parses an ISO8601 date and returns the number of seconds from now until the given date.
   * If the date is not a valid ISO8601 date string and can't be parsed, it returns 2077252342.
   */
  GetSecondsToISO8601Date(date: string): number {
    const defaultSeconds = 2077252342;
    const now = Date.now();

    const dateParsed = dayjs(date).utc();
    return dateParsed.isValid()
      ? Math.round((dateParsed.toDate().getTime() - now) / 1000)
      : defaultSeconds;
  }
}