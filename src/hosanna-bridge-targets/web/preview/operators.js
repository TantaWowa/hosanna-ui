// Ordinary script scalars are JS primitives. Only signed LongInteger values
// outside the exact range of Number need a bigint across calls and fields.
export function longInteger(value) {
  const wide = BigInt.asIntN(64, value);
  const n = Number(wide);
  return Number.isSafeInteger(n) ? n : wide;
}

function numeric(value) {
  return typeof value === 'number' || typeof value === 'bigint';
}

function requireNumbers(a, b) {
  if (!numeric(a) || !numeric(b)) throw Error('Type mismatch');
}

// Comparing a LongInteger with a Double promotes to Double. Two long
// integers retain their exact bits, even above Number.MAX_SAFE_INTEGER.
export function equal(a, b) {
  if (a === undefined || b === undefined) return a === b;
  if (typeof a === typeof b) {
    if (typeof a === 'object') throw Error('Type mismatch');
    return a === b;
  }
  if (numeric(a) && numeric(b)) return Number(a) === Number(b);
  if (typeof a === 'boolean' && numeric(b)) return a === asBoolean(b);
  if (typeof b === 'boolean' && numeric(a)) return b === asBoolean(a);
  throw Error('Type mismatch');
}

function asBoolean(value) {
  return typeof value === 'bigint' ? BigInt.asIntN(32, value) !== 0n : (value | 0) !== 0;
}

export function order(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') requireNumbers(a, b);
  if (typeof a !== typeof b) {
    a = Number(a);
    b = Number(b);
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

// The compiler short-circuits a Boolean left operand before evaluating the
// right. Otherwise numeric operands select bitwise operations, including
// wide results that are still small enough to fit in a JavaScript number.
export function logical(operator, a, b, kind) {
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    const left = typeof a === 'boolean' ? a : booleanOperand(a);
    const right = typeof b === 'boolean' ? b : booleanOperand(b);
    return operator === 'and' ? left && right : left || right;
  }
  requireNumbers(a, b);
  if (kind === 'LongInteger') {
    const left = BigInt(a);
    const right = BigInt(b);
    return longInteger(operator === 'and' ? left & right : left | right);
  }
  return operator === 'and' ? Number(a) & Number(b) : Number(a) | Number(b);
}

function booleanOperand(value) {
  if (!numeric(value)) throw Error('Type mismatch');
  return asBoolean(value);
}

export function not(value, kind) {
  if (typeof value === 'boolean') return !value;
  if (!numeric(value)) throw Error('Type mismatch');
  return kind === 'LongInteger' ? longInteger(~BigInt(value)) : ~Number(value);
}

function integerPair(a, b, kind) {
  return !kind && Number.isInteger(a) && Number.isInteger(b);
}

function rounded(value, kind) {
  return kind === 'Float' ? Math.fround(value) : value;
}

export function negate(value, kind) {
  if (kind === 'LongInteger') return longInteger(-BigInt(value));
  if (typeof value !== 'number') throw Error('Type mismatch');
  return !kind && Number.isInteger(value) ? -value | 0 : -value;
}

export function add(a, b, kind) {
  if (typeof a === 'string' && typeof b === 'string') return a + b;
  if (integerPair(a, b, kind)) return (a + b) | 0;
  requireNumbers(a, b);
  return kind === 'LongInteger' ? longInteger(BigInt(a) + BigInt(b)) : rounded(Number(a) + Number(b), kind);
}

export function subtract(a, b, kind) {
  if (integerPair(a, b, kind)) return (a - b) | 0;
  requireNumbers(a, b);
  return kind === 'LongInteger' ? longInteger(BigInt(a) - BigInt(b)) : rounded(Number(a) - Number(b), kind);
}

export function multiply(a, b, kind) {
  if (integerPair(a, b, kind)) return Math.imul(a, b);
  requireNumbers(a, b);
  return kind === 'LongInteger' ? longInteger(BigInt(a) * BigInt(b)) : rounded(Number(a) * Number(b), kind);
}

function divisor(a, b) {
  requireNumbers(a, b);
  if (b === 0 || b === 0n) throw Error('Division by zero');
}

export function divide(a, b, kind) {
  divisor(a, b);
  return kind === 'LongInteger' ? longInteger(BigInt(a) / BigInt(b)) : rounded(Number(a) / Number(b), kind);
}

export function quotient(a, b, kind) {
  if (kind === 'LongInteger') return divide(a, b, kind);
  return Math.trunc(divide(a, b)) | 0;
}

export function remainder(a, b, kind) {
  divisor(a, b);
  if (kind === 'LongInteger') return longInteger(BigInt(a) % BigInt(b));
  const right = Math.trunc(Number(b));
  if (!right) throw Error('Division by zero');
  return Math.trunc(Number(a)) % right || 0;
}

export function power(a, b, kind) {
  requireNumbers(a, b);
  return rounded(Number(a) ** Number(b), kind);
}
