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
export const fieldType = Symbol('SG field type');
export const callType = Symbol('SG callFunc');
export const eventType = Symbol('SG event data type');
const members = new WeakMap();

export function typeName(tag, version) {
  return Array.isArray(tag) ? tag[version === 3 ? 1 : 0] : tag;
}

export function primitiveType(value) {
  switch (typeof value) {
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
  return typeName(slot[name]) ?? (name === 'Invalid' ? 'roInvalid' : name);
}

export function declaredType(declared, value, tag) {
  if (declared === 'object') return tag === 'Double' ? tag : boxType(value, tag);
  if (declared === 'string' && tag === 'roString') return ['String', 'roString'];
  return declarations[declared] ?? tag;
}

export function numericType(left, right, divide) {
  if (left === 'Float' && right === 'Float') return left;
  const a = typeName(left, 3);
  const b = typeName(right, 3);
  if (a === 'Double' || b === 'Double') return 'Double';
  if (divide || a === 'Float' || b === 'Float' || a === 'roFloat' || b === 'roFloat') return 'Float';
  if (a === 'LongInteger' || b === 'LongInteger') return 'LongInteger';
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
  if (Array.isArray(owner)) return slot[primitiveType(value)];
  return owner[fieldType]?.(key, value);
}

export function copyTypes(source, target) {
  const tags = members.get(source);
  if (tags) members.set(target, Object.assign(Array.isArray(target) ? [] : Object.create(null), tags));
}

export function memberTypes(owner) {
  return members.get(owner);
}

export function storedType(tag) {
  return typeof tag === 'string' ? (slot[tag] ?? tag) : tag;
}

// C's %g notation, including the leading zero in the exponent. Integer
// arguments retain their full decimal representation even at these sizes.
export function numberString(value, tag) {
  if (Object.is(value, -0)) return '-0';
  if (!['Float', 'Double', 'roFloat'].includes(typeName(tag, 3)) || !value || !Number.isFinite(value))
    return String(value);
  const [mantissa, power] = value.toExponential(5).split('e');
  const exponent = Number(power);
  if (exponent < -4 || exponent >= 6)
    return Number(mantissa) + 'e' + (exponent < 0 ? '-' : '+') + String(Math.abs(exponent)).padStart(2, '0');
  return String(Number(value.toPrecision(6)));
}
