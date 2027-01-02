// A node may expose both a field and an interface method called Keys,
// Count or even getField. Keep the method callable on the JS object and
// give only conflicting fields separate storage, local to that node.
type Fields = Record<string, unknown>;
const methodFields = new WeakMap<object, Fields>();
const inheritedMethods = new WeakMap<object, Map<string, boolean>>();

// Class methods and renderer accessors have stable descriptors. Only
// inspect them on first use, without invoking a getter on a write.
function isMethod(prototype: object, name: string) {
  let cache = inheritedMethods.get(prototype);
  if (!cache) {
    cache = new Map();
    inheritedMethods.set(prototype, cache);
  }
  const known = cache.get(name);
  if (known !== undefined) return known;
  for (let owner = prototype; owner; owner = Object.getPrototypeOf(owner)) {
    const member = Object.getOwnPropertyDescriptor(owner, name);
    if (!member) continue;
    const method = typeof member.value === 'function';
    cache.set(name, method);
    return method;
  }
  return false;
}

// Resolve once when declaring a field, including interfaces implemented
// with own functions on the BrightScript bridge's null-prototype record.
export function fieldStorage(node: Fields, name: string): Fields {
  if (!(name in node)) return node;
  const member = Object.getOwnPropertyDescriptor(node, name);
  if (member ? typeof member.value !== 'function' : !isMethod(Object.getPrototypeOf(node), name)) return node;
  let fields = methodFields.get(node);
  if (!fields) {
    fields = Object.create(null) as Fields;
    methodFields.set(node, fields);
  }
  return fields;
}

// No descriptor allocation or getter reads on the ordinary JS node path.
export function fieldTarget(node: Fields, name: string): Fields | undefined {
  const fields = methodFields.get(node);
  if (fields && name in fields) return fields;
  if (!(name in node)) return undefined;
  if (!Object.prototype.hasOwnProperty.call(node, name) && isMethod(Object.getPrototypeOf(node), name)) return undefined;
  return node;
}
