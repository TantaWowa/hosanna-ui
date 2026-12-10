export interface ReferenceCycle {
  /** Full path from the root to the repeated edge (e.g. `root.subViews[0].parent -> root`). */
  description: string;
  /** Path where the cycle closed. */
  path: string;
  /** Ancestor path that was re-entered. */
  targetPath: string;
}

export interface FindReferenceCyclesOptions {
  /** Shared singleton objects (such as IoC services) that should not be traversed. */
  ignoreObjects?: Iterable<object>;
  /** Own property names to skip during traversal. */
  ignoreKeys?: ReadonlySet<string>;
  /** Label used for the starting object in formatted paths. Defaults to `'root'`. */
  rootLabel?: string;
  /** Maximum traversal depth. Defaults to `32`. */
  maxDepth?: number;
  /** Stop collecting after this many cycles. Defaults to `20`. */
  maxCycles?: number;
}

export interface RetainedReference {
  /** Named global root where traversal started. */
  rootName: string;
  /** Shortest property path from the global root to the retained target. */
  path: string;
  /** Human-readable label for the retained target. */
  targetLabel: string;
  /** The retained object instance. */
  target: object;
}

export interface FindRetainedGlobalReferencesOptions {
  /** Optional labels keyed by target object for clearer failure messages. */
  targetLabels?: Map<object, string>;
  /** Objects to skip while scanning global roots (never skips a target itself). */
  ignoreObjects?: Iterable<object>;
  /** Exact paths or regexes to skip (e.g. `/^instancePool\.pool(\.|$)/`). */
  ignorePaths?: ReadonlyArray<string | RegExp>;
  /** Own property names to skip during traversal. */
  ignoreKeys?: ReadonlySet<string>;
  /** Maximum BFS depth. Defaults to `24`. */
  maxDepth?: number;
}

const FUNCTION_META_KEYS = new Set(['length', 'name', 'prototype', 'arguments', 'caller']);

function isNativeSceneGraphHandle(value: object): boolean {
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.getParent === 'function' &&
    typeof candidate.appendChild === 'function' &&
    'nodeFieldObserverManager' in candidate
  );
}

function isTraversableObject(value: unknown): value is object {
  if (value === null || value === undefined) return false;
  const kind = typeof value;
  if (kind !== 'object' && kind !== 'function') return false;
  if (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value)
  ) {
    return false;
  }
  return true;
}

function formatKey(basePath: string, key: string | symbol): string {
  if (typeof key === 'symbol') {
    return `${basePath}[${String(key)}]`;
  }
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) {
    return `${basePath}.${key}`;
  }
  return `${basePath}[${JSON.stringify(key)}]`;
}

function getChildEntries(
  value: object,
  basePath: string,
  ignoreKeys?: ReadonlySet<string>
): Array<{ path: string; child: object }> {
  const entries: Array<{ path: string; child: object }> = [];

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (isTraversableObject(item)) {
        entries.push({ path: `${basePath}[${i}]`, child: item });
      }
    }
  } else if (value instanceof Map) {
    let idx = 0;
    for (const [k, v] of value.entries()) {
      if (isTraversableObject(k)) {
        entries.push({ path: `${basePath}.<mapKey:${idx}>`, child: k });
      }
      if (isTraversableObject(v)) {
        const keyDesc = typeof k === 'string' || typeof k === 'number' ? JSON.stringify(k) : `entry:${idx}`;
        entries.push({ path: `${basePath}.get(${keyDesc})`, child: v });
      }
      idx++;
    }
  } else if (value instanceof Set) {
    let idx = 0;
    for (const item of value.values()) {
      if (isTraversableObject(item)) {
        entries.push({ path: `${basePath}.<set:${idx}>`, child: item });
      }
      idx++;
    }
  }

  const isFunc = typeof value === 'function';
  const keys: Array<string | symbol> = [
    ...Object.getOwnPropertyNames(value),
    ...Object.getOwnPropertySymbols(value),
  ];

  for (const key of keys) {
    if (Array.isArray(value) && typeof key === 'string' && /^(0|[1-9]\d*|length)$/.test(key)) {
      continue;
    }
    if (isFunc && typeof key === 'string' && FUNCTION_META_KEYS.has(key)) {
      continue;
    }
    if (typeof key === 'string' && ignoreKeys?.has(key)) {
      continue;
    }
    let desc: PropertyDescriptor | undefined;
    try {
      desc = Object.getOwnPropertyDescriptor(value, key);
    } catch {
      continue;
    }
    // Only inspect own data properties so lazy getters are never invoked.
    if (!desc || !('value' in desc)) {
      continue;
    }
    if (isTraversableObject(desc.value)) {
      entries.push({ path: formatKey(basePath, key), child: desc.value });
    }
  }

  return entries;
}

/**
 * Walks an object graph via DFS and returns any reference cycles reachable from `root`.
 * Designed to catch Roku reference-counting leaks in Vitest before code runs on device.
 */
export function findReferenceCycles(
  root: object,
  options: FindReferenceCyclesOptions = {}
): ReferenceCycle[] {
  if (!isTraversableObject(root)) {
    return [];
  }

  const ignored = new Set<object>(options.ignoreObjects ?? []);
  const ignoreKeys = options.ignoreKeys;
  const rootLabel = options.rootLabel ?? 'root';
  const maxDepth = options.maxDepth ?? 32;
  const maxCycles = options.maxCycles ?? 20;

  const cycles: ReferenceCycle[] = [];
  const activePath = new Map<object, string>();
  const fullyExplored = new Set<object>();

  function dfs(current: object, currentPath: string, depth: number): void {
    if (cycles.length >= maxCycles || depth > maxDepth) {
      return;
    }

    activePath.set(current, currentPath);

    for (const { path, child } of getChildEntries(current, currentPath, ignoreKeys)) {
      if (cycles.length >= maxCycles) {
        break;
      }
      if (ignored.has(child) || isNativeSceneGraphHandle(child)) {
        continue;
      }
      const ancestorPath = activePath.get(child);
      if (ancestorPath !== undefined) {
        cycles.push({
          path,
          targetPath: ancestorPath,
          description: `${path} -> ${ancestorPath}`,
        });
        continue;
      }
      if (fullyExplored.has(child)) {
        continue;
      }
      dfs(child, path, depth + 1);
    }

    activePath.delete(current);
    fullyExplored.add(current);
  }

  dfs(root, rootLabel, 0);
  return cycles;
}

/**
 * Asserts that `root` has zero reachable reference cycles.
 */
export function assertNoReferenceCycles(
  root: object,
  options: FindReferenceCyclesOptions = {}
): void {
  const cycles = findReferenceCycles(root, options);
  if (cycles.length > 0) {
    const details = cycles.map((c) => `  - ${c.description}`).join('\n');
    throw new Error(`Found ${cycles.length} reference cycle(s):\n${details}`);
  }
}

function isIgnoredPath(path: string, ignorePaths?: ReadonlyArray<string | RegExp>): boolean {
  if (!ignorePaths || ignorePaths.length === 0) return false;
  for (const matcher of ignorePaths) {
    if (typeof matcher === 'string') {
      if (path === matcher || path.startsWith(`${matcher}.`) || path.startsWith(`${matcher}[`)) {
        return true;
      }
    } else if (matcher.test(path)) {
      return true;
    }
  }
  return false;
}

function defaultTargetLabel(target: object, index: number): string {
  const ctorName = (target as { constructor?: { name?: string } }).constructor?.name;
  const id = (target as { id?: unknown }).id;
  if (typeof id === 'string' && id.length > 0) {
    return `${ctorName ?? 'Object'}(id=${id})`;
  }
  return `${ctorName ?? 'Object'}#${index}`;
}

/**
 * Performs a BFS from each named global root (pools, registries, caches, notification/observable
 * maps) to find whether any released target object is still strongly reachable.
 */
export function findRetainedGlobalReferences(
  targets: object | Iterable<object>,
  globals: Record<string, unknown>,
  options: FindRetainedGlobalReferencesOptions = {}
): RetainedReference[] {
  const targetList =
    Symbol.iterator in Object(targets) && typeof targets === 'object' && !('id' in targets && !(Symbol.iterator in targets))
      ? Array.from(targets as Iterable<object>)
      : [targets as object];

  const targetSet = new Set<object>();
  const labels = new Map<object, string>();
  targetList.forEach((target, index) => {
    if (isTraversableObject(target)) {
      targetSet.add(target);
      labels.set(target, options.targetLabels?.get(target) ?? defaultTargetLabel(target, index));
    }
  });

  if (targetSet.size === 0) {
    return [];
  }

  const ignored = new Set<object>(options.ignoreObjects ?? []);
  const maxDepth = options.maxDepth ?? 24;
  const findings: RetainedReference[] = [];

  for (const [rootName, rootValue] of Object.entries(globals)) {
    if (!isTraversableObject(rootValue)) {
      continue;
    }
    if (isIgnoredPath(rootName, options.ignorePaths)) {
      continue;
    }
    if (targetSet.has(rootValue)) {
      findings.push({
        rootName,
        path: rootName,
        targetLabel: labels.get(rootValue)!,
        target: rootValue,
      });
      continue;
    }
    if (ignored.has(rootValue)) {
      continue;
    }

    const visited = new Set<object>([rootValue]);
    const queue: Array<{ node: object; path: string; depth: number }> = [
      { node: rootValue, path: rootName, depth: 0 },
    ];

    for (let cursor = 0; cursor < queue.length; cursor++) {
      const { node, path, depth } = queue[cursor];
      if (depth >= maxDepth) {
        continue;
      }

      for (const { path: childPath, child } of getChildEntries(node, path, options.ignoreKeys)) {
        if (isIgnoredPath(childPath, options.ignorePaths)) {
          continue;
        }
        if (targetSet.has(child)) {
          findings.push({
            rootName,
            path: childPath,
            targetLabel: labels.get(child)!,
            target: child,
          });
          continue;
        }
        if (ignored.has(child) || visited.has(child)) {
          continue;
        }
        visited.add(child);
        queue.push({ node: child, path: childPath, depth: depth + 1 });
      }
    }
  }

  return findings;
}

/**
 * Asserts that none of `targets` are strongly retained by any named root in `globals`.
 */
export function assertNoRetainedGlobalReferences(
  targets: object | Iterable<object>,
  globals: Record<string, unknown>,
  options: FindRetainedGlobalReferencesOptions = {}
): void {
  const retained = findRetainedGlobalReferences(targets, globals, options);
  if (retained.length > 0) {
    const details = retained.map((r) => `  - ${r.path} retains ${r.targetLabel}`).join('\n');
    throw new Error(`Found ${retained.length} retained global reference(s):\n${details}`);
  }
}

/**
 * Collects all singleton objects registered in `GetGlobalAA().__hs_container` so cycle checks
 * on released views/controllers do not traverse into shared framework services.
 */
export function collectGlobalContainerSingletons(globalAA?: Record<string, unknown>): Set<object> {
  const singletons = new Set<object>();
  const aa =
    globalAA ??
    (typeof globalThis.GetGlobalAA === 'function'
      ? (globalThis.GetGlobalAA() as Record<string, unknown> | undefined)
      : undefined);
  if (!aa) {
    return singletons;
  }
  singletons.add(aa);

  const container = aa.__hs_container as Record<string, unknown> | undefined;
  if (isTraversableObject(container)) {
    singletons.add(container);
    for (const value of Object.values(container)) {
      if (isTraversableObject(value)) {
        singletons.add(value);
      }
    }
  }

  const ioc = aa.__hs_ioc as Record<string, unknown> | undefined;
  if (isTraversableObject(ioc)) {
    singletons.add(ioc);
  }

  return singletons;
}
