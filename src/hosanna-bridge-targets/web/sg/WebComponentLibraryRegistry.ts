// hs:exclude-from-platform roku

import type { WebSgNodeConstructor } from './WebFactoryFunctions';

/** Browser implementation of the public nodes exported by one Roku SDK package. */
export interface WebComponentLibraryMock {
  nodes: Record<string, WebSgNodeConstructor>;
  /** Optional asynchronous setup. Reject to emulate a library load failure. */
  load?: () => void | Promise<void>;
}

interface LibraryDefinition {
  nodes: Map<string, WebSgNodeConstructor>;
  load?: () => void | Promise<void>;
}

interface LibraryNamespace {
  owner: object;
  nodes?: Map<string, WebSgNodeConstructor>;
}

const definitions = new Map<string, LibraryDefinition>();
const namespaces = new WeakMap<object, Map<string, LibraryNamespace>>();

/** Register a mock for an exact ComponentLibrary.uri. No package is downloaded. */
export function registerWebComponentLibrary(uri: string, mock: WebComponentLibraryMock): () => void {
  if (!uri || definitions.has(uri)) {
    throw new Error(`ComponentLibrary mock URI must be nonempty and unique: ${uri}`);
  }
  const nodes = new Map<string, WebSgNodeConstructor>();
  for (const [name, constructor] of Object.entries(mock.nodes)) {
    const key = name.toLowerCase();
    if (!name || name.includes(':') || nodes.has(key) || typeof constructor !== 'function') {
      throw new Error(`Invalid or duplicate ComponentLibrary export: ${name}`);
    }
    nodes.set(key, constructor);
  }
  const definition = { nodes, load: mock.load };
  definitions.set(uri, definition);
  return () => {
    if (definitions.get(uri) === definition) definitions.delete(uri);
  };
}

export function getWebComponentLibraryDefinition(uri: string): LibraryDefinition | undefined {
  return definitions.get(uri);
}

export function getWebComponentLibraryScope(): object {
  const globalAA = GetGlobalAA();
  return globalAA.scene ?? globalAA;
}

export function claimWebComponentLibrary(scope: object, id: string, owner: object): boolean {
  if (!id || id.includes(':')) return false;
  let libraries = namespaces.get(scope);
  if (!libraries) {
    libraries = new Map();
    namespaces.set(scope, libraries);
  }
  const key = id.toLowerCase();
  if (libraries.has(key)) return false;
  libraries.set(key, { owner });
  return true;
}

export function publishWebComponentLibrary(scope: object, id: string, owner: object, nodes: Map<string, WebSgNodeConstructor>): void {
  const library = namespaces.get(scope)?.get(id.toLowerCase());
  if (library?.owner === owner) library.nodes = nodes;
}

export function releaseWebComponentLibrary(scope: object, id: string, owner: object): void {
  const libraries = namespaces.get(scope);
  const key = id.toLowerCase();
  if (libraries?.get(key)?.owner === owner) libraries.delete(key);
}

export function getWebComponentLibraryNodeFactory(subtype: string): WebSgNodeConstructor | undefined {
  const parts = subtype.toLowerCase().split(':');
  if (parts.length !== 2) return undefined;
  return namespaces.get(getWebComponentLibraryScope())?.get(parts[0])?.nodes?.get(parts[1]);
}
