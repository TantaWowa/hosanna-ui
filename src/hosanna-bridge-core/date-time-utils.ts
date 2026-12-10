import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import { HsDate, HSDateFormatOptions } from './hs-date';

// takes time period in seconds and returns a string in the format "HH:MM"
export function formatTimePeriodInSecondsToTimeString(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  // Format hours and minutes to ensure two digits
  const formattedHours = String(hours).padStart(2, '0');
  const formattedMinutes = String(minutes).padStart(2, '0');

  return `${formattedHours}:${formattedMinutes}`;
}

// takes seconds from 1 January 1970 and returns a string in the format "HH:MM"
export function formatUTCSecondsToTimeString(seconds: number): string {
  // const date = getDate(seconds * 1000); // Convert seconds to milliseconds
  const date = new HsDate(seconds * 1000); // Convert seconds to milliseconds
  const hours = date.getUTCHours(); // Get hours in UTC
  const minutes = date.getUTCMinutes(); // Get minutes in UTC

  // Format hours and minutes to ensure two digits
  const formattedHours = String(hours).padStart(2, '0');
  const formattedMinutes = String(minutes).padStart(2, '0');

  return `${formattedHours}:${formattedMinutes}`;
}

export function formatUTCSecondsToLocalTimeString(seconds: number): string {
  // const date = getDate(seconds * 1000); // Convert seconds to milliseconds
  const date = new HsDate(seconds * 1000); // Convert seconds to milliseconds
  const hours = date.getHours(); // Get hours in local time
  const minutes = date.getMinutes(); // Get minutes in local time

  // Format hours and minutes to ensure two digits
  const formattedHours = String(hours).padStart(2, '0');
  const formattedMinutes = String(minutes).padStart(2, '0');

  return `${formattedHours}:${formattedMinutes}`;
}

export function formatUTCSecondsToLocalTimeStringAMPM(seconds: number): string {
  // const date = getDate(seconds * 1000); // Convert seconds to milliseconds
  const date = new HsDate(convertSecondsToHsDateMs(seconds)); // Convert seconds to milliseconds
  let hours = date.getHours(); // Get hours in local time
  const minutes = date.getMinutes(); // Get minutes in local time
  const ampm = hours >= 12 ? 'PM' : 'AM'; // Determine AM/PM

  hours = hours % 12; // Convert to 12-hour format
  hours = hours ? hours : 12; // Handle midnight (0 hours)

  // Format hours and minutes to ensure two digits
  const formattedHours = String(hours).padStart(2, '0');
  const formattedMinutes = String(minutes).padStart(2, '0');

  return `${formattedHours}:${formattedMinutes} ${ampm}`;
}

// takes ISO date string and returns a seconds from 1 January 1970
export function isoDateStringToSeconds(isoString: string | undefined, defaultValue = 0): number {
  if (!isoString) {
    return defaultValue;
  }
  const nowMs = new HsDate(isoString).getTime() as roLongInteger;
  return Math.floor(nowMs / 1000);
}

let nowDate: HsDate;

export function getNowTimeInSeconds(): number {
  if (!nowDate) {
    nowDate = new HsDate();
  }
  nowDate.reset(); // Reset to current date and time
  const nowMs = nowDate.getTime() as roLongInteger;

  return Math.floor(nowMs / 1000);
}

// takes time period in seconds and returns a string in the format:
// "HHh MMm remaining" if remaining time is more than 1 hour
// "MMm remaining" if remaining time is less than 1 hour
// "less than 1m remaining" if remaining time is less than 1 minute
export function formatContentRemainingTime(position: number, duration: number): string {
  const remainingTime = duration - position;
  const hours = Math.floor(remainingTime / 3600);
  const minutes = Math.floor((remainingTime % 3600) / 60);

  if (remainingTime < 60) {
    return "less than 1m remaining";
  } else if (remainingTime < 3600) {
    return `${minutes}m remaining`;
  } else {
    return `${hours}h ${minutes}m remaining`;
  }
}

export function formatISODateToLocalString(isoString: string): string {
  // const date = getDate(isoString); // Parse the ISO string into a Date object
  const date = new HsDate(isoString);
  const options: HSDateFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' };
  return date.toLocaleDateString(undefined, options); // Format the date using the local settings
}

export function formatUnixMillisecondsToLocalString(timestamp: number): string {
  // const date = getDate(timestamp); // Convert milliseconds to a Date object
  const date = new HsDate(timestamp);
  const options: HSDateFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' };
  return date.toLocaleDateString(undefined, options); // Format the date using the local settings
}

export function convertSecondsToHsDateMs(seconds: number): number {
  if (typeof seconds !== 'number' || isNaN(seconds)) {
    return 0;
  }
  hs_native_roku(` temp& = seconds * 1000&
    return temp&`);

  return seconds * 1000; // Convert seconds to milliseconds
}
