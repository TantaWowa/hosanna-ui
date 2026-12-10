# SG Node Duck-Typing / Existence Checks – Roku Transpilation Risk Report

**Status: FIXED (2025-02)** – All high-risk patterns have been replaced with Roku-safe helpers.

Places in hosanna-ui that check for SG node methods (getFields, getField, subtype, getChildCount, getChildren, getParent, etc.) using duck-typing or existence checks. These patterns can break or behave differently when transpiled to BrightScript on Roku.

## Centralized helpers (Roku-safe)

- **`isSGNode(node)`** – Detects SG nodes without typeof; uses try/catch on `subtype()`
- **`getSGSubType(node)`** – Returns subtype string; uses isSGNode
- **`sgSafeGetField(node, field)`** – Gets field via try/catch; no typeof
- **`sgSafeGetFields(node)`** – Gets fields list via try/catch; no typeof

All in `remote-debug-utils.ts`; re-exported from `remote-debug-sg.ts` and `remote-debug-api.ts`.

---

## High risk – SG node method checks

### 1. `remote-debug-utils.ts`
| Line | Pattern | Risk |
|------|---------|------|
| 172–174 | `typeof valueObj.subtype === 'function'`, `typeof valueObj.getFields === 'function'`, `typeof valueObj.getField === 'function'` | `typeof` may not map cleanly to BrightScript |
| 180 | `valueObj.subtype!()` – call after existence check | OK if check above works |
| 182 | `valueObj.getFields!()` | Same |
| 269 | `typeof fn === 'function' ? fn.call(node) : undefined` | `typeof` check |
| 290 | `!ch.subtype` – treat as falsy to skip | On Roku, `subtype` is a function; check may be wrong |
| 296 | `first?.subtype ? first : null` – optional chaining + truthiness | `?.` can have transpilation quirks |
| 334 | `typeof n.localBoundingRect === 'function'` | `typeof` |
| 466–469, 476, 483 | `typeof obj.method === 'function'` (invalidateViewState, layoutAt, render, etc.) | Repeated `typeof` checks |
| 517 | `(c.getChildCount?.() ?? 0) > 0` | Optional chaining `?.` + nullish coalescing |

### 2. `remote-debug-sg.ts`
| Line | Pattern | Risk |
|------|---------|------|
| 53 | `typeof node.getField === 'function' ? node.getField('boundView') : undefined` | `typeof` for getField |
| 108 | `node.subtype()` – direct call, no check | Assumes node is SG node |
| 174, 193 | `node.subtype ? String(node.subtype()) : ''` | Conditional call |
| 201 | `(node.getFields() as string[]) ?? []` | Direct call |
| 316 | `!ch.subtype` | Same as remote-debug-utils; subtype is a function on Roku |
| 342 | `typeof f.getBoundsInApp === 'function'` | `typeof` |
| 349 | `typeof (node as {...}).getBoundsInApp === 'function'` | `typeof` |
| 352 | `typeof n.getParent === 'function' || typeof n.GetParent === 'function'` | Case variants getParent/GetParent |
| 393 | `node.subtype != null ? String(node.subtype()) : ''` | Null check then call |
| 420 | `node.getChildCount && node.getChildCount()` | Truthiness + call |
| 466 | `sceneAsNode.subtype?.() === 'Scene'` | Optional chaining method call |

### 3. `view-hierarchy-debug.ts`
| Line | Pattern | Risk |
|------|---------|------|
| 166 | `String(node.subtype())` | Direct call – assumes SG node |
| 167, 178, 181, etc. | `node.getField(...)` | Direct calls – assumes SG node |
| 178 | `(node.getFields() as string[]) ?? []` | Direct call |
| 221 | `(current.getFields() as string[]) ?? []` | Direct call |
| 256 | `node.getChildren(-1, 0)` | Direct call |

Comment at 157 states “Uses only ISGNNode API” – assumes node conforms; no guards.

### 4. `app-debug-utils.ts`
| Line | Pattern | Risk |
|------|---------|------|
| 83 | `typeof nodeAny.subtype === 'function' ? nodeAny.subtype() : 'unknown'` | `typeof` + conditional call |

### 5. `RemoteDebugClient.ts`
| Line | Pattern | Risk |
|------|---------|------|
| 703 | `typeof (view as any).getFields === 'function'` | `typeof` |
| 704 | `typeof (view as any).getField === 'function'` | `typeof` |
| 705 | `typeof (view as any).callFunc === 'function'` | `typeof` |
| 716 | `(view as any).callFunc('getFields', [])` | callFunc-based fallback |
| 721 | `(view as any).callFunc('getField', [field])` | Same |

Note: RemoteDebugClient runs on device (Roku); the `callFunc` path is for Roku-style method invocation.

---

## Medium risk – Optional chaining / nullish coalescing

### `remote-debug-utils.ts`
- 268: `n?.getParent ?? n?.GetParent`
- 284: `c?.getChildren ?? c?.GetChildren`
- 517: `(c.getChildCount?.() ?? 0) > 0`

### `remote-debug-sg.ts`
- 466: `sceneAsNode.subtype?.() === 'Scene'`

### `remote-debug-cv.ts`
- 307: `rn.getChildCount?.()`
- 309: `rn.getChildren?.(-1, 0)`
- 391: `row.getLayoutRenderedCells === 'function'` (with `typeof`)

### `remote-debug-fragment.ts`
- 183: `n.getChildCount?.()`
- 389, 392: `typeof row.getLayoutRenderedCells === 'function'`

---

## Subtype as property vs function

On Roku, `subtype` is a **function** (method). In several places the code checks:
- `!ch.subtype` – skip when falsy
- `first?.subtype ? first : null` – use first child if it has subtype

For Roku nodes, `subtype` is a function, so it is truthy. The risk is if the transpiler handles `ch.subtype` or `?.subtype` in an unexpected way.

---

## Recommended mitigations

1. **Centralize SG node checks**  
   Add helpers, e.g. `isSGNode(node)`, `hasSubtype(node)`, `hasGetField(node)`, and use those everywhere to keep logic consistent and easy to fix per platform.

2. **Use platform guards where possible**  
   Debug-only SG serialization could be gated with `if (__WEB__)` or `if (AppUtils.getPlatform() === PlatformType.Web)` so Roku builds avoid the riskiest paths.

3. **Replace `typeof x === 'function'`**  
   Prefer duck checks that transpile more predictably, e.g. `x != null && typeof x === 'function'`, or platform-specific branches.

4. **Review optional chaining**  
   Ensure `?.` and `??` are handled correctly by the Roku transpiler; add tests or manual inspection of generated BrightScript.

5. **Roku SG API**  
   On Roku, roSGNode uses `getFields()`, `getField()`, `subtype()`. Prefer direct calls where the node is known to be SG (e.g. after a platform or type guard), and keep fallbacks for non-SG objects.

---

## Summary by file

| File | Count | Notes |
|------|-------|-------|
| remote-debug-utils.ts | ~15 | deepCopySafe, getSGBounds, safe_get_path, triggerViewUpdates |
| remote-debug-sg.ts | ~12 | getNodeBoundView, getSGTreeData, isSGNodeForBounds, findSGNodeByHid |
| view-hierarchy-debug.ts | ~15 | Direct SG API usage; assumes ISGNNode |
| RemoteDebugClient.ts | ~5 | Fragment child inspection; runs on Roku |
| app-debug-utils.ts | 1 | focused node debug info |
| remote-debug-cv.ts | 3 | getCollectionViewData SG traversal |
| remote-debug-fragment.ts | 3 | serializeFragmentSGTree |
| remote-debug-api.ts | 2 | getBoundsInApp checks |
| remote-debug-hs.ts | 3 | getBoundsInApp checks |
