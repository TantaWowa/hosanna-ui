import { isSGSubtype, nativeParent, nativeSubtype } from '../sg/VirtualNodeUtils';

// XML declarations and live library namespaces take precedence over native
// names. A stale handle must not acquire a replacement component's ancestors.
export function nodeType(components, type) {
  const spec = key => (Object.hasOwn(components, key) ? components[key].spec : undefined);
  const definition = components[type];
  const subtype = definition?.spec.name ?? nativeSubtype(type);
  return {
    subtype: () => subtype,
    parentsubtype(name) {
      const parent = spec(name.toLowerCase())?.base ?? nativeParent(name);
      return spec(parent.toLowerCase())?.name ?? parent;
    },
    issubtype(name) {
      if (definition && definition !== components[type]) return false;
      return isSGSubtype(type, name, spec);
    },
  };
}
