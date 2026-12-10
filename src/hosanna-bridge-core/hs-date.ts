import { ISGRODateTime, roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';

export type HsDateInit = string | number | HsDate | undefined | roLongInteger;

export enum HsDateLocale {
  enUS = 'en-US',
  esES = 'es-ES',
}

export type HSDateFormatOptions = {
  year?: 'numeric' | '2-digit';
  month?: 'numeric' | '2-digit' | 'long' | 'short';
  day?: 'numeric' | '2-digit';
  hour?: 'numeric' | '2-digit';
  minute?: 'numeric' | '2-digit';
  second?: 'numeric' | '2-digit';
  hour12?: boolean;
  timeZone?: string;
}

export class HsDate {
  private utcDate: ISGRODateTime;
  private localDate: ISGRODateTime;

  /********** STATIC PROPERTIES **********/
  private static _defaultLocaleValue: HsDateLocale | undefined;
  static get _defaultLocale(): HsDateLocale {
    if (HsDate._defaultLocaleValue === undefined) {
      HsDate._defaultLocaleValue = HsDateLocale.enUS;
    }
    return HsDate._defaultLocaleValue;
  }
  static set _defaultLocale(value: HsDateLocale) {
    HsDate._defaultLocaleValue = value;
  }
  static sharedDate: HsDate;

  /********** STATIC METHODS **********/

  /**
   * Sets the default locale for date formatting.
   * @param locale The locale to set.
   */
  static SetLocale(locale: HsDateLocale) {
    HsDate._defaultLocale = locale;

  }

  /**
   * Gets the current default locale.
   * @returns The current locale.
   */
  static GetLocale(): HsDateLocale {
    return HsDate._defaultLocale;

  }

  /**
   * Returns the current timestamp in milliseconds.
   * @returns Current time in ms.
   */
  static now(): roLongInteger {
    if (!HsDate.sharedDate) {
      HsDate.sharedDate = new HsDate();
    }
    HsDate.sharedDate.reset();
    return HsDate.sharedDate.getTime();
  }

  /**
   * Parses a date string and returns its timestamp in milliseconds.
   * @param dateString The date string to parse.
   * @returns Timestamp in ms.
   */
  static parse(dateString: string): roLongInteger {
    const d = new HsDate(dateString);
    return d.getTime();

  }

  /**
   * Returns the timestamp for a UTC date.
   * @param year Year
   * @param month Month (0-indexed)
   * @param day Day
   * @param hours Hours
   * @param minutes Minutes
   * @param seconds Seconds
   * @param ms Milliseconds
   * @returns Timestamp in ms.
   */
  static UTC(
    year: number,
    month: number = 0,
    day: number = 1,
    hours: number = 0,
    minutes: number = 0,
    seconds: number = 0,
    ms: number = 0
  ): roLongInteger {
    const iso = new HsDate().createIso8601String(
      year, month, day, hours, minutes, seconds, ms
    ) + 'Z';
    const d = new HsDate();
    d.utcDate.FromISO8601String(iso);
    return d.getTime();

  }

  /**
   * Creates an HsDate from an ISO string.
   * @param isoString ISO date string.
   * @returns HsDate instance.
   */
  static fromISOString(isoString: string): HsDate {
    return new HsDate(isoString);

  }

  /**
   * Creates an HsDate from a timestamp in milliseconds.
   * @param ms Timestamp in ms.
   * @returns HsDate instance.
   */
  static fromTimestamp(ms: roLongInteger): HsDate {
    return new HsDate(ms);

  }

  /**
   * Constructs an HsDate from various input types.
   * @param year Year, string, timestamp, or HsDate.
   * @param month Month (optional).
   * @param day Day (optional).
   * @param hour Hour (optional).
   * @param minute Minute (optional).
   * @param second Second (optional).
   * @param millisecond Millisecond (optional, not used).
   */
  constructor(
    year: HsDateInit = undefined,
    month?: number,
    day?: number,
    hour?: number,
    minute?: number,
    second?: number,
    millisecond?: number // not used
  ) {
    this.utcDate = CreateObject<ISGRODateTime>('roDateTime');
    this.localDate = CreateObject<ISGRODateTime>('roDateTime');
    this.localDate.ToLocalTime();
    const kind = typeof year;
    if (kind === 'number' && month === undefined) {
      this.fromTimestamp(year as roLongInteger);
    } else if (kind === 'string') {
      // Handle numeric string (e.g. '12321321321213')
      const str = year as string;
      if (/^\d{11,}$/.test(str)) {
        const num = JSON.parse(str) as roLongInteger;
        this.fromTimestamp(num);
      } else {
        this.fromISOString(str);
      }
    } else if (year instanceof HsDate) {
      this.fromISOString(year.toISOString());
    } else if (typeof year === 'number') {
      if (year < 0) {
        throw new Error('Negative years (BCE) are not supported');
      }
      if (month !== undefined && month < 0) {
        throw new Error('Negative months are not supported by Roku\'s roDateTime.');
      }
      if (day !== undefined && day < 0) {
        throw new Error('Negative days are not supported by Roku\'s roDateTime.');
      }
      year = year ?? 2000;
      month = month ?? 1;
      day = day ?? 1;
      hour = hour ?? 0;
      minute = minute ?? 0;
      second = second ?? 0;
      const iso = `${year}-${this.pad(month + 1)}-${this.pad(day)} ${this.pad(hour)}:${this.pad(minute)}:${this.pad(second)}`
      this.utcDate.FromISO8601String(iso)
      this.localDate.FromISO8601String(iso);
      this.localDate.ToLocalTime();
      this.validate();
    }
  }


  /**
   * Resets the date to the current time.
   */
  reset() {
    this.utcDate.Mark();
    this.localDate.FromSeconds(this.utcDate.AsSeconds());
    this.localDate.ToLocalTime();

  }

  // --- GETTERS (LOCAL) ---
  /**
   * Gets the year (local time).
   * @returns Year.
   */
  getFullYear(): number {
    return this.localDate.GetYear();

  }
  /**
   * Gets the month (local time, 0-indexed).
   * @returns Month.
   */
  getMonth(): number {
    return this.localDate.GetMonth() - 1;

  }
  /**
   * Gets the day of the month (local time).
   * @returns Day of month.
   */
  getDate(): number {
    return this.localDate.GetDayOfMonth();

  }
  /**
   * Gets the day of the week (local time).
   * @returns Day of week.
   */
  getDay(): number {
    return this.localDate.GetDayOfWeek();

  }
  /**
   * Gets the hour (local time).
   * @returns Hour.
   */
  getHours(): number {
    return this.localDate.GetHours();

  }
  /**
   * Gets the minutes (local time).
   * @returns Minutes.
   */
  getMinutes(): number {
    return this.localDate.GetMinutes();

  }
  /**
   * Gets the seconds (local time).
   * @returns Seconds.
   */
  getSeconds(): number {
    return this.localDate.GetSeconds();

  }
  /**
   * Gets the milliseconds (always 0).
   * @returns Milliseconds.
   */
  getMilliseconds(): number {
    return 0;

  }
  /**
   * Gets the timestamp in milliseconds (UTC).
   * @returns Timestamp in ms.
   */
  getTime(): roLongInteger {
    const seconds = this.utcDate.AsSeconds() as roLongInteger;
    return seconds * 1000 as roLongInteger;

  }

  // --- GETTERS (UTC) ---
  /**
   * Gets the year (UTC).
   * @returns Year.
   */
  getUTCFullYear(): number {
    return this.utcDate.GetYear();

  }
  /**
   * Gets the month (UTC, 0-indexed).
   * @returns Month.
   */
  getUTCMonth(): number {
    return this.utcDate.GetMonth() - 1;

  }
  /**
   * Gets the day of the month (UTC).
   * @returns Day of month.
   */
  getUTCDate(): number {
    return this.utcDate.GetDayOfMonth();

  }
  /**
   * Gets the day of the week (UTC).
   * @returns Day of week.
   */
  getUTCDay(): number {
    return this.utcDate.GetDayOfWeek();

  }
  /**
   * Gets the hour (UTC).
   * @returns Hour.
   */
  getUTCHours(): number {
    return this.utcDate.GetHours();

  }
  /**
   * Gets the minutes (UTC).
   * @returns Minutes.
   */
  getUTCMinutes(): number {
    return this.utcDate.GetMinutes();

  }
  /**
   * Gets the seconds (UTC).
   * @returns Seconds.
   */
  getUTCSeconds(): number {
    return this.utcDate.GetSeconds();

  }
  /**
   * Gets the milliseconds (UTC, always 0).
   * @returns Milliseconds.
   */
  getUTCMilliseconds(): number {
    return 0;

  }

  // --- SETTERS (LOCAL) ---
  /**
   * Sets the year (local time).
   * @param year Year to set.
   */
  setFullYear(year: number): void {
    this.setLocalDateComponent(year, this.getMonth(), this.getDate(), this.getHours(), this.getMinutes(), this.getSeconds());

  }
  /**
   * Sets the month (local time).
   * @param month Month to set (0-indexed).
   */
  setMonth(month: number): void {
    if (month < 0 || month > 11) {
      throw new Error(`Invalid month: ${month}. Must be between 0 and 11.`);
    }
    // Month is 0-indexed in JavaScript, so we pass it directly
    this.setLocalDateComponent(this.getFullYear(), month, this.getDate(), this.getHours(), this.getMinutes(), this.getSeconds());

  }
  /**
   * Sets the day of the month (local time).
   * @param day Day to set.
   */
  setDate(day: number): void {
    if (day < 1 || day > 31) {
      throw new Error(`Invalid day: ${day}. Must be between 1 and 31.`);
    }
    this.setLocalDateComponent(this.getFullYear(), this.getMonth(), day, this.getHours(), this.getMinutes(), this.getSeconds());

  }
  /**
   * Sets the hour (local time).
   * @param hours Hour to set.
   */
  setHours(hours: number): void {
    if (hours < 0 || hours > 23) {
      throw new Error(`Invalid hours: ${hours}. Must be between 0 and 23.`);
    }
    // Hours are 0-indexed in JavaScript, so we pass it directly
    this.setLocalDateComponent(this.getFullYear(), this.getMonth(), this.getDate(), hours, this.getMinutes(), this.getSeconds());

  }
  /**
   * Sets the minutes (local time).
   * @param minutes Minutes to set.
   */
  setMinutes(minutes: number): void {
    if (minutes < 0 || minutes > 59) {
      throw new Error(`Invalid minutes: ${minutes}. Must be between 0 and 59.`);
    }
    this.setLocalDateComponent(this.getFullYear(), this.getMonth(), this.getDate(), this.getHours(), minutes, this.getSeconds());

  }
  /**
   * Sets the seconds (local time).
   * @param seconds Seconds to set.
   */
  setSeconds(seconds: number): void {
    if (seconds < 0 || seconds > 59) {
      throw new Error(`Invalid seconds: ${seconds}. Must be between 0 and 59.`);
    }
    this.setLocalDateComponent(this.getFullYear(), this.getMonth(), this.getDate(), this.getHours(), this.getMinutes(), seconds);

  }
  /**
   * Sets the milliseconds (not supported).
   * @param _ms Milliseconds (ignored).
   */
  setMilliseconds(_ms: number): void {
    // Not supported by Roku

  }
  /**
   * Sets the time from a timestamp in milliseconds.
   * @param time Timestamp in ms.
   */
  setTime(time: roLongInteger): void {
    const timeSeconds = time / 1000 as roLongInteger;
    this.utcDate.FromSeconds(timeSeconds);
    this.localDate.FromSeconds(timeSeconds);
    this.localDate.ToLocalTime();

  }

  // --- SETTERS (UTC) ---
  /**
   * Sets the year (UTC).
   * @param year Year to set.
   */
  setUTCFullYear(year: number): void {
    this.setUTCDateComponent(year, this.getUTCMonth(), this.getUTCDate(), this.getUTCHours(), this.getUTCMinutes(), this.getUTCSeconds());

  }
  /**
   * Sets the month (UTC).
   * @param month Month to set (0-indexed).
   */
  setUTCMonth(month: number): void {
    this.setUTCDateComponent(this.getUTCFullYear(), month, this.getUTCDate(), this.getUTCHours(), this.getUTCMinutes(), this.getUTCSeconds());

  }
  /**
   * Sets the day of the month (UTC).
   * @param day Day to set.
   */
  setUTCDate(day: number): void {
    this.setUTCDateComponent(this.getUTCFullYear(), this.getUTCMonth(), day, this.getUTCHours(), this.getUTCMinutes(), this.getUTCSeconds());

  }
  /**
   * Sets the hour (UTC).
   * @param hours Hour to set.
   */
  setUTCHours(hours: number): void {
    this.setUTCDateComponent(this.getUTCFullYear(), this.getUTCMonth(), this.getUTCDate(), hours, this.getUTCMinutes(), this.getUTCSeconds());

  }
  /**
   * Sets the minutes (UTC).
   * @param minutes Minutes to set.
   */
  setUTCMinutes(minutes: number): void {
    this.setUTCDateComponent(this.getUTCFullYear(), this.getUTCMonth(), this.getUTCDate(), this.getUTCHours(), minutes, this.getUTCSeconds());

  }
  /**
   * Sets the seconds (UTC).
   * @param seconds Seconds to set.
   */
  setUTCSeconds(seconds: number): void {
    this.setUTCDateComponent(this.getUTCFullYear(), this.getUTCMonth(), this.getUTCDate(), this.getUTCHours(), this.getUTCMinutes(), seconds);

  }
  /**
   * Sets the milliseconds (UTC, not supported).
   * @param _ms Milliseconds (ignored).
   */
  setUTCMilliseconds(_ms: number): void {
    // Not supported by Roku

  }

  // --- Helpers to set date components ---
  /**
   * Sets local date components.
   * @param year Year.
   * @param month Month.
   * @param day Day.
   * @param hours Hours.
   * @param minutes Minutes.
   * @param seconds Seconds.
   */
  private setLocalDateComponent(year: number, month: number, day: number, hours: number, minutes: number, seconds: number) {
    const iso = this.createIso8601String(year, month, day, hours, minutes, seconds, 0);
    this.localDate.FromISO8601String(iso);
    this.localDate.ToLocalTime();
    this.utcDate.FromISO8601String(iso);

  }
  /**
   * Sets UTC date components.
   * @param year Year.
   * @param month Month.
   * @param day Day.
   * @param hours Hours.
   * @param minutes Minutes.
   * @param seconds Seconds.
   */
  private setUTCDateComponent(year: number, month: number, day: number, hours: number, minutes: number, seconds: number) {
    const iso = this.createIso8601String(year, month, day, hours, minutes, seconds, 0) + 'Z';
    this.utcDate.FromISO8601String(iso);
    this.localDate.FromSeconds(this.utcDate.AsSeconds());
    this.localDate.ToLocalTime();

  }

  // --- String methods ---
  /**
   * Returns the date as an ISO string (UTC).
   * @returns ISO string.
   */
  toISOString(): string {
    return this.utcDate.ToISOString();

  }
  /**
   * Returns the date as a locale string.
   * @returns Locale string.
   */
  toString(): string {
    // hs:disable-next-line HS-1107
    return this.toLocaleString();

  }

  /**
   * Returns the date and time as a locale string.
   * @param locale Locale to use.
   * @param options Formatting options.
   * @returns Locale date-time string.
   */
  toLocaleString(locale: HsDateLocale = HsDateLocale.enUS, options?: HSDateFormatOptions): string {
    if (!locale) {
      locale = HsDate.GetLocale();
    }

    return `${this.toLocaleDateString(locale, options)} ${this.toLocaleTimeString(locale, options)}`;

  }

  /**
   * Returns the date as a locale-specific string.
   * @param locale Locale to use.
   * @param options Formatting options.
   * @returns Locale date string.
   */
  toLocaleDateString(locale?: HsDateLocale, options?: HSDateFormatOptions): string {
    const monthNum = this.localDate.GetMonth() - 1;
    const day = this.localDate.GetDayOfMonth();
    const year = this.localDate.GetYear();

    if (locale === undefined) {
      locale = HsDate.GetLocale();
    }

    const monthsLong = {
      [HsDateLocale.enUS]: [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
      ],
      [HsDateLocale.esES]: [
        'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
        'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
      ]
    };

    const monthsShort = [
      '01', '02', '03', '04', '05', '06',
      '07', '08', '09', '10', '11', '12'
    ];

    // Default format parts
    let monthPart = monthsLong[locale]?.[monthNum] ?? monthsLong[HsDateLocale.enUS][monthNum];
    let dayPart = day.toString();
    const yearPart = year.toString();

    if (options?.month === '2-digit' || options?.month === 'numeric') {
      monthPart = monthsShort[monthNum];
    }

    if (options?.day === '2-digit') {
      dayPart = day.toString().padStart(2, '0');
    }

    if (options?.year && options.year !== 'numeric') {
      console.info(`[hs_Date] toLocaleDateString: unsupported year format '${options.year}'; defaulting to numeric`);
    }

    // Format order by locale
    if (locale === HsDateLocale.esES) {
      return `${dayPart} de ${monthPart} ${yearPart}`;
    }

    // Default: English (Month Day, Year)
    return `${monthPart} ${dayPart}, ${yearPart}`;
  }


  /**
   * Returns the time as a locale-specific string.
   * @param locale Locale to use.
   * @param options Formatting options.
   * @returns Locale time string.
   */
  toLocaleTimeString(locale: HsDateLocale = HsDateLocale.enUS, options?: HSDateFormatOptions): string {
    const hours = this.localDate.GetHours();
    const minutes = this.localDate.GetMinutes();
    const seconds = this.localDate.GetSeconds();

    // Default hour12 by locale
    let useHour12: boolean;
    if (typeof options?.hour12 === 'boolean') {
      useHour12 = options.hour12;
    } else {
      useHour12 = (locale === HsDateLocale.enUS); // en-US defaults to 12-hour, others 24-hour
    }

    // Default to showing all if none specified
    const showHour = options?.hour !== undefined ? !!options.hour : true;
    const showMinute = options?.minute !== undefined ? !!options.minute : true;
    const showSecond = options?.second !== undefined ? !!options.second : false;

    let displayHours = hours;
    let ampm = '';

    if (useHour12) {
      displayHours = hours % 12;
      if (displayHours === 0) displayHours = 12;
      ampm = hours >= 12 ? ' PM' : ' AM';
    }

    const hourPart = showHour
      ? (useHour12
        ? (options?.hour === '2-digit' ? displayHours.toString().padStart(2, '0') : displayHours.toString())
        : displayHours.toString().padStart(2, '0')) // always pad in 24-hour mode
      : '';


    const minutePart = minutes.toString().padStart(2, '0');
    const secondPart = seconds.toString().padStart(2, '0');

    const parts = [];
    if (showHour) parts.push(hourPart);
    if (showMinute) parts.push(minutePart);
    if (showSecond) parts.push(secondPart);

    return parts.join(':') + ampm;
  }


  /**
   * Returns the timestamp in milliseconds since epoch.
   * @returns Timestamp in ms.
   */
  valueOf(): roLongInteger {
    // Return the time in milliseconds since epoch
    return this.getTime() as roLongInteger;

  }

  /**
   * Validates the date for supported ranges.
   */
  private validate() {
    if (this.getFullYear() < 0) throw new Error('Negative years (BCE) are not supported');
    if (this.getFullYear() >= 2038) throw new Error('Years >= 2038 are not supported on Roku');
    if (this.getMonth() < 0) throw new Error('Negative months are not supported by Roku\'s roDateTime.');

  }

  /**
   * Pads a number with leading zeros.
   * @param n Number to pad.
   * @param width Width to pad to.
   * @returns Padded string.
   */
  private pad(n: number, width: number = 2) {
    return n.toString().padStart(width, '0');

  }

  /**
   * Sets the date from a timestamp in milliseconds.
   * @param ms Timestamp in ms.
   */
  private fromTimestamp(ms: roLongInteger) {
    const secondsLong = ms / 1000 as roLongInteger
    this.utcDate.FromSeconds(secondsLong);
    this.localDate.FromSeconds(secondsLong);
    this.localDate.ToLocalTime();

  }

  /**
   * Sets the date from an ISO string.
   * @param iso ISO date string.
   */
  private fromISOString(iso: string) {
    this.utcDate.FromISO8601String(iso);
    this.localDate.FromISO8601String(iso);
    this.localDate.ToLocalTime();

  }

  /**
   * Creates an ISO8601 string from date components.
   * @param year Year.
   * @param month Month.
   * @param day Day.
   * @param hours Hours.
   * @param minutes Minutes.
   * @param seconds Seconds.
   * @param milliseconds Milliseconds.
   * @returns ISO8601 string.
   */
  private createIso8601String(
    year: number,
    month: number,
    day?: number,
    hours?: number,
    minutes?: number,
    seconds?: number,
    milliseconds?: number
  ): string {
    if (year === undefined || month === undefined) return '';

    if (year < 0) {
      throw new Error(`Negative years (BCE) are not supported by Roku's roDateTime. Year: ${year}`);
    }
    if (month < 0) {
      throw new Error(`Negative months are not supported by Roku's roDateTime. Month: ${month}`);
    }
    if (year >= 2038) {
      throw new Error('Dates beyond 2038 are not supported due to Roku limitations.');
    }
    if (day !== undefined && day < 0) {
      throw new Error(`Negative days are not supported by Roku's roDateTime. Day: ${day}`);
    }

    // Default values
    day = day ?? 1;
    hours = hours ?? 0;
    minutes = minutes ?? 0;
    seconds = seconds ?? 0;
    milliseconds = milliseconds ?? 0;

    // Keep padding direct: a local callback retains this temporary date on Roku.
    return (
      year.toString().padStart(4, '0') +
      '-' + (month + 1).toString().padStart(2, '0') +
      '-' + day.toString().padStart(2, '0') + 'T' +
      hours.toString().padStart(2, '0') + ':' +
      minutes.toString().padStart(2, '0') + ':' +
      seconds.toString().padStart(2, '0') + '.' +
      milliseconds.toString().padStart(3, '0')
    );
  }
}
