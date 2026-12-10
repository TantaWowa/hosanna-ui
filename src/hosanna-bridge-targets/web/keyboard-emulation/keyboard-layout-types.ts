// hs:exclude-from-platform roku
import { EmulatedKeyboardStyle } from './emulated-keyboard-style';

export type EmulatedKeyAction =
  | 'char'
  | 'backspace'
  | 'shift'
  | 'page'
  | 'space'
  | 'done'
  | 'dismiss';

export interface EmulatedKeyDef {
  action: EmulatedKeyAction;
  /** Character to insert for action 'char'. */
  char?: string;
  /** Shifted variant; defaults to char.toUpperCase(). */
  shiftChar?: string;
  /** Visual label for non-char keys (e.g. 'ABC', '?123', 'return') or label overrides. */
  label?: string;
  /** Page id to switch to for action 'page'. */
  targetPageId?: string;
  /** Relative width; default 1. */
  widthUnits?: number;
  /** Extra CSS class hook for per-key styling (e.g. 'hsk-key-dark'). */
  styleClass?: string;
}

export interface EmulatedKeyboardPage {
  id: string;
  rows: EmulatedKeyDef[][];
}

export interface EmulatedKeyboardLayout {
  style: EmulatedKeyboardStyle;
  /** Roku dialog presentation. */
  presentation: 'dialog';
  pages: EmulatedKeyboardPage[];
  /** Keyboard height in design px for the current design surface (orientation-aware). */
  heightForSurface(designWidth: number, designHeight: number): number;
}

export function key(char: string, shiftChar?: string): EmulatedKeyDef {
  if (shiftChar === undefined) {
    return { action: 'char', char };
  }
  return { action: 'char', char, shiftChar };
}

/** Splits a space-separated spec into char keys: keys('q w e r t y'). */
export function keys(spec: string): EmulatedKeyDef[] {
  const defs: EmulatedKeyDef[] = [];
  for (const ch of spec.split(' ')) {
    if (ch.length > 0) {
      defs.push({ action: 'char', char: ch });
    }
  }
  return defs;
}
