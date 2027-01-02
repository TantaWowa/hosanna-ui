// Imported only by a debug channel. A script shared by two XML files has
// one source location but a different dispatch table for each instance.
import { nodeState, numberString } from './valueTypes.js';
import { ro } from './values.js';

const spaces = new WeakMap();
const identities = new WeakMap();
let nextId = 1;

export function registerSpace(functions, { component, sources }) {
  const space = spaces.get(functions) ?? { methods: new Map(), members: new Map(), fields: new Map() };
  space.owner = component?.name;
  for (const field of component?.fields ?? []) space.fields.set(field.toLowerCase(), field);
  for (const source of sources) {
    for (const member of source.members) space.members.set(member.toLowerCase(), member);
    // Registration follows the same base-to-derived order as dispatch.
    for (const [name, line] of source.functions) {
      space.methods.set(name.toLowerCase(), { name, owner: space.owner, file: source.file, line });
    }
  }
  spaces.set(functions, space);
}

// A repeated read can produce a fresh BRS handle for the same live node.
// Keep instance numbers and expansion cycle guards stable across reads.
const instance = value => value?.[nodeState]?.top ?? value;

function identity(value) {
  value = instance(value);
  if (!identities.has(value)) identities.set(value, nextId++);
  return '#' + identities.get(value);
}

function nodeName(node) {
  const name = node.subtype() + ' ' + identity(node);
  try {
    return node.id ? name + ' (' + node.id + ')' : name;
  } catch {
    // The scene can be present before its fields are readable from Main.
    return name;
  }
}

export function scalarText(value, type, tag) {
  if (type === '<uninitialized>') return type;
  return value === undefined ? 'invalid' : numberString(value, tag);
}

const unavailable = name => ({ name, value: '<unavailable>', type: 'Unavailable' });

// Resolve just one branch in the paused frame. The editor sends numeric
// indexes only. Never evaluate an app field name or serialize a live object.
export function scopeRows(runtime, functions, entries, names, argumentCount, { path, start = 0, count, filter }) {
  const space = spaces.get(functions);
  const receiver = entries[0][1];
  const top = space.owner && runtime.global.top?.[ro] === 'roSGNode' ? runtime.global.top : undefined;
  if (!path.length) {
    const owner = top ? nodeName(top) : (space.owner || 'Script') + ' ' + identity(runtime.global);
    const id = receiver && typeof receiver === 'object' ? ' ' + identity(receiver) : '';
    const bound = receiver === runtime.global ? owner : runtime.type(receiver) + id + ' in ' + owner;
    return [
      { name: 'Locals', presentationHint: 'locals' },
      { name: 'Arguments', presentationHint: 'arguments' },
      { name: 'm · ' + bound },
      { name: space.owner ? 'Component functions' : 'Script functions' },
      ...(space.owner ? [{ name: 'Inherited functions' }] : []),
    ];
  }

  const [scope, ...indexes] = path;
  if (scope === 3 || scope === 4) {
    return [...space.methods.values()]
      .filter(method => (method.owner === space.owner) === (scope === 3))
      .map(({ name, owner, file, line }) => ({
        name,
        type: 'Function',
        value: (owner ? owner + ' · ' : '') + file + ':' + line,
      }));
  }

  const seen = new Set();
  function children(owner, expression) {
    seen.add(instance(owner));
    const array = Array.isArray(owner);
    const node = owner[ro] === 'roSGNode';
    const isTop = top && instance(owner) === top;
    const first =
      isTop ? ['id', 'content', 'focusedchild'] : owner === runtime.global && top ? ['top', 'global'] : [];
    // The regular AA iterator preserves indexed key spelling. A thrown
    // error's message is readable in BrightScript but non-enumerable in JS.
    const fields = () => (node ? owner.keys() : owner instanceof Error ? ['message'] : runtime.each(owner));
    const keys = array ? undefined : [...new Set([...first, ...fields()])];
    return {
      size: array ? owner.length : keys.length,
      array,
      read(i) {
        const key = array ? i : keys[i];
        const spelling = isTop ? space.fields.get(key) : owner === runtime.global && space.members.get(key);
        const name = spelling || (node && key === 'focusedchild' ? 'focusedChild' : String(key));
        if (node && !Object.hasOwn(owner, key)) return { name };
        // An AA can contain both "Flag" and "FLAG". A dotted lookup would
        // collapse them when using Add to Watch on a specific entry.
        const suffix = array
          ? '[' + key + ']'
          : node && /^[a-z_]\w*$/i.test(name)
            ? '.' + name
            : '["' + key.replaceAll('"', '""') + '"]';
        try {
          return { name, expression: expression + suffix, pair: runtime.readField(owner, key) };
        } catch {
          return { name };
        }
      },
    };
  }
  function variables() {
    if (scope === 2) {
      if (expandable(receiver)) return children(receiver, 'm');
      return { size: 1, read: () => ({ name: 'm', expression: 'm', pair: entries[0].slice(1) }) };
    }
    const offset = scope === 0 ? argumentCount : 0;
    return {
      size: scope === 0 ? names.length - argumentCount : argumentCount,
      read(i) {
        const name = names[i + offset];
        return { name, expression: name, pair: entries[i + offset + 1].slice(1) };
      },
    };
  }
  function expandable(value) {
    return Array.isArray(value) || ['roSGNode', 'roAssociativeArray'].includes(runtime.type(value));
  }
  function describe({ name, expression, pair }) {
    if (!pair) return unavailable(name);
    const [value, tag] = pair;
    const type = runtime.typed(runtime.type, value, tag);
    const row = { name, type, evaluateName: expression };
    if (expandable(value)) {
      row.value = Array.isArray(value)
        ? type + '(' + value.length + ')'
        : value[ro] === 'roSGNode'
          ? nodeName(value)
          : type;
      if (seen.has(instance(value))) row.value += ' (cycle)';
      else {
        row.expandable = true;
        if (Array.isArray(value)) row.indexedVariables = value.length;
      }
    } else if (value && ['object', 'function'].includes(typeof value)) row.value = type;
    else {
      const text = scalarText(value, type, tag);
      row.value = typeof value === 'string' ? "'" + text.replaceAll("'", "\\'") + "'" : text;
    }
    return row;
  }

  let branch = variables();
  for (const i of indexes) {
    const { pair, expression } = branch.read(i);
    if (!pair || seen.has(instance(pair[0])) || !expandable(pair[0])) return [];
    branch = children(pair[0], expression);
  }
  if (filter && (filter === 'indexed') !== !!branch.array) return [];
  const rows = [];
  const end = Math.min(branch.size, start + (count || branch.size));
  for (let i = start; i < end; i++) rows.push(describe(branch.read(i)));
  return rows;
}
