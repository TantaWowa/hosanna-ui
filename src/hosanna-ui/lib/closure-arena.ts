export {
  drainClosurePool,
  markClosurePoolOwned,
  recycleOwnedClosure,
  recycleOwnedClosureIfOwned,
  setClosurePoolDrainHandlerForTests,
} from '@hs-src/hosanna-bridge-core/closure-pool';

export interface ClosureScopeLike {
  vars?: Record<string, unknown>;
  parent?: unknown;
}

export interface ClosureHandleLike {
  func?: unknown;
  context?: unknown;
  scope?: ClosureScopeLike;
  _hsArenaScope?: ClosureScopeLike;
  _hsArenaManaged?: boolean;
}

export interface ViewRenderArenaLike {
  buffers: ClosureHandleLike[][];
  activeIdx: number;
  stagingIdx: number;
  stagingCursor: number;
  usedCounts: number[];
}

export interface ClosureArenaOwner {
  __hsClosureSlots?: Record<string, ClosureHandleLike>;
  __hsRenderArena?: ViewRenderArenaLike;
  __hsRenderArenaDepth?: number;
}

export function isArenaManagedClosure(value: unknown): boolean {
  if (value === undefined) {
    return false;
  }
  if (__ROKU__) {
    hs_native_roku('if type(value) = "roAssociativeArray" then return value._hsArenaManaged = true');
    hs_native_roku('return false');
  }
  if (!__ROKU__) {
    return typeof value === 'function' && (value as { _hsArenaManaged?: boolean })._hsArenaManaged === true;
  }
  return false;
}

function wipeScopeVars(scope: ClosureScopeLike | undefined): void {
  if (!scope) {
    return;
  }
  if (scope.vars) {
    for (const key in scope.vars) {
      delete scope.vars[key];
    }
  }
  scope.parent = undefined;
}

function wipeArenaBuffer(buf: ClosureHandleLike[] | undefined, count: number, clearShellScope: boolean): void {
  if (!buf) {
    return;
  }
  const limit = count >= 0 && count < buf.length ? count : buf.length;
  for (let i = 0; i < limit; i++) {
    const entry = buf[i];
    if (!entry) {
      continue;
    }
    entry.context = undefined;
    entry.func = undefined;
    if (entry.scope) {
      wipeScopeVars(entry.scope);
      entry.scope = undefined;
    }
    if (entry._hsArenaScope) {
      wipeScopeVars(entry._hsArenaScope);
      if (clearShellScope) {
        entry._hsArenaScope = undefined;
      }
    }
  }
}

export function beginViewRenderArena(owner: unknown): void {
  if (!owner || typeof owner !== 'object') {
    return;
  }
  const target = owner as ClosureArenaOwner;
  const depth = target.__hsRenderArenaDepth ?? 0;
  target.__hsRenderArenaDepth = depth + 1;
  if (depth === 0 && target.__hsRenderArena) {
    target.__hsRenderArena.stagingCursor = 0;
  }
}

export function commitViewRenderArena(owner: unknown): void {
  if (!owner || typeof owner !== 'object') {
    return;
  }
  const target = owner as ClosureArenaOwner;
  const currentDepth = target.__hsRenderArenaDepth ?? 0;
  if (currentDepth <= 0) {
    return;
  }
  const nextDepth = currentDepth - 1;
  target.__hsRenderArenaDepth = nextDepth;
  if (nextDepth > 0) {
    return;
  }
  const arena = target.__hsRenderArena;
  if (!arena) {
    return;
  }
  const stagingIdx = arena.stagingIdx;
  const prevActive = arena.activeIdx;
  arena.usedCounts[stagingIdx] = arena.stagingCursor;
  arena.activeIdx = stagingIdx;
  arena.stagingIdx = prevActive;
  wipeArenaBuffer(arena.buffers[prevActive], arena.usedCounts[prevActive] ?? 0, false);
  arena.usedCounts[prevActive] = 0;
  arena.stagingCursor = 0;
}

export function abortViewRenderArena(owner: unknown): void {
  if (!owner || typeof owner !== 'object') {
    return;
  }
  const target = owner as ClosureArenaOwner;
  const currentDepth = target.__hsRenderArenaDepth ?? 0;
  if (currentDepth <= 0) {
    return;
  }
  const nextDepth = currentDepth - 1;
  target.__hsRenderArenaDepth = nextDepth;
  if (nextDepth > 0) {
    return;
  }
  const arena = target.__hsRenderArena;
  if (!arena) {
    return;
  }
  const stagingIdx = arena.stagingIdx;
  wipeArenaBuffer(arena.buffers[stagingIdx], arena.stagingCursor, false);
  arena.usedCounts[stagingIdx] = 0;
  arena.stagingCursor = 0;
}

export function releaseViewClosures(owner: unknown): void {
  if (!owner || typeof owner !== 'object') {
    return;
  }
  const target = owner as ClosureArenaOwner;
  const slots = target.__hsClosureSlots;
  if (slots) {
    for (const key in slots) {
      const entry = slots[key];
      if (!entry) {
        continue;
      }
      entry.context = undefined;
      entry.func = undefined;
      if (entry.scope) {
        wipeScopeVars(entry.scope);
        entry.scope = undefined;
      }
      delete slots[key];
    }
    delete target.__hsClosureSlots;
  }
  const arena = target.__hsRenderArena;
  if (arena) {
    if (arena.buffers) {
      for (let i = 0; i < arena.buffers.length; i++) {
        const buf = arena.buffers[i];
        wipeArenaBuffer(buf, -1, true);
        if (buf) {
          buf.length = 0;
        }
      }
      arena.buffers.length = 0;
    }
    delete target.__hsRenderArena;
  }
  if (target.__hsRenderArenaDepth !== undefined) {
    delete target.__hsRenderArenaDepth;
  }
}
