import { interfaceName, memberInterface, interfaceCallError } from './members.js';
import { componentType, hasComponentMethod, invokeComponent, taskSliceExpired } from './draw.js';
import {
  add,
  divide,
  equal,
  logical,
  longInteger,
  multiply,
  negate,
  not,
  order,
  power,
  quotient,
  remainder,
  subtract,
} from './operators.js';
import {
  associativeType,
  explicitBox,
  newBox,
  callType,
  declaredType,
  eventType,
  fieldType,
  memberType,
  memberTypes,
  nodeHandle,
  numberString,
  numericType,
  primitiveType,
  setType,
  storedType,
  str,
  typeName,
  textResult,
} from './valueTypes.js';
const sensitive = new WeakSet(),
  names = new WeakMap();
export const ro = Symbol('component');
export function type(x) {
  if (x == null) return 'Invalid';
  if (componentType(x)) return componentType(x);
  if (x[ro]) return x[ro];
  if (Array.isArray(x)) return 'roArray';
  return primitiveType(x) ?? (typeof x === 'function' ? 'Function' : 'roAssociativeArray');
}
export const aa = o => Object.assign(Object.create(null), o);
// Native lists are snapshots. Keep the array representation for indexed
// reads and for each, and a cursor local to each enumeration.
export function nativeList(names) {
  let index = 0;
  return Object.assign(names, {
    [ro]: 'roList',
    gethead: () => names[0],
    gettail: () => names.at(-1),
    getindex: () => names[index++],
    resetindex() {
      index = 0;
      return true;
    },
    toarray: () => names.slice(),
  });
}

const isList = Array.isArray;
function norm(o, k) {
  if (typeof k === 'number') return Math.trunc(k);
  return sensitive.has(o) ? k : String(k).toLowerCase();
}
// Dotted names and LookupCI ignore SetModeCaseSensitive. With multiple
// spellings Roku chooses the most recently inserted key, even after edits.
function dotKey(owner, name) {
  if (typeof owner === 'string') throw Error('Cannot access a field of a String');
  if (!sensitive.has(owner)) return name;
  return Object.keys(owner).findLast(key => key.toLowerCase() === name) ?? name;
}
function accessError(number, message) {
  return Object.assign(Error(message), { number });
}
function fieldName(owner, key, dotted) {
  if (dotted) {
    if (owner == null) throw accessError(236, 'Cannot read a field of invalid');
    if (typeof owner !== 'object' || isList(owner) || owner[descriptor])
      throw accessError(2, 'Cannot read a field of ' + type(owner));
    return dotKey(owner, key);
  }
  if (owner == null || typeof owner !== 'object' || owner[descriptor])
    throw accessError(231, 'Cannot index ' + type(owner));
  if (isList(owner)) {
    if (typeof key !== 'number' && typeof key !== 'bigint') throw accessError(232, 'Expected an array index');
    return Math.trunc(Number(key));
  }
  if (typeof key !== 'string') throw accessError(24, 'Expected a string key');
  return norm(owner, key);
}
// A BrightScript field read never returns an SG interface method. Keep
// plain records (including callable AA members) on the direct JS path.
function fieldValue(owner, key) {
  const value = owner[key];
  return typeof value === 'function' && owner[ro] === 'roSGNode' ? owner.getfield(key) : value;
}
function dot(o, k) {
  return fieldValue(o, fieldName(o, k, true));
}
function get(o, k) {
  return fieldValue(o, fieldName(o, k, false));
}
function set(o, k, v, tag) {
  const n = norm(o, k);
  if (typeof n === 'number' && o[ro] === 'roByteArray') {
    // An indexed write grows a byte buffer with zeroes. Ordinary arrays keep holes.
    const start = o.length;
    o[n] = v & 0xff;
    if (n > start) o.fill(0, start, n);
    return;
  }
  // Script AAs have no prototype. Never pass this key to an inherited
  // JavaScript setter on other receiver types.
  if (n === '__proto__' && Object.getPrototypeOf(o) !== null) throw Error('Invalid property');
  if (typeof k === 'string' && !isList(o)) {
    if (k === n) names.get(o)?.delete(n);
    else {
      if (!names.has(o)) names.set(o, new Map());
      names.get(o).set(n, k);
    }
  }
  if (tag && o[ro] === 'roSGNode') return o.setfield(n, v, tag);
  // Indexed writes retain the source type. AA members, array literals
  // and push() box their inputs, including a Double stored as roFloat.
  if (tag || memberTypes(o)) setType(o, n, isList(o) ? tag : associativeType(v, tag));
  o[n] = v;
}
// SceneGraph field transfers build a case-insensitive AA, even for
// ParseJson input. Preserve the original spelling and the stored type.
export function copyFieldMember(source, target, key, value) {
  set(target, names.get(source)?.get(key) ?? key, value, memberTypes(source)?.[key]);
}
function increment(value, tag, delta) {
  const kind = numericType(tag);
  return [add(value, delta, kind), kind];
}

function fromData(x, parsed = false) {
  if (x == null) return undefined;
  if (typeof x !== 'object') return x;
  const list = isList(x);
  const o = list ? [] : aa();
  if (parsed && !list) sensitive.add(o);
  for (const k in x) {
    const key = list ? Number(k) : k;
    const value = fromData(x[k], parsed);
    set(o, key, value);
    // ParseJson stores scalars unboxed. A later assignment replaces
    // this slot tag with the usual literal/assignment type.
    if (parsed) setType(o, norm(o, key), typeof value === 'string' ? textResult : primitiveType(value));
  }
  return o;
}
export function clearRecord(o) {
  const tags = memberTypes(o);
  if (tags) for (const k in tags) delete tags[k];
  for (const k in o) delete o[k];
  names.delete(o);
}
function keys(o) {
  const map = names.get(o);
  return Object.keys(o)
    .sort()
    .map(k => map?.get(k) ?? k);
}
function makeSensitive(o) {
  // Existing entries keep their latest spelling, value and slot type.
  const spellings = names.get(o);
  if (spellings) {
    const tags = memberTypes(o);
    for (const [key, spelling] of spellings) {
      o[spelling] = o[key];
      delete o[key];
      if (tags && Object.hasOwn(tags, key)) {
        tags[spelling] = tags[key];
        delete tags[key];
      }
    }
    names.delete(o);
  }
  sensitive.add(o);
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
// Both queries return opaque interfaces, never the underlying object.
// A handle can rediscover its own methods but cannot dispatch them.
const descriptor = Symbol('interface');
function describeInterface(name) {
  if (name) return Object.freeze(aa({ [ro]: name, [descriptor]: true }));
}
function valueKind(value, tag) {
  return typeof value === 'number' ? (numericType(tag) ?? type(value)) : type(value);
}
function getInterface(value, name, tag) {
  if (typeof name !== 'string') throw accessError(24, 'Expected an interface name');
  return describeInterface(interfaceName(value, valueKind(value, tag), name));
}
function findMemberFunction(value, name, tag) {
  return describeInterface(memberInterface(value, valueKind(value, tag), name));
}
function methodName(owner, key, args, typed) {
  if (owner?.[descriptor] && args) {
    const code = interfaceCallError(owner[ro], key.toLowerCase(), args.length, typed ? args[0]?.[0] : args[0]);
    throw accessError(code, owner[ro] + '.' + key);
  }
  return sensitive.has(owner) ? dotKey(owner, key) : norm(owner, key);
}
// The Ultra also round-trips an isolated surrogate as three bytes.
// Keep normal Unicode, including supplementary characters, on the native path.
function encodeComponent(value) {
  if (value.isWellFormed()) return encodeURIComponent(value);
  const continuation = bits => '%' + (0x80 | (bits & 63)).toString(16).toUpperCase();
  return Array.from(value, character => {
    if (character.isWellFormed()) return encodeURIComponent(character);
    const unit = character.charCodeAt(0);
    return '%ED' + continuation(unit >> 6) + continuation(unit);
  }).join('');
}

// Roku checks every escape, but decodes UTF-8 only up to the first zero byte.
function decodeComponent(value) {
  const end = value.indexOf('%00');
  if (end >= 0) {
    if (/%(?![0-9a-f]{2})/i.test(value.slice(end + 3))) return '';
    value = value.slice(0, end);
  }
  const input = value.replace(/%ed%([ab][0-9a-f])%([89ab][0-9a-f])/gi, (_, high, low) =>
    String.fromCharCode(0xd000 | ((parseInt(high, 16) & 63) << 6) | (parseInt(low, 16) & 63))
  );
  try {
    return decodeURIComponent(input);
  } catch (error) {
    if (error instanceof URIError) return '';
    throw error;
  }
}
function method(o, key, ...args) {
  const name = methodName(o, key, args);
  const [a, b] = args;
  if (name === 'waitmessage' && componentType(o) === 'roMessagePort') return wait(a, o);
  if (componentType(o)) return invokeComponent(o, name, args);
  if (Object.hasOwn(o, name) && typeof o[name] === 'function') return o[name](...args);
  if (isList(o) && ['push', 'pop', 'shift', 'unshift', 'reverse', 'slice'].includes(name)) return o[name](...args);

  switch (name) {
    case 'setmodecasesensitive':
      makeSensitive(o);
      return;
    case 'count':
      return isList(o) ? o.length : Object.keys(o).length;
    case 'keys':
      return keys(o);
    case 'items':
      return keys(o).map(key => {
        const item = aa({ key, value: get(o, key) });
        setType(item, 'value', memberType(o, norm(o, key), item.value));
        return item;
      });
    case 'doesexist':
      return Object.hasOwn(o, norm(o, a));
    case 'lookupci':
      return dot(o, a.toLowerCase());
    case 'lookup':
      return get(o, a);
    case 'addreplace':
      return set(o, a, b);
    case 'delete':
      if (isList(o)) return a >= 0 && o.splice(a, 1).length > 0;
      else {
        const k = norm(o, a);
        if (!Object.hasOwn(o, k)) return false;
        names.get(o)?.delete(k);
        setType(o, k, undefined);
        return delete o[k];
      }
    case 'clear':
      if (isList(o)) o.length = 0;
      else clearRecord(o);
      return;
    case 'append':
      if (isList(o)) {
        for (const val of a) o.push(val);
      } else {
        for (const k of keys(a)) {
          const value = get(a, k);
          set(o, k, value, memberType(a, norm(a, k), value));
        }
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
    case 'encodeuricomponent':
    case 'decodeuricomponent':
      if (typeof o !== 'string' || args.length) throw accessError(244, type(o) + '.' + name);
      return name === 'encodeuricomponent' ? encodeComponent(o) : decodeComponent(o);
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
      if (Object.getOwnPropertyDescriptor(o, name)?.value !== undefined)
        throw accessError(224, 'Value is not callable');
      throw accessError(244, type(o) + '.' + name);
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
// Imported only by --debug. Watch expressions can use the source's
// spelling without proxying any values passed to the running program.
export function inspectionView() {
  const views = new WeakMap();
  function inspect(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    if (!views.has(value)) {
      views.set(
        value,
        new Proxy(value, {
          get(target, name) {
            if (typeof name !== 'string') return target[name];
            const key = fieldName(target, name, false);
            // Raw DevTools can still call an unshadowed native method.
            if (target[ro] === 'roSGNode' && target.hasfield(key)) return inspect(target.getfield(key));
            return inspect(target[key]);
          },
        })
      );
    }
    return views.get(value);
  }
  return inspect;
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
    numericType,
    textResult,
    add,
    subtract,
    multiply,
    negate,
    increment,
    divide,
    quotient,
    remainder,
    equal,
    order,
    power,
    declaredType,
    invoke,
    readMethod,
    resolveMethod,
    missingMethod,
    scriptFunction: value => (value?.brs ? value : undefined),
    moveCall(fn, receiver, bindings, ...pairs) {
      return invokePairs(this, fn, receiver, pairs, bindings);
    },
    withOwners(pair, bindings) {
      pair[2] = bindings;
      return pair;
    },
    frame: value => (value instanceof Frame ? value : undefined),
    finish(frame, declared, value, tag) {
      if (frame) frame.result = declaredType(declared, value, tag);
      return convertNumber(declared, value);
    },
    convertNumber,
    readField(owner, key, dotted) {
      const name = fieldName(owner, key, dotted);
      const value = fieldValue(owner, name);
      return [value, memberType(owner, name, value)];
    },
    typedPair(fn, [value, tag], version) {
      return this.typed(fn, value, tag, version);
    },
    typed(fn, value, tag, version) {
      if (fn !== type || !tag) return version === undefined ? fn(value) : fn(value, version);
      return typeName(tag, version);
    },
    array(...items) {
      const values = items.map(item => item[0]);
      items.forEach(([, tag], i) => setType(values, i, storedType(tag)));
      return values;
    },
    record(...entries) {
      const result = aa();
      for (let i = 0; i < entries.length; i += 2) {
        const [value, tag] = entries[i + 1];
        set(result, entries[i], value, tag);
      }
      return result;
    },
    *entries(owner) {
      if (isList(owner)) {
        for (let i = 0; i < owner.length; i++) yield this.readField(owner, i);
      } else for (const key of keys(owner)) yield [key];
    },
    printValues(...items) {
      console.log(
        items
          .map(([value, tag]) => {
            if (value === undefined) return 'invalid';
            if (typeof value === 'number' || typeof value === 'bigint') {
              const padding = ['Float', 'Double', 'roFloat'].includes(typeName(tag, 3)) ? ' ' : '';
              return (value >= 0 ? ' ' : '') + numberString(value, tag) + padding;
            }
            return typeof value === 'object' ? '<Component: ' + type(value) + '>' : value;
          })
          .join('')
      );
    },
    get,
    dot,
    set,
    assign(owner, key, [value, tag]) {
      return this.set(owner, key, value, tag ?? (isList(owner) ? primitiveType(value) : undefined));
    },

    assignResult(pair, owner, key) {
      return this.assign(owner, key, pair);
    },
    bump(owner, key, delta, dotted) {
      const name = dotted ? dotKey(owner, key) : norm(owner, key);
      const value = fieldValue(owner, name);
      const [next, tag] = increment(value, memberType(owner, name, value), delta);
      set(owner, key, next, tag ?? (isList(owner) ? primitiveType(next) : undefined));
    },
    each: o => (isList(o) ? o : keys(o)),
    dim: ([n, ...rest]) => Array.from({ length: n + 1 }, () => (rest.length ? Array(rest[0] + 1) : undefined)),
    not,
    logical,
    findmemberfunction: findMemberFunction,
    getinterface: getInterface,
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
    // Run(path) is a separate Roku built-in. The preview only executes
    // the statically compiled channel, never code loaded from a script URI.
    runScript(path) {
      if (!arguments.length) throw accessError(241, 'Wrong number of function parameters.');
      if (typeof path !== 'string' && !Array.isArray(path)) throw accessError(24, 'Type Mismatch.');
      console.warn('Run() cannot load scripts dynamically in preview. Returning invalid.');
    },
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
    // No localization table is mounted in preview. Roku returns the source
    // unchanged, leaving placeholder replacement to the caller.
    tr: source => source,
    stri: x => (x >= 0 ? ' ' : '') + Math.trunc(x),
    str,
    val: (s, base) => (base ? parseInt(s, base) || 0 : parseFloat(s) || 0),
    parsejson: s => {
      try {
        return fromData(JSON.parse(s), true);
      } catch {
        return undefined;
      }
    },
    formatjson: x =>
      JSON.stringify(x, (_, value) => {
        if (value === undefined) return null;
        if (typeof value === 'bigint') return JSON.rawJSON(String(value));
        if (type(value) !== 'roAssociativeArray') return value;
        return Object.fromEntries(keys(value).map(key => [key, get(value, key)]));
      }),
    deletefile: () => false,
    copyfile: () => false,
  };
}

function convertNumber(declared, value) {
  if (typeof value === 'bigint') {
    if (declared === 'integer') return Number(BigInt.asIntN(32, value));
    if (declared === 'double' || declared === 'float') value = Number(value);
    else return value;
  }
  if (typeof value !== 'number') return value;
  if (declared === 'integer') return value | 0;
  if (declared === 'longinteger') return longInteger(BigInt(Math.trunc(value) || 0));
  if (declared === 'float') return Math.fround(value);
  return value;
}

// One frame per script invocation. Each suspended or nested call owns its
// result and argument tags. Native JS methods only receive the raw values.
class Frame {
  constructor(args) {
    this.args = args;
  }
}

// Only imported by --debug. A statement needs the same parameter frame as
// invoke(), but discards the return tag. Leave native calls lazy so they
// cannot run before the user's breakpoint on the call.
export function prepareCall(runtime, fn, pairs, bindings) {
  if (!fn?.brs) return runtime.invoke(fn, undefined, ...pairs);
  const args = pairs.map(pair => pair[0]);
  args.length = fn.length;
  const frame = new Frame(pairs);
  if (bindings) frame.bindings = bindings;
  return fn(...args, frame);
}

function invoke(fn, receiver, ...pairs) {
  return invokePairs(this, fn, receiver, pairs);
}

function* invokePairs(runtime, fn, receiver, pairs, bindings) {
  if (typeof fn !== 'function') throw accessError(224, 'Value is not callable');
  const args = pairs.map(pair => pair[0]);
  if (fn?.brs) {
    const frame = new Frame(pairs);
    if (bindings) frame.bindings = bindings;
    args.length = fn.length;
    const value = yield* fn.apply(receiver, [...args, frame]);
    return [value, frame.result];
  }
  if (fn === findMemberFunction || fn === getInterface) return [fn(args[0], args[1], pairs[0]?.[1])];
  const value = yield* runtime.result(fn.apply(receiver, args));
  if (fn === runtime.box) return [value, newBox(value, pairs[0][1])];
  if (fn === runtime.formatjson || fn === runtime.left || fn === runtime.str) return [value, textResult];
  return [value];
}

// Follow data containers, never the SceneGraph behind a node. Stop at the
// moved AA on both walks: another variable holding the AA itself is emptied
// too. Repeated references to one nested object count only once.
function externalReferences(source, bindings) {
  if (type(source) !== 'roAssociativeArray') return 0;
  function collect(pending, root) {
    const found = new Set([source]);
    function children(value) {
      const tags = memberTypes(value);
      for (const key of Object.keys(value)) {
        pending.push(value[key]);
        if (explicitBox(tags?.[key])) found.add(tags[key]);
      }
    }
    if (root) children(root);
    while (pending.length) {
      const value = pending.pop();
      if (!value || typeof value !== 'object' || found.has(value)) continue;
      if (explicitBox(value)) {
        found.add(value);
        continue;
      }
      const kind = type(value);
      if (kind !== 'roSGNode' && kind !== 'roAssociativeArray' && kind !== 'roArray') continue;
      found.add(value);
      if (kind !== 'roSGNode') children(value);
    }
    found.delete(source);
    return found;
  }
  const nested = collect([], source);
  if (!nested.size) return 0;
  const roots = [];
  while (bindings) {
    const [frame, read] = bindings;
    roots.push(...read());
    bindings = frame?.bindings;
  }
  const outside = collect(roots);
  let count = 0;
  for (const value of nested) if (outside.has(value)) count++;
  return count;
}

// A dotted call resolves its member before evaluating arguments. An
// indexed call reads a stored value and never resolves a native method.
// Preserve the selected function if an argument subsequently replaces it.
function missingMethod(tag) {
  return { receiver: [], skipped: [undefined, tag] };
}

function resolveMethod(receiver, key, indexed, optional) {
  const [owner, tag] = receiver;
  if (indexed) {
    const index = fieldName(owner, key, false);
    if (!Object.hasOwn(owner, index)) return missingMethod();
    const value = owner[index];
    if (value === undefined) return missingMethod('roInvalid');
    if (typeof value === 'function' && !value.brs) return missingMethod();
    return { receiver, key: typeof value === 'function' ? value : undefined };
  }
  if (owner == null) {
    if (optional) return missingMethod();
    throw accessError(236, 'Cannot read a field of invalid');
  }
  const name = methodName(owner, key);
  const value = Object.getOwnPropertyDescriptor(owner, name)?.value;
  if (typeof value === 'function' && value.brs) return { receiver, key: value };
  const kind = valueKind(owner, tag);
  if (
    typeof value === 'function' ||
    memberInterface(owner, kind, key) ||
    (isList(owner) && (key === 'insertat' || memberInterface(owner, 'roArray', key))) ||
    (componentType(owner) && hasComponentMethod(owner, key))
  )
    return { receiver, key: name };
  if (value !== undefined) return { receiver, key: undefined };
  if (optional) return missingMethod();
  throw accessError(244, kind + '.' + key);
}

function* readMethod([owner, tag, bindings], key, ...pairs) {
  if (key === undefined) throw accessError(224, 'Value is not callable');
  if (typeof key === 'function')
    return yield* invokePairs(this, key, isList(owner) ? undefined : owner, pairs, bindings);
  if (owner == null) throw accessError(236, 'Cannot read a field of invalid');
  const name = methodName(owner, key, pairs, true);
  if (name === 'callfunc' && owner[callType]) return owner[callType](...pairs);
  if (Object.hasOwn(owner, name) && owner[name]?.brs) return yield* invokePairs(this, owner[name], owner, pairs, bindings);
  if (name === 'tostr' && !pairs.length && typeof owner === 'number') return [numberString(owner, tag), textResult];
  const args = pairs.map(pair => pair[0]);
  if (name === 'issameobject' && owner[ro] === 'roUtils') {
    if (args[0]?.[descriptor]) return [false];
    if (explicitBox(pairs[0]?.[1])) return [pairs[0][1] === pairs[1]?.[1]];
  }
  if (name === 'moveintofield' && bindings && owner[ro] === 'roSGNode')
    args[2] = externalReferences(args[1], bindings);
  if (name === 'setfield' && owner[ro] === 'roSGNode') args[2] = pairs[1]?.[1];
  if (name === 'lookupci' && !Object.hasOwn(owner, name)) return this.readField(owner, args[0].toLowerCase(), true);
  if (name === 'addreplace' && !Object.hasOwn(owner, name)) return [this.set(owner, ...args, pairs[1]?.[1])];
  if (isList(owner) && !owner[ro]) {
    const tags = memberTypes(owner);
    const size = owner.length;
    if (tags) tags.length = size;
    switch (name) {
      case 'push':
        pairs.forEach(([, kind], i) => setType(owner, size + i, storedType(kind)));
        break;
      case 'unshift':
        tags?.unshift(...pairs.map(() => undefined));
        pairs.forEach(([, kind], i) => setType(owner, i, storedType(kind)));
        break;
      case 'insertat':
        tags?.splice(args[0], 0, undefined);
        setType(owner, args[0], storedType(pairs[1]?.[1]));
        break;
      case 'append':
        memberTypes(args[0])?.forEach((kind, i) => setType(owner, size + i, kind));
        break;
      case 'delete':
        if (args[0] >= 0) tags?.splice(args[0], 1);
        break;
      case 'clear':
        if (tags) tags.length = 0;
        break;
      case 'reverse':
        tags?.reverse();
        break;
      case 'sort':
      case 'sortby':
        if (tags) {
          const ordered = owner.map((v, i) => [v, tags[i]]);
          ordered.sort(([a], [b]) =>
            name === 'sort' ? compare(a, b, args[0]) : compare(get(a, args[0]), get(b, args[0]), args[1])
          );
          ordered.forEach(([value, kind], i) => {
            owner[i] = value;
            tags[i] = kind;
          });
          return [owner];
        }
        break;
      case 'slice': {
        const value = owner.slice(...args);
        tags?.slice(...args).forEach((kind, i) => setType(value, i, kind));
        return [value];
      }
      case 'pop':
      case 'shift':
      case 'peek': {
        const index = name === 'shift' ? 0 : size - 1;
        const kind = memberType(owner, index, owner[index]);
        if (name !== 'peek') tags?.[name]();
        return [this.method(owner, name), kind];
      }
    }
  }
  const result = yield* this.result(this.method(owner, name, ...args));
  if (result && typeof result === 'object' && owner[ro] === 'roSGNode') {
    if (name === 'getchildren') return [result.map(nodeHandle)];
    if (name === 'findnode' || name === 'getchild' || name === 'getparent' || name === 'getscene')
      return [nodeHandle(result)];
  }
  if (name === 'deepcopy' && owner[ro] === 'roUtils' && primitiveType(result))
    return [result, newBox(result, result === undefined ? undefined : pairs[0][1])];
  if (name === 'tostr' || name === 'encodeuricomponent' || name === 'decodeuricomponent') return [result, textResult];
  if (name === 'getfield' && owner[fieldType]) return [result, owner[fieldType](norm(owner, args[0]), result)];
  if (name === 'getdata') return [result, owner[eventType]];
  if (owner[ro] === 'roDateTime' && (name === 'assecondslong' || name === 'asmillisecondslong'))
    return [result, 'LongInteger'];
  if (name === 'lookup') return [result, memberType(owner, norm(owner, args[0]), result)];
  if (name === 'getfloat' || name === 'tofloat') return [result, 'Float'];
  return [result];
}
