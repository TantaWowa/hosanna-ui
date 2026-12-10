// hs:exclude-from-platform roku
import { EmulatedKeyboardStyle } from '../emulated-keyboard-style';
import { EmulatedKeyboardLayout } from '../keyboard-layout-types';
import { ROKU_LAYOUT } from './roku';

export function getTvKeyboardLayout(style: EmulatedKeyboardStyle): EmulatedKeyboardLayout | undefined {
  return style === 'roku' ? ROKU_LAYOUT : undefined;
}
