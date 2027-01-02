import { inflateSync, strFromU8 } from 'fflate';
import { resumeScript } from './draw.js';
import { aa, ro } from './values.js';
import { setType } from './valueTypes.js';

// Never expose a host Error or its prototype to the script. Keep the
// original V8 stack separately from the mutable BrightScript record.
const records = new WeakMap();
const originals = new WeakMap();
const own = (object, key) => Object.getOwnPropertyDescriptor(object, key)?.value;
const nativeStack = Object.getOwnPropertyDescriptor(Error(), 'stack')?.get;

export function errorDetails(error) {
  if (!(error instanceof Error)) {
    return { header: typeof error === 'string' ? error : 'Unhandled preview exception', frames: '' };
  }
  const name = own(error, 'name') ?? own(Object.getPrototypeOf(error), 'name');
  const message = own(error, 'message');
  if (typeof name !== 'string' || typeof message !== 'string' || Object.getOwnPropertyDescriptor(error, 'name')?.get)
    return { header: 'Unhandled preview exception', frames: '' };
  const title = text => (text ? name + ': ' + text : name);
  const header = title(message);
  // Never run a custom getter. A multiline message can itself contain text
  // that looks like a frame, so discard the complete original header.
  const field = Object.getOwnPropertyDescriptor(error, 'stack');
  const stack = nativeStack && field?.get === nativeStack ? nativeStack.call(error) : field?.value;
  const frames = typeof stack === 'string' && stack.startsWith(header + '\n') ? stack.slice(header.length + 1) : '';
  // A handler may have edited the message before rethrowing the same AA.
  const record = records.get(error);
  const current = record && own(record, 'message');
  return { header: typeof current === 'string' ? title(current) : header, frames };
}

let index;
function backtrace(error) {
  const frames = [];
  // Decode only when needed. Ordinary calls and yields do no stack bookkeeping.
  if (!index) {
    const element = document.getElementById('brs-frames');
    if (!element) return frames;
    try {
      const bytes = Uint8Array.from(atob(element.textContent), c => c.charCodeAt(0));
      index = JSON.parse(strFromU8(inflateSync(bytes)));
    } catch {
      // A damaged map must not mask the original error.
      return frames;
    }
  }
  for (const line of errorDetails(error).frames.split('\n')) {
    const match = /\b(http:\/\/127\.0\.0\.1:\d+\/app\.js):(\d+):(\d+)\)?$/.exec(line);
    if (match?.[1] !== import.meta.url) continue;
    const row = index.lines[match[2]];
    // Scene callbacks and Task resumptions start a fresh BrightScript stack.
    // A mapped application function can have the same name as our helper.
    if (!row && line.startsWith('    at ' + resumeScript.name + ' (')) break;
    if (!row) continue;
    for (let i = row.length - 3; i >= 0; i -= 3) {
      if (row[i] >= Number(match[3])) continue;
      const frame = aa({ filename: index.files[row[i + 1]], line_number: row[i + 2] });
      setType(frame, 'line_number', 'Integer');
      frames.push(frame);
      break;
    }
  }
  return frames.reverse();
}

function defaults(record, message, number) {
  if (own(record, 'message') === undefined) {
    record.message = message;
    setType(record, 'message', 'String');
  }
  if (own(record, 'number') === undefined) {
    record.number = number;
    setType(record, 'number', 'Integer');
  }
  return record;
}

function exception(value) {
  if (typeof value === 'string') return defaults(aa(), value, 40);
  if (!value || typeof value !== 'object')
    return defaults(aa(), 'Thrown value neither string nor roAssociativeArray.', 38);
  if (Object.getPrototypeOf(value) !== null || Object.hasOwn(value, ro) || !Object.isExtensible(value))
    return defaults(aa(), 'Thrown value does not support ifAssociativeArray.', 38);
  // Only these three data slots can be filled in. Do not invoke a getter
  // or setter supplied by the host, even on a null-prototype object.
  for (const key of ['message', 'number', 'backtrace']) {
    const field = Object.getOwnPropertyDescriptor(value, key);
    if (field && !field.writable) return defaults(aa(), 'Invalid exception record', 38);
  }
  const message = own(value, 'message');
  const number = own(value, 'number');
  if (
    (message !== undefined && typeof message !== 'string') ||
    (number !== undefined && !Number.isInteger(number)) ||
    own(value, 'backtrace') !== undefined
  )
    return defaults(aa(), 'Invalid exception record', 38);
  return defaults(value, number === undefined ? 'User-specified exception' : 'UNKNOWN ERROR', 40);
}

export function throwError(value) {
  const original = originals.get(value);
  if (original) return original;
  const record = exception(value);
  const error = Error(own(record, 'message'));
  records.set(error, record);
  return error;
}

export function catchError(error) {
  // Internal cancellation signals must still unwind a stopped Task.
  if (!(error instanceof Error)) throw error;
  const number = own(error, 'number');
  const message = own(error, 'message');
  const record =
    records.get(error) ??
    defaults(aa(), typeof message === 'string' ? message : 'Preview error', Number.isInteger(number) ? number : 40);
  if (!originals.has(record)) {
    record.backtrace = backtrace(error);
    originals.set(record, error);
    records.set(error, record);
  }
  return record;
}
