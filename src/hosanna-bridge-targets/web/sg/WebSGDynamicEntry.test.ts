import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({ PlatformTaskAppInitializer: {}, default: {} }));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { addWebGlobals } from './sg-global-functions-web';
import { WebSGDynamicEntry } from './WebSGDynamicEntry';
import { WebSGDynamicKeyGrid } from './WebSGDynamicKeyGrid';
import { WebSGDynamicKeyboard } from './WebSGDynamicKeyboard';
import { WebSGParentalControlPinPad } from './WebSGParentalControlPinPad';
import { WebSGVoiceEntry } from './WebSGVoiceEntry';
import { keyLayout, readKeyDefinition } from './dynamicKeyLayout';

const definition = JSON.stringify({
  keyboardWidthHD: 400,
  keyboardHeightHD: 180,
  keyboardWidthFHD: 600,
  keyboardHeightFHD: 260,
  sections: [
    {
      grids: [
        {
          rows: [
            {
              keys: [
                { label: 'cat', strOut: 't' },
                { label: 'dog', strOut: 'd' },
                { label: 'bird', strOut: 'b' },
              ],
            },
            { keys: [{ label: 'left' }, { label: 'space' }, { label: 'back', strOut: 'backspace' }] },
          ],
        },
      ],
    },
  ],
});

function press(input: WebSGDynamicEntry | WebSGDynamicKeyGrid, ...keys: string[]) {
  for (const key of keys) expect(input.handleKey(key), key).toBe(true);
}

describe('Ultra 4850X OS 16.0.4 dynamic input', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    addWebGlobals();
    SetGlobalAA({ __hs_design_width: 1280, __hs_design_height: 720 });
  });

  it.each([
    ['DynamicKeyboard', 912, 292, 'alphanumeric'],
    ['DynamicMiniKeyboard', 384, 488, 'generic'],
    ['DynamicPinPad', 324, 268, 'numeric'],
  ] as const)('constructs %s with independently focusable native children', (kind, width, height, domain) => {
    const entry = CreateObject('roSGNode', kind) as WebSGDynamicEntry;
    expect(entry.subtype()).toBe(kind);
    expect(entry.isSubtype('DynamicKeyboardBase')).toBe(true);
    expect(entry.isSubtype('RenderableNode')).toBe(false);
    expect(entry.localBoundingRect()).toEqual({ x: 0, y: 0, width, height });
    expect(entry.domain).toBe(domain);
    expect(entry.getChild(0)).toBe(entry.keyGrid);
    expect(entry.getChild(1)).toBe(entry.textEditBox);
    expect(entry.textEditBox.isSubtype('TextEditBox')).toBe(true);
    expect(entry.textEditBox.voiceEnabled).toBe(false);
    entry.setFocus(true);
    expect(entry.keyGrid.hasFocus()).toBe(true);
    expect(entry.isInFocusChain()).toBe(true);
    expect(entry.hasFocus()).toBe(false);
    entry.hideTextBox = true;
    expect(entry.height).toBe(height - 68);
    expect(entry.keyGrid.translation).toEqual([0, 0]);
    entry.setFocus(false);
    expect(entry.isInFocusChain()).toBe(false);
  });

  it('matches the full dialog consumer, selection order, limits, deletion and return to the same key', () => {
    const events: string[] = [];
    const entry = WebSGDynamicEntry.forDialog('keyboard', value => events.push('parent ' + value));
    const box = entry.textEditBox;
    const grid = entry.keyGrid;
    box.observeField('text', () => events.push('child ' + box.text));
    box.observeField('cursorPosition', () => events.push('cursor ' + box.cursorPosition));
    grid.observeField('keySelected', () => events.push('select ' + grid.keySelected));
    entry.hintText = 'Query';
    expect(box.hintText).toBe('Query');
    entry.maxTextLength = 2;
    entry.setFocus(true);
    expect(entry.handleKey('up')).toBe(false);
    press(entry, 'left', 'right', 'right', 'down', 'OK', 'OK', 'OK', 'left', 'down', 'OK');
    expect(events).toEqual([
      'parent h',
      'child h',
      'cursor 1',
      'select h',
      'parent hh',
      'child hh',
      'cursor 2',
      'select h',
      'select h',
      'cursor 1',
      'parent h',
      'child h',
      'select backspace',
    ]);
    entry.setFocus(false);
    entry.setFocus(true);
    expect(grid.keyFocused).toBe('backspace');
    entry.setDialogValue('go');
    expect([box.text, box.cursorPosition]).toEqual(['go', 2]);
    entry.setDialogValue('go');
    expect(events.filter(event => event === 'parent go')).toHaveLength(1);
  });

  it('restores a one-shot shift, rewrites uppercase under caps, and switches symbols and accents', () => {
    const entry = new WebSGDynamicKeyboard();
    entry.render();
    entry.setFocus(true);
    const grid = entry.keyGrid;
    const modes: string[] = [];
    grid.observeField('mode', () => modes.push(grid.mode));
    press(entry, 'OK', 'right', 'OK', 'left', 'left', 'OK', 'right', 'OK', 'right', 'OK');
    expect(entry.text).toBe('AA');
    grid.jumpToKey = [3, 2, 0];
    press(entry, 'OK', 'down', 'OK', 'up', 'up', 'OK');
    expect(modes).toEqual([
      'ABC123Shift',
      'ABC123Lower',
      'ABC123Upper',
      'ABC123Upper',
      'ABC123Upper',
      'SymbolsUpper',
      'AccentsUpper',
      'ABC123Upper',
    ]);
    entry.textEditBox.secureMode = true;
    expect(entry.div!.querySelector('input,datalist')).toBeNull();
    expect(entry.div!.querySelector('[role="textbox"]')!.textContent).toBe('••');
  });

  it('keeps masked dialog input out of browser fields and bubbles a bottom-edge request', () => {
    const lengths: number[] = [];
    const pin = WebSGDynamicEntry.forDialog('pinpad', value => lengths.push(value.length));
    pin.setFocus(true);
    press(pin, 'OK', 'OK', 'OK', 'OK', 'OK', 'right', 'right', 'down', 'down', 'down');
    expect(pin.div!.querySelector('[role="textbox"]')!.textContent).toBe('••••');
    expect(pin.handleKey('down')).toBe(false);
    press(pin, 'OK');
    expect(lengths).toEqual([1, 2, 3, 4, 3]);
    expect(pin.div!.querySelector('input')).toBeNull();
    pin.toggleHighlight();
    expect(pin.keyGrid.focusVisible).toBe(false);
  });

  it('uses the resolution-specific width, fixed sizes and automatic slots without stretching explicit keys', () => {
    const data = readKeyDefinition(
      JSON.stringify({
        keyboardWidthFHD: 600,
        keyboardHeightFHD: 120,
        sections: [
          { grids: [{ rows: [{ keys: [{ label: 'x', keyWidthFHD: 160 }, { label: 'y' }, { label: 'z' }] }] }] },
        ],
      })
    );
    expect(keyLayout('', '', true, data).cells.map(cell => [cell.x, cell.width])).toEqual([
      [0, 160],
      [160, 220],
      [380, 220],
    ]);
    expect(keyLayout('', '', false, data).cells).toEqual([]);
    expect(readKeyDefinition('{"sections":[{"grids":[{}]}]}')).toBeUndefined();
  });

  it('loads only the packaged key grid, skips disabled keys and lets the custom handler consume a selection', () => {
    const custom = CreateObject('roSGNode', 'DynamicCustomKeyboard') as WebSGDynamicEntry;
    const grid = custom.keyGrid;
    grid.readDefinition = vi.fn(() => definition);
    grid.keyDefinitionUri = 'https://example.invalid/keys.json';
    grid.keyDefinitionUri = 'pkg:/../keys.json';
    expect(grid.readDefinition).not.toHaveBeenCalled();
    grid.keyDefinitionUri = 'pkg:/keys.json';
    expect([custom.width, custom.height]).toEqual([400, 248]);
    grid.setFocus(true);
    const focused: string[] = [];
    grid.observeField('keyFocused', () => focused.push(grid.keyFocused));
    grid.disableKey = 'd';
    custom.onKeySelected = key => key === 'b';
    press(grid, 'OK', 'right', 'OK');
    expect(custom.text).toBe('t');
    expect(focused).toEqual(['t', 'b']);
    grid.enableKey = 'd';
    grid.jumpToKey = [0, 0, 1];
    press(grid, 'OK');
    expect(custom.text).toBe('td');
    grid.vertWrap = true;
    press(grid, 'up', 'right', 'OK');
    expect(custom.text).toBe('t');
  });

  it('keeps the parental pad local and voice editing passive', () => {
    const pad = CreateObject('roSGNode', 'ParentalControlPinPad') as WebSGParentalControlPinPad;
    pad.setFocus(true);
    expect(pad.isSubtype('SceneGraph::RenderableNode')).toBe(true);
    expect(pad.isSubtype('Group')).toBe(false);
    expect(pad.getChild(0).subtype()).toBe('LayoutGroup');
    expect(pad.handleKey('right')).toBe(true);
    expect(pad.handleKey('OK')).toBe(true);
    expect(pad.div!.querySelector('.hs-entry-pin')!.textContent).toBe('•');
    expect(pad.pinSuccess).toBe('');
    expect(pad.div!.querySelector('input')).toBeNull();
    pad.showPinDisplay = false;
    expect(pad.height).toBe(252);
    const box = new WebSGVoiceEntry();
    box.render();
    box.text = 'Note';
    box.cursorPosition = 2;
    box.active = true;
    expect(box.div!.querySelector('[data-caret]')!.textContent).toBe('No');
    box.clearOnDownKey = true;
    expect(box.handleKey('down')).toBe(true);
    expect(box.text).toBe('');
    expect(box.isDictating).toBe(false);
    expect(box.div!.querySelector('input')).toBeNull();
  });
});
