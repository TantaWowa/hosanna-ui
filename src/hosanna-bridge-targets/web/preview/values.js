import { componentType, invokeComponent, taskSliceExpired } from './draw.js';
const sensitive = new WeakSet(),
  names = new WeakMap();
export const ro = Symbol('component');
export const fieldType = Symbol('SG field type');
export const callType = Symbol('SG callFunc return type');
export const returnedArrays = new WeakSet();
const callTypes = {
  Integer: 'roInt',
  Boolean: 'roBoolean',
  String: 'roString',
  Float: 'roFloat',
  Invalid: 'roInvalid',
};
const legacyTypes = { roFloat: 'Float', roBoolean: 'Boolean', roInvalid: 'Invalid' };

export function returnType(value, numeric) {
  if (typeof value === 'number') {
    if (numeric === 'float') return 'roFloat';
    if (numeric === 'longinteger') return 'LongInteger';
    if (numeric === 'double') return 'Double';
  }
  return callTypes[type(value)];
}
export function type(x) {
  if (x == null) return 'Invalid';
  if (componentType(x)) return componentType(x);
  if (x[ro]) return x[ro];
  if (Array.isArray(x)) return 'roArray';
  switch (typeof x) {
    case 'number':
      return Number.isInteger(x) ? 'Integer' : 'Float';
    case 'string':
      return 'String';
    case 'boolean':
      return 'Boolean';
    case 'function':
      return 'Function';
    default:
      return 'roAssociativeArray';
  }
}
export const aa = o => Object.assign(Object.create(null), o);
const isList = Array.isArray;
function norm(o, k) {
  if (typeof k === 'number') return Math.trunc(k);
  return sensitive.has(o) ? k : String(k).toLowerCase();
}
function get(o, k) {
  return o[norm(o, k)];
}
function set(o, k, v) {
  const n = norm(o, k);
  if (typeof n === 'number' && o[ro] === 'roByteArray') {
    // An indexed write grows a byte buffer with zeroes. Ordinary arrays keep holes.
    const start = o.length;
    o[n] = v & 0xff;
    if (n > start) o.fill(0, start, n);
    return;
  }
  if (typeof k === 'string' && !isList(o) && k !== n) {
    if (!names.has(o)) names.set(o, new Map());
    names.get(o).set(n, k);
  }
  if (n === '__proto__') throw Error('Invalid property');
  o[n] = v;
}
function fromData(x) {
  if (x == null) return undefined;
  if (isList(x)) return x.map(fromData);
  if (typeof x !== 'object') return x;
  const o = aa();
  for (const k in x) set(o, k, fromData(x[k]));
  return o;
}
function keys(o) {
  const map = names.get(o);
  return Object.keys(o)
    .map(k => map?.get(k) ?? k)
    .sort();
}
function compare(a, b, flags = '') {
  if (flags.includes('i') && typeof a === 'string') {
    a = a.toLowerCase();
    b = b.toLowerCase();
  }
  return (a > b ? 1 : a < b ? -1 : 0) * (flags.includes('r') ? -1 : 1);
}
const left = (s, n) => s.slice(0, Math.max(0, n)),
  right = (s, n) => (n > 0 ? s.slice(-n) : '');
function method(o, key, ...args) {
  const name = norm(o, key);
  const [a, b] = args;
  if (name === 'waitmessage' && componentType(o) === 'roMessagePort') return wait(a, o);
  if (componentType(o)) return invokeComponent(o, name, args);
  if (Object.hasOwn(o, name) && typeof o[name] === 'function') return o[name](...args);
  if (isList(o) && ['push', 'pop', 'shift', 'unshift', 'reverse', 'slice'].includes(name)) return o[name](...args);

  switch (name) {
    case 'setmodecasesensitive':
      sensitive.add(o);
      return;
    case 'count':
      return isList(o) ? o.length : Object.keys(o).length;
    case 'keys':
      return keys(o);
    case 'items':
      return keys(o).map(key => aa({ key, value: get(o, key) }));
    case 'doesexist':
      return Object.hasOwn(o, norm(o, a));
    case 'lookupci':
      if (sensitive.has(o)) {
        const key = Object.keys(o).find(k => k.toLowerCase() === a.toLowerCase());
        return key === undefined ? undefined : o[key];
      }
      return get(o, a);
    case 'lookup':
      return get(o, a);
    case 'addreplace':
      return set(o, a, b);
    case 'delete':
      if (isList(o)) return a >= 0 && o.splice(a, 1).length > 0;
      else {
        const k = norm(o, a);
        names.get(o)?.delete(k);
        return delete o[k];
      }
    case 'clear':
      if (isList(o)) o.length = 0;
      else {
        for (const k in o) delete o[k];
        names.delete(o);
      }
      return;
    case 'append':
      if (isList(o)) {
        for (const val of a) o.push(val);
      } else {
        for (const k of keys(a)) set(o, k, get(a, k));
      }
      return;
    case 'sort':
      return o.sort((l, r) => compare(l, r, a));
    case 'sortby':
      return o.sort((l, r) => compare(get(l, a), get(r, a), b));
    case 'peek':
      return o.at(-1);
    case 'insertat':
      o.splice(a, 0, b);
      return true;
    case 'join':
      return o.join(a);
    case 'tostr':
      if (a && typeof o === 'number')
        return a.replace(/%0?(\d*)\.?([0-9]*)([dfxX])/g, (_, pad, dp, t) =>
          (t === 'f'
            ? o.toFixed(+dp)
            : t === 'd'
              ? String(Math.trunc(o))
              : t === 'X'
                ? (o >>> 0).toString(16).toUpperCase()
                : (o >>> 0).toString(16)
          ).padStart(+pad, '0')
        );
      // Vector components can contain a signed floating-point zero.
      return Object.is(o, -0) ? '-0' : String(o);
    case 'getfloat':
      if (typeof o === 'number') return o;
      throw Error(type(o) + '.getFloat');
    case 'getboolean':
      if (typeof o === 'boolean') return o;
      throw Error(type(o) + '.getBoolean');
    case 'toint':
      return parseInt(o, 10) || 0;
    case 'tofloat':
      return parseFloat(o) || 0;
    case 'trim':
      return o.trim();
    case 'len':
      return o.length;
    case 'instr':
      return b === undefined ? o.indexOf(a) : o.indexOf(b, a);
    case 'mid':
      return b === undefined ? o.slice(a) : o.slice(a, a + b);
    case 'left':
      return left(o, a);
    case 'right':
      return right(o, a);
    case 'startswith':
      return o.startsWith(a);
    case 'endswith':
      return o.endsWith(a);
    case 'replace':
      return o.replaceAll(a, b);
    case 'split':
      return o.split(a);
    case 'tokenize':
      return o.split(new RegExp('[' + a + ']+')).filter(Boolean);
    default:
      throw Error(type(o) + '.' + name);
  }
}
// Wait cooperatively so the same thread can deliver input and field changes.
function* wait(ms, port) {
  const deadline = ms > 0 ? performance.now() + ms : Infinity;
  if (taskSliceExpired()) yield;
  do {
    if (port.PeekMessage() !== null && port.readyAt <= deadline) return port.GetMessage();
    if (performance.now() >= deadline) return;
    yield;
  } while (true);
}
export function runtime(createobject, readasciifile, matchfiles) {
  const global = aa();
  return {
    global,
    getglobalaa: () => global,
    createobject,
    readasciifile,
    matchfiles,
    fromData,
    method,
    aa,
    type,
    box: value => value,
    *readCall(owner, name, ...args) {
      const value = yield* this.result(method(owner, 'callfunc', name, ...args));
      return [value, owner[callType]?.(name, value)];
    },
    readField(owner, key) {
      const name = norm(owner, key);
      const value = owner[name];
      return [value, returnedArrays.has(owner) ? returnType(value) : owner[fieldType]?.(name, value)];
    },
    typed(fn, value, tag, version) {
      if (fn !== type || !tag) return version === undefined ? fn(value) : fn(value, version);
      return version === 3 ? (legacyTypes[tag] ?? tag) : tag;
    },
    get,
    set,

    bump: (o, k, x) => set(o, k, get(o, k) + x),
    each: o => (isList(o) ? o : keys(o)),
    dim: ([n, ...rest]) => Array.from({ length: n + 1 }, () => (rest.length ? Array(rest[0] + 1) : undefined)),
    not: x => (typeof x === 'number' ? ~x : !x),
    and: (x, y) => (typeof x === 'number' ? x & y : y),
    or: (x, y) => (typeof x === 'number' ? x | y : y),
    getinterface: (x, t) => {
      if (x == null) return;
      const kind = type(x);
      if (
        (t === 'ifToStr' && ['Float', 'Integer', 'String', 'Boolean'].includes(kind)) ||
        (t === 'ifInt' && kind === 'Integer') ||
        t === 'if' + kind ||
        t === 'if' + kind.slice(2)
      )
        return x;
    },
    // Script AAs and SG objects have no JavaScript prototype and may contain
    // cycles. Printing a handle must not coerce or walk its application data.
    print: (...args) =>
      console.log(
        args
          .map(x => {
            if (typeof x === 'number' && x >= 0) return ' ' + x;
            return x && typeof x === 'object' ? '<Component: ' + type(x) + '>' : x;
          })
          .join('')
      ),
    caught: e => console.warn('Caught', e.stack),
    rungarbagecollector: () => ({}),
    wait,
    *sleep(ms) {
      const end = performance.now() + ms;
      while (performance.now() < end) yield;
    },
    *result(value) {
      if (value && typeof value.next === 'function' && value[Symbol.iterator]) return yield* value;
      return value;
    },
    abs: Math.abs,
    atn: Math.atan,
    cos: Math.cos,
    sin: Math.sin,
    tan: Math.tan,
    exp: Math.exp,
    sqr: Math.sqrt,
    log: Math.log,
    cint: Math.round,
    int: Math.floor,
    fix: Math.trunc,
    rnd: n => (n > 0 ? Math.floor(Math.random() * n) + 1 : Math.random()),
    asc: s => s.charCodeAt(0) || 0,
    chr: n => String.fromCodePoint(Math.trunc(n)),
    left,
    right,
    len: s => s.length,
    mid: (s, i, n) => (n === undefined ? s.slice(i - 1) : s.slice(i - 1, i - 1 + n)),
    instr: (i, s, p) => s.indexOf(p, i - 1) + 1,
    string: (n, s) => String(s).repeat(n),
    lcase: s => s.toLowerCase(),
    ucase: s => s.toUpperCase(),
    stri: x => (x >= 0 ? ' ' : '') + Math.trunc(x),
    str: x => (x >= 0 ? ' ' : '') + x,
    val: (s, base) => (base ? parseInt(s, base) || 0 : parseFloat(s) || 0),
    parsejson: s => {
      try {
        return fromData(JSON.parse(s));
      } catch {
        return undefined;
      }
    },
    formatjson: x => JSON.stringify(x),
    deletefile: () => false,
    copyfile: () => false,
  };
}
