// The preview receives compiled definitions, never a URL to fetch. The
// registration lives until the last loader of that provider releases it.
export function libraryRegistry(libraries = {}, components, cleanup) {
  const users = new Map();
  const names = new Set();
  for (const library of Object.values(libraries)) {
    if (!library.error) for (const { spec } of Object.values(library)) names.add(spec.name.toLowerCase());
  }
  function register(library) {
    if (!library) return 'Supply a local ZIP in pkg:/ or --resources';
    if (library.error) return library.error;
    const count = users.get(library) ?? 0;
    if (!count) {
      const duplicate = Object.keys(library).find(name => Object.hasOwn(components, name));
      if (duplicate) return 'Duplicate component ' + duplicate;
      // An old node must not inherit the new registration's ancestry.
      for (const [name, definition] of Object.entries(library)) components[name] = { ...definition };
    }
    users.set(library, count + 1);
  }
  function bind({ top, view, observers }) {
    let uri = '';
    let status = 'none';
    let pending;
    let active;
    function release() {
      pending = undefined;
      if (!active) return;
      const count = users.get(active) - 1;
      if (count) users.set(active, count);
      else {
        users.delete(active);
        for (const name of Object.keys(active)) delete components[name];
      }
      active = undefined;
    }
    function change(value) {
      status = value;
      observers.notifyChange('loadstatus', value);
    }
    function setUri(value) {
      if (value === uri) return;
      release();
      uri = value;
      if (!uri) return change('none');
      const library = Object.hasOwn(libraries, uri) ? libraries[uri] : undefined;
      // Defer completion so init can observe an XML child. On Roku an
      // absent local package goes directly to failed without loading.
      const load = () => {
        if (pending !== load) return;
        pending = undefined;
        const error = register(library);
        if (error) {
          console.warn('ComponentLibrary ' + (top.id || 'unnamed') + ': ' + error);
          change('failed');
          return;
        }
        active = library;
        change('ready');
      };
      pending = load;
      queueMicrotask(load);
      if (library) change('loading');
    }
    Object.defineProperties(top, {
      loadstatus: { get: () => status },
      uri: { get: () => uri, set: setUri },
    });
    cleanup.set(view, release);
  }
  return { bind, isLibraryName: name => name.includes(':') || names.has(name) };
}
