// A package has original, case-sensitive names. Only a failed lookup uses
// the first ASCII spelling in byte order, independent of ZIP entry order.
const fold = name => name.replace(/[A-Z]/g, c => c.toLowerCase());
const unsafe = /[\\\0]|%(?:00|2f|5c)|(?:^|\/)(?:\.|%2e){2}(?:\/|$)/i;
const local = path => !path.startsWith('/') && !path.includes(':') && !unsafe.test(path);
const relative = uri => uri.replace(/^pkg:\/*/i, '').replace(/(^|\/)(?:\.\/)+/g, '$1');

export function packageAssets(zip) {
  const paths = Object.keys(zip)
    .filter(path => local(path) && !path.endsWith('/'))
    .sort();
  const fallback = new Map();
  const directories = new Map([['', new Set()]]);
  for (const path of paths) {
    let parent = '';
    const parts = path.split('/');
    for (const [index, name] of parts.entries()) {
      directories.get(parent).add(name);
      const key = parent + name + (index < parts.length - 1 ? '/' : '');
      const folded = fold(key);
      if (!fallback.has(folded)) fallback.set(folded, key);
      if (key.endsWith('/') && !directories.has(key)) directories.set(key, new Set());
      parent = key;
    }
  }

  function lookup(path) {
    if (!local(path)) return;
    if (Object.hasOwn(zip, path) || directories.has(path)) return path;
    return fallback.get(fold(path));
  }
  const resolve = uri => lookup(relative(uri));
  function bytes(uri) {
    // Resource mappings are opaque URL keys. Never fold or rewrite them.
    if (/^https?:\/\//i.test(uri)) {
      if (!unsafe.test(uri.split(/[?#]/, 1)[0]) && Object.hasOwn(zip, uri)) return zip[uri];
      return;
    }
    const path = resolve(uri);
    if (path !== undefined) return zip[path];
  }
  function directory(uri) {
    const path = relative(uri);
    return lookup(path && !path.endsWith('/') ? path + '/' : path);
  }
  function findRecurse(uri, pattern = '.*') {
    const prefix = directory(uri);
    if (prefix === undefined) return [];
    const match = new RegExp(pattern, 'i');
    return paths
      .filter(path => path.startsWith(prefix))
      .map(path => path.slice(prefix.length))
      .filter(path => match.test(path));
  }
  const filesystem = {
    exists: uri => !!bytes(uri) || directories.has(directory(uri)),
    findrecurse: findRecurse,
    getdirectorylisting: uri => Array.from(directories.get(directory(uri)) ?? []).sort(),
    stat(uri) {
      const data = bytes(uri);
      if (data) return { size: data.length, type: 'file' };
      if (directories.has(directory(uri))) return { size: 0, type: 'directory' };
    },
  };
  return { paths, resolve, bytes, filesystem };
}
