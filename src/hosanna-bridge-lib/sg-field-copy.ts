// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
// hs:exclude-from-platform roku - utility for web/native SG field copy-on-read; Roku uses native SG

/**
 * Copy-on-read for arrays/plain objects to match Roku SG behavior.
 * Class instances (e.g. SG nodes) are returned by reference.
 */
export function copyOnReadForSGField(val: any): any {
  return copySGFieldValue(val);
}

function copySGFieldValue(val: any, copies?: WeakMap<object, unknown>): any {
  if (val === undefined || val === null) return val;
  // SG nodes and other class instances must be returned by reference - never clone
  if (typeof val === 'object' && val !== null && typeof (val as any).isSameNode === 'function') {
    return val;
  }
  if (Array.isArray(val)) {
    copies ??= new WeakMap<object, unknown>();
    if (copies.has(val)) return copies.get(val);
    const copy: unknown[] = [];
    copies.set(val, copy);
    for (const item of val) copy.push(copySGFieldValue(item, copies));
    return copy;
  }
  if (typeof val === 'object' && val !== null && Object.getPrototypeOf(val) === Object.prototype) {
    copies ??= new WeakMap<object, unknown>();
    if (copies.has(val)) return copies.get(val);
    const copy: Record<string, unknown> = {};
    copies.set(val, copy);
    for (const key of Object.keys(val)) {
      Object.defineProperty(copy, key, {
        value: copySGFieldValue(val[key], copies),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    return copy;
  }
  return val;
}
