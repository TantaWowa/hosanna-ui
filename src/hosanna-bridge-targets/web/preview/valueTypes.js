// Values used by JavaScript stay primitive. A tag is either a single
// BrightScript type name, or [Type(value), Type(value, 3)] when these differ.
const slot = {
  Integer: ['roInteger', 'Integer'],
  Float: ['roFloat', 'Float'],
  Double: ['roFloat', 'Double'],
  Boolean: ['roBoolean', 'Boolean'],
  String: ['roString', 'String'],
  Invalid: ['roInvalid', 'Invalid'],
};
const call = {
  Integer: 'roInt',
  Boolean: slot.Boolean,
  String: 'roString',
  Float: slot.Float,
  Invalid: slot.Invalid,
};
const declarations = {
  integer: 'Integer',
  longinteger: 'LongInteger',
  double: 'Double',
  float: 'Float',
  boolean: 'Boolean',
  string: 'String',
};
export const textResult = ['String', 'roString'];
// Script handles resolve to the same virtual node, even across a copy.
// The symbol is private to the binding and never appears in node.keys().
export const nodeState = Symbol('SG node');
export function nodeHandle(value) {
  return value && typeof value === 'object' ? (value[nodeState]?.handle() ?? value) : value;
}

export const fieldType = Symbol('SG field type');
export const callType = Symbol('SG callFunc');
export const eventType = Symbol('SG event data type');
const members = new WeakMap();

export function typeName(tag, version) {
  return Array.isArray(tag) ? tag[version === 3 ? 1 : 0] : tag;
}

export function primitiveType(value) {
  switch (typeof value) {
    case 'bigint':
      return 'LongInteger';
    case 'number':
      return Number.isInteger(value) ? 'Integer' : 'Float';
    case 'string':
      return 'String';
    case 'boolean':
      return 'Boolean';
    case 'undefined':
      return 'Invalid';
  }
}

// The SG boundary converts built-in values to their component representations.
// An array and an associative array differ for String and Double members.
export function sgType(value, tag) {
  const kind = typeName(tag, 3);
  if (kind === 'Double' || kind === 'LongInteger') return kind;
  if (kind === 'roFloat') return slot.Float;
  return call[kind] ?? call[primitiveType(value)];
}

export function sgMembers(value) {
  for (const key of Object.keys(value)) {
    const item = value[key];
    const tag = memberType(value, key, item);
    const kind = Array.isArray(value) ? sgType(item, tag) : typeName(tag, 3) === 'Integer' ? 'roInt' : tag;
    setType(value, key, kind);
  }
  return value;
}

export function callResult([value, tag]) {
  if (Array.isArray(value)) sgMembers(value);
  return [value, sgType(value, tag)];
}

export function boxType(value, tag) {
  const name = typeName(tag) ?? primitiveType(value);
  // Explicit boxing is distinct from storage in a container. In particular,
  // box(1) implements roInt, while the member of [1] reports roInteger.
  if (name === 'Integer' || name === 'roInteger') return 'roInt';
  if (typeName(tag, 3) === 'Double') return tag;
  return typeName(slot[name]) ?? name;
}

// A boxed primitive stays a JS scalar for operators. Its private tag has a
// distinct identity, carried by aliases but never shared with another box.
const explicit = Symbol('explicit box');
export const explicitBox = tag => tag?.[2] === explicit;
export function newBox(value, tag) {
  const name = boxType(value, tag);
  return typeof name === 'string' && name.startsWith('ro') ? [name, name, explicit] : name;
}

export function declaredType(declared, value, tag) {
  if (declared === 'object') return explicitBox(tag) ? tag : boxType(value, tag);
  if (declared === 'string' && typeName(tag, 3) === 'roString') return textResult;
  return declarations[declared] ?? tag;
}

export function numericType(left, right, operator) {
  const a = typeName(left, 3);
  const b = typeName(right, 3);
  const wide = a === 'LongInteger' || b === 'LongInteger';
  const double = a === 'Double' || b === 'Double';
  const float = a === 'Float' || b === 'Float' || a === 'roFloat' || b === 'roFloat';
  if (['\\', 'and', 'or', 'not'].includes(operator)) return wide && !float && !double ? 'LongInteger' : undefined;
  if (double || (wide && operator === '^')) return 'Double';
  if (float) return 'Float';
  if (wide) return 'LongInteger';
  if (operator === '/') return 'Float';
}

// Only containers with exceptional slots need storage. Arrays use a parallel
// sparse array so inserts, deletes and slices can move the tags with the data.
export function setType(owner, key, tag) {
  let tags = members.get(owner);
  if (tag === undefined) {
    if (tags) delete tags[key];
    return;
  }
  if (!tags) {
    tags = Array.isArray(owner) ? [] : Object.create(null);
    members.set(owner, tags);
  }
  tags[key] = tag;
}

export function memberType(owner, key, value) {
  const tags = members.get(owner);
  if (tags && Object.hasOwn(tags, key)) return tags[key];
  if (Array.isArray(owner)) return Object.hasOwn(owner, key) ? slot[primitiveType(value)] : undefined;
  if (owner[fieldType]) return owner[fieldType](key, value);
  // Script m and other BRS associative arrays use null prototypes. Reads
  // from native objects (e.g. getOSVersion) keep their own value types.
  if (value !== undefined && Object.getPrototypeOf(owner) === null) return slot[primitiveType(value)];
}

export function copyTypes(source, target) {
  const tags = members.get(source);
  if (tags) members.set(target, Object.assign(Array.isArray(target) ? [] : Object.create(null), tags));
}

export function memberTypes(owner) {
  return members.get(owner);
}

export function associativeType(value, tag) {
  // A missing or invalid value remains Invalid. Explicit Box(invalid)
  // carries a real roInvalid, unlike an invalid returned from SG callFunc.
  if (value === undefined && typeName(tag, 3) !== 'roInvalid') return;
  return storedType(tag);
}

export function storedType(tag) {
  if (tag === textResult) return 'roString';
  return typeof tag === 'string' ? (slot[tag] ?? tag) : tag;
}

function scientific(mantissa, exponent) {
  return Number(mantissa) + 'e' + (exponent < 0 ? '-' : '+') + String(Math.abs(exponent)).padStart(2, '0');
}

// Str takes a Float even for Double and LongInteger arguments. Round ties
// to even before choosing notation. Print and toStr use six digits below.
let strFormat;
export function str(value) {
  if (typeof value !== 'number' && typeof value !== 'bigint') throw Error('Type mismatch');
  const n = Math.fround(Number(value));
  if (Object.is(n, -0)) return '-0';
  const prefix = n >= 0 ? ' ' : '';
  if (Number.isInteger(n) && Math.abs(n) < 1e7) return prefix + n;
  if (!Number.isFinite(n)) {
    // Roku preserves the sign even for a negated NaN, which fails n < 0.
    const bits = new DataView(new ArrayBuffer(4));
    bits.setFloat32(0, n);
    return (bits.getInt32(0) < 0 ? '-' : ' ') + (Number.isNaN(n) ? 'nan' : 'inf');
  }

  strFormat ??= new Intl.NumberFormat('en-US', {
    notation: 'scientific',
    maximumSignificantDigits: 7,
    roundingMode: 'halfEven',
  });
  const text = strFormat.format(n);
  const [mantissa, power] = text.split('E');
  const exponent = Number(power);
  return prefix + (exponent < -4 || exponent >= 7 ? scientific(mantissa, exponent) : Number(text));
}

// C's %g notation, including the leading zero in the exponent. Integer
// arguments retain their full decimal representation even at these sizes.
export function numberString(value, tag) {
  if (Object.is(value, -0)) return '-0';
  if (!['Float', 'Double', 'roFloat'].includes(typeName(tag, 3)) || !value || !Number.isFinite(value))
    return String(value);
  const [mantissa, power] = value.toExponential(5).split('e');
  const exponent = Number(power);
  if (exponent < -4 || exponent >= 6) return scientific(mantissa, exponent);
  return String(Number(value.toPrecision(6)));
}
