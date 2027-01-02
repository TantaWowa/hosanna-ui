import { aa, copyFieldMember, ro, type } from './values.js';
import { copyTypes, memberType, nodeState, setType, sgMembers, typeName } from './valueTypes.js';

// SceneGraph copies containers at the field boundary but keeps references
// to nodes inside them. BrightScript associative arrays have no prototype.
export function copyField(value, seen, separateNodes = false) {
  if (!value || typeof value !== 'object') return value;
  if (value[ro]) {
    const state = value[nodeState];
    if (!state) return value;
    // A field of type array transfers each element separately. A single
    // AA or DeepCopy transfer preserves repeated references within it.
    if (!separateNodes && seen?.has(value)) return seen.get(value);
    const handle = state.handle();
    if (!separateNodes) seen?.set(value, handle);
    return handle;
  }
  const array = Array.isArray(value);
  const proto = Object.getPrototypeOf(value);
  if (!array && proto !== null && proto !== Object.prototype) return value;
  seen ??= new Map();
  if (seen.has(value)) return seen.get(value);
  const result = array ? new Array(value.length) : aa();
  seen.set(value, result);
  if (array) copyTypes(value, result);
  for (const key of Object.keys(value)) {
    const item = value[key];
    // Roku OS 15.3, node-container-copy S11: unsupported handles drop
    // their AA key, while arrays retain an invalid slot at that index.
    if (
      typeof item === 'function' ||
      (item && typeof item === 'object' && !['roSGNode', 'roArray', 'roAssociativeArray'].includes(type(item)))
    ) {
      if (array) result[key] = undefined;
    } else if (array) result[key] = copyField(item, seen, separateNodes);
    else copyFieldMember(value, result, key, copyField(item, seen));
  }
  return result;
}

const elements = {
  intarray: 'integer',
  integerarray: 'integer',
  floatarray: 'float',
  stringarray: 'string',
  boolarray: 'boolean',
  colorarray: 'color',
  timearray: 'time',
  vector2darray: 'vector2d',
  rect2darray: 'rect2d',
  nodearray: 'node',
};
export const boxed = {
  integer: 'roInt',
  longinteger: 'LongInteger',
  float: 'roFloat',
  double: 'Double',
  time: 'Double',
  boolean: 'roBoolean',
  color: 'roInt',
  string: 'roString',
  uri: 'roString',
};
export const rejected = Symbol('field type mismatch');
export function defaultValue(kind) {
  switch (kind) {
    case 'string':
    case 'uri':
      return '';
    case 'boolean':
      return false;
    case 'color':
      return -1;
    case 'vector2d':
      return [0, 0];
    case 'rect2d':
      return aa({ x: 2147483647, y: 2147483647, width: 0, height: 0 });
    case 'assocarray':
    case 'array':
    case 'node':
      return undefined;
    default:
      if (Object.hasOwn(elements, kind)) return [];
      return Object.hasOwn(boxed, kind) ? 0 : rejected;
  }
}

// A whole coordinate is still an roFloat, even for Type(member, 3).
// Apply this to defaults and bridge-backed values as well as declarations.
export function fieldMembers(kind, value) {
  if (!value || typeof value !== 'object') return value;
  if (kind === 'vector2d' || kind === 'rect2d') {
    for (const key of Object.keys(value)) setType(value, key, 'roFloat');
  } else if (Object.hasOwn(elements, kind)) {
    const element = elements[kind];
    for (let i = 0; i < value.length; i++) {
      if (boxed[element]) setType(value, i, boxed[element]);
      else if (element !== 'node') fieldMembers(element, value[i]);
    }
  }
  return value;
}

export function inferredType(value, tag) {
  if (typeof value === 'number') {
    const name = typeName(tag, 3);
    if (name === 'Float' || name === 'roFloat') return 'float';
    if (name === 'Double' || name === 'LongInteger') return name.toLowerCase();
  }
  switch (type(value)) {
    case 'roSGNode':
      return 'node';
    case 'roArray':
      return 'array';
    case 'roAssociativeArray':
      return 'assocarray';
    default:
      return type(value).toLowerCase();
  }
}

// Roku accepts a numeric prefix but not preceding whitespace. Hexadecimal
// strings used as colors get an opaque alpha byte unless RGBA is explicit.
function numeric(value, kind) {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return kind === 'color' || kind === 'time' ? NaN : Number(value);
  if (typeof value !== 'string') return NaN;
  if (kind === 'time' && !value) return 0;
  const hex = /^(0x|&h|#)([a-f\d]*)/i.exec(value);
  if (hex) {
    const digits = hex[2];
    const number = parseInt(digits || '0', 16);
    if (kind === 'color') {
      if (!digits && hex[1] === '#') return NaN;
      // TargetSet colors can include leading zeroes before the RGBA bytes.
      if (number > 0xffffffff) return hex[1].toLowerCase() === '0x' ? 0 : NaN;
      return digits.length > 6 ? number | 0 : (number << 8) | 255;
    }
    return kind === 'integer' ? number | 0 : number;
  }
  if (kind !== 'color' && /^(?:true|false)/i.test(value)) return Number(/^true/i.test(value));
  return /^[-+.\d]/.test(value) ? parseFloat(value) : NaN;
}

function asColor(value) {
  if (type(value) === 'roAssociativeArray') value = [value.r, value.g, value.b, value.a];
  if (Array.isArray(value)) {
    const [r = 0, g = 0, b = 0, a = 255] = value;
    return (r << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255);
  }
  const number = numeric(value, 'color');
  return Number.isNaN(number) ? rejected : number | 0;
}

export function convertField(kind, value, subtype, tag) {
  if (tag === 'LongInteger' && (kind === 'time' || kind === 'color')) return rejected;
  if (!kind) return value;
  if (typeof value === 'bigint') {
    if (kind === 'longinteger') return value;
    if (kind === 'string') return String(value);
    value = Number(value);
  }
  if (value === undefined) {
    if (['uri', 'vector2d', 'rect2d', 'vector2darray', 'rect2darray'].includes(kind)) return rejected;
    if (kind === 'nodearray') return [undefined];
    if (kind === 'colorarray') return [-1];
    if (kind === 'timearray') return [0];
    return defaultValue(kind);
  }
  if (kind === 'node') {
    if (value?.[ro] !== 'roSGNode') return rejected;
    return !subtype || value.issubtype(subtype) ? value : undefined;
  }
  if (kind === 'color') return asColor(value);
  if (kind === 'uri') return typeof value === 'string' && Number.isNaN(numeric(value)) ? value : rejected;
  if (kind === 'string') {
    if (typeof value === 'boolean') return value ? '1' : '0';
    return typeof value === 'number' || typeof value === 'string' ? String(value) : rejected;
  }
  if (Object.hasOwn(boxed, kind)) {
    const number = numeric(value, kind);
    if (Number.isNaN(number)) return rejected;
    switch (kind) {
      case 'boolean':
        return number !== 0;
      // Integer fields do not keep the sign of a zero after truncation.
      case 'integer':
        return Math.trunc(Math.min(2147483647, Math.max(-2147483648, number))) || 0;
      case 'longinteger':
        return Math.trunc(number) || 0;
      case 'float':
        return Math.fround(number);
      case 'time': {
        const max = 2 ** 64 / 1000;
        if (Number.isInteger(value) && value < 0 && !['Float', 'roFloat', 'Double'].includes(typeName(tag, 3)))
          return max + value;
        return Math.min(max, Math.max(0, number));
      }
      default:
        return number;
    }
  }

  if (typeof value === 'string') {
    if (value.startsWith('[') || value.startsWith('{')) {
      try {
        value = JSON.parse(value);
      } catch {
        return rejected;
      }
      if (kind === 'array' && !Array.isArray(value)) value = [value];
    } else {
      const number = numeric(value);
      if (Number.isNaN(number)) return rejected;
      value = [kind === 'array' && /^(?:true|false)/i.test(value) ? !!number : number];
    }
  }
  if (kind === 'assocarray') return type(value) === 'roAssociativeArray' ? sgMembers(copyField(value)) : rejected;
  if (kind === 'array') return Array.isArray(value) ? sgMembers(copyField(value, undefined, true)) : rejected;
  if (kind === 'vector2d' || kind === 'rect2d') {
    if (kind === 'rect2d' && type(value) === 'roAssociativeArray')
      value = [value.x, value.y, value.width, value.height];
    if (!Array.isArray(value) || value.length !== (kind === 'rect2d' ? 4 : 2) || !value.every(Number.isFinite))
      return rejected;
    const [x, y, width, height] = value;
    return kind === 'rect2d' ? aa({ x, y, width, height }) : [x, y];
  }
  if (!Object.hasOwn(elements, kind)) return rejected;
  // Four numbers also describe one rectangle, just like a single AA.
  const singleRect =
    kind === 'rect2darray' && Array.isArray(value) && value.length === 4 && value.every(Number.isFinite);
  const array = Array.isArray(value) && !singleRect ? value : [value];
  const converted = Array.from(array, (item, i) =>
    convertField(elements[kind], item, subtype, array === value ? memberType(array, i, item) : tag)
  );
  return converted.includes(rejected) ? rejected : converted;
}

export function equalField(kind, before, after) {
  if (before === after) return true;
  if (kind === 'node') return !!before && before.issamenode(after);
  if (kind === 'rect2d' && before && after)
    return ['x', 'y', 'width', 'height'].every(key => before[key] === after[key]);
  if (kind === 'vector2d' || Object.hasOwn(elements, kind))
    return before?.length === after?.length && before.every((item, i) => equalField(elements[kind], item, after[i]));
  return false;
}
