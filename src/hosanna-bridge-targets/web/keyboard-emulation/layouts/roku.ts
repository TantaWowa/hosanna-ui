// hs:exclude-from-platform roku
import { EmulatedKeyboardLayout, EmulatedKeyDef, keys } from '../keyboard-layout-types';

const SHIFT: EmulatedKeyDef = { action: 'shift', label: '⇧', styleClass: 'hsk-key-fn' };
const SPACE: EmulatedKeyDef = { action: 'space', label: 'space', widthUnits: 2, styleClass: 'hsk-key-fn' };
const BACKSPACE: EmulatedKeyDef = { action: 'backspace', label: '⌫', styleClass: 'hsk-key-fn' };

/** Roku StandardKeyboardDialog look-alike: 6-column letter/number grid + function row. */
export const ROKU_LAYOUT: EmulatedKeyboardLayout = {
  style: 'roku',
  presentation: 'dialog',
  pages: [
    {
      id: 'letters',
      rows: [
        keys('a b c d e f'),
        keys('g h i j k l'),
        keys('m n o p q r'),
        keys('s t u v w x'),
        keys('y z 1 2 3 4'),
        keys('5 6 7 8 9 0'),
        [SHIFT, SPACE, BACKSPACE, { action: 'page', label: '@#*', targetPageId: 'symbols', styleClass: 'hsk-key-fn' }],
      ],
    },
    {
      id: 'symbols',
      rows: [
        keys('! @ # $ % ^'),
        keys('& * ( ) _ +'),
        keys('- = . , : ;'),
        keys(`' " ? / \\ |`),
        keys('< > [ ] { }'),
        keys('~ ` € £ ¥ •'),
        [SHIFT, SPACE, BACKSPACE, { action: 'page', label: 'abc', targetPageId: 'letters', styleClass: 'hsk-key-fn' }],
      ],
    },
  ],
  heightForSurface(): number {
    return 420;
  },
};
