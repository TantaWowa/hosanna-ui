import { expect, it, vi } from 'vitest';
import { catchError, errorDetails, throwError } from './exceptions.js';
import { aa } from './values.js';

it('does not coerce exception values, run getters or trust application stacks', () => {
  const trap = vi.fn(() => {
    throw Error('unexpected access');
  });
  const packet = aa({ message: 'offline', code: 'retry', stack: 'forged', [Symbol.toPrimitive]: trap });
  Object.defineProperty(packet, 'name', { get: trap });
  const error = throwError(packet);
  expect(catchError(error)).toBe(packet);
  expect(errorDetails(error).header).toBe('Error: offline');
  expect(errorDetails(error).frames).not.toContain('forged');
  for (const key of ['message', 'number', 'backtrace']) {
    const malicious = Object.defineProperty(aa(), key, { get: trap, set: trap });
    expect(catchError(throwError(malicious)).number).toBe(38);
  }
  expect(trap).not.toHaveBeenCalled();
  packet.message = 'updated';
  expect(errorDetails(throwError(packet)).header).toBe('Error: updated');
});

it('keeps a runtime exception private, preserving the original cause on rethrow', () => {
  const trap = vi.fn();
  const original = Object.assign(new TypeError('bad read'), { number: 236, privateDetail: 'hidden' });
  const record = catchError(original);
  expect(Object.getPrototypeOf(record)).toBeNull();
  expect(record).toEqual({ message: 'bad read', number: 236, backtrace: [] });
  expect(throwError(record)).toBe(original);
  expect(errorDetails(original).header).toBe('TypeError: bad read');
  for (const key of ['name', 'message', 'number', 'stack']) {
    const hostile = Object.defineProperty(Error('safe'), key, { get: trap });
    errorDetails(hostile);
    catchError(hostile);
  }
  expect(trap).not.toHaveBeenCalled();
  const stopped = Symbol('stop');
  expect(() => catchError(stopped)).toThrow();
});

it('preserves the caught message and number without a readable location index', () => {
  const metadata = document.createElement('script');
  metadata.id = 'brs-frames';
  metadata.type = 'application/octet-stream';
  metadata.textContent = 'truncated';
  document.body.append(metadata);
  try {
    expect(catchError(throwError('offline'))).toEqual({ message: 'offline', number: 40, backtrace: [] });
  } finally {
    metadata.remove();
  }
});
