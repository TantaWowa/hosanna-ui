import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

let _debuggerHidCount = 0;

/**
 * Monotonic `dbg_N` ids shared with `getDebuggerHid` in `remote-debug-utils.ts` (views + SG).
 */
export function generateDebuggerHid(): string {
  _debuggerHidCount += 1;
  return `dbg_${_debuggerHidCount}`;
}

/**
 * Returns a stable `_hid` for an SG node; lazily assigns via `update(..., true)` when missing
 * (same rules as {@link getDebuggerHid} for SG nodes).
 */
export function ensureSGNodeHid(node: ISGNNode): string {
  const n = node as { _hid?: string };
  if (n._hid !== undefined && n._hid !== '') return n._hid;
  const hid = generateDebuggerHid();
  try {
    node.update?.({ _hid: hid }, true);
  } catch {
    n._hid = hid;
  }
  return hid;
}
