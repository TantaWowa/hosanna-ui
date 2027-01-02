import { scalarText, scopeRows } from './scopes.js';
import { ro } from './values.js';

// Debug-only. The compiler supplies a direct expression for this invocation.
// Look up names lazily, so short-circuited operands never cause a failure.
export function watch(runtime, functions, entries, evaluate, names, argumentCount) {
  if (typeof evaluate !== 'function')
    return JSON.stringify(scopeRows(runtime, functions, entries, names, argumentCount, evaluate));
  const values = new Map(entries.map(([key, value, tag]) => [key, [value, tag]]));
  function lookup(name) {
    if (values.has(name)) return values.get(name);
    if (Object.hasOwn(functions, name) && functions[name]?.brs) return [functions[name]];
    throw Error('Unknown variable: ' + name);
  }

  // Only compiler-approved reads can reach these dispatch paths. A built-in
  // name can still refer to an application function in this particular scope.
  const builtins = new Proxy(runtime, {
    get(target, name) {
      if (values.has(name) || functions[name] !== target[name]) throw Error('Unsupported Watch call: ' + name);
      return target[name];
    },
  });
  function check(owner, key) {
    if (owner == null) throw Error('Cannot read a field of invalid');
    if (typeof key !== 'string' && typeof key !== 'number') throw Error('Invalid index');
    if (typeof owner === 'function' || ['__proto__', 'constructor', 'prototype'].includes(String(key).toLowerCase()))
      throw Error('Unsupported Watch field');
  }
  const reads = Object.create(runtime);
  reads.get = (owner, key) => {
    check(owner, key);
    return runtime.get(owner, key);
  };
  reads.dot = (owner, key) => {
    check(owner, key);
    return runtime.dot(owner, key);
  };
  reads.readField = (owner, key, dotted) => {
    check(owner, key);
    return runtime.readField(owner, key, dotted);
  };
  reads.resolveMethod = (pair, name, indexed, optional) => {
    if (pair[0] != null) check(pair[0], name);
    const target = runtime.resolveMethod(pair, name, indexed, optional);
    // A case-sensitive AA can shadow a built-in under another spelling.
    // Check the actual resolved target before a Watch can invoke it.
    if (typeof target.key === 'function') throw Error('Unsupported Watch call: ' + name);
    return target;
  };
  reads.readMethod = (pair, name, ...args) => {
    const [owner] = pair;
    check(owner, name);
    if (name === 'getfield' && args.length !== (owner[ro] === 'roSGNodeEvent' ? 0 : 1))
      throw Error('Wrong argument count for getField');
    if (args.length && ['getfield', 'lookup', 'lookupci', 'hasfield'].includes(name)) check(owner, args[0][0]);
    if (Object.hasOwn(owner, name) && typeof owner[name] === 'function' && (!owner[ro] || owner[name].brs))
      throw Error('Unsupported Watch call: ' + name);
    return runtime.readMethod(pair, name, ...args);
  };

  try {
    const result = evaluate(reads, builtins, lookup).next();
    if (!result.done) throw Error('Watch cannot suspend');
    const [value, tag] = result.value;
    // Leave objects live and expandable through the built-in Edge adapter.
    // The extension unwraps the type prefix from scalar string results.
    if (value && (typeof value === 'object' || typeof value === 'function')) return value;
    const type = runtime.typed(runtime.type, value, tag);
    return '@' + type + ':' + scalarText(value, type, tag);
  } catch (error) {
    return '@Error:' + error.message;
  }
}
