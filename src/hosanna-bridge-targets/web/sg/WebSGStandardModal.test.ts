import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({ PlatformTaskAppInitializer: {}, default: {} }));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import type { ISGNStandardMessageDialog } from '../../common/sg-api';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGScene } from './WebSGScene';
import type { WebSGStandardKeyboardDialog } from './WebSGStandardKeyboardDialog';
import { WebSGStandardModal } from './WebSGStandardModal';

function key(name: string) {
  return window.dispatchEvent(new KeyboardEvent('keydown', { key: name, cancelable: true }));
}

describe('Standard dialogs in the JS Scene', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    addWebGlobals();
    SetGlobalAA({ __hs_design_width: 1280, __hs_design_height: 720 });
  });

  it('keeps generated actions live through changes and forgets removed children', () => {
    const scene = new WebSGScene();
    const d = CreateObject<ISGNStandardMessageDialog>('roSGNode', 'StandardMessageDialog');
    d.buttons = ['Save', 'Leave'];
    const onSelect = vi.fn();
    d.observeField('buttonSelected', onSelect);
    try {
      expect(key('ArrowDown')).toBe(true);
      scene.dialog = d;
      const area = d.focusedChild;
      expect(area?.subtype()).toBe('StdDlgButtonArea');
      const first = area!.getChild(0);
      const second = area!.getChild(1);
      expect(area!.focusedChild === first).toBe(true);
      expect(area!.isInFocusChain()).toBe(true);
      key('ArrowDown');
      expect(area!.focusedChild === second).toBe(true);
      d.buttons = ['Save changes'];
      expect(area!.getChild(0) === first).toBe(true);
      expect(second.getParent()).toBeUndefined();
      expect(area!.focusedChild === first).toBe(true);
      key('Enter');
      expect(onSelect).toHaveBeenCalledOnce();
      expect(d.buttonSelected).toBe(0);
    } finally {
      scene.unmount();
    }
    expect(key('ArrowDown')).toBe(true);
  });

  it('uses the existing desktop editor when the Hosanna helper supplies button roles', () => {
    const scene = new WebSGScene();
    const keyboard = CreateObject('roSGNode', 'StandardKeyboardDialog') as WebSGStandardKeyboardDialog;
    keyboard.buttons = ['Continue', 'Back'];
    keyboard.addFields({ buttonRoles: { Continue: 1, Back: 2 }, isSecure: false });
    keyboard.title = 'Find an episode';
    keyboard.message = ['Enter a title'];
    keyboard.text = 'Sample';
    try {
      scene.dialog = keyboard;
      expect(keyboard._inputElement?.type).toBe('text');
      expect(keyboard._inputElement?.value).toBe('Sample');
      expect(keyboard.div?.querySelector('.hs-dynamic-grid')).toBeNull();
    } finally {
      keyboard.close = true;
      keyboard.unmount();
      scene.unmount();
    }
  });

  it('preserves detached focus without capturing input after a synchronous replacement', () => {
    const scene = new WebSGScene();
    const d = CreateObject('roSGNode', 'StandardMessageDialog') as WebSGStandardModal;
    d.buttons = ['OK'];
    const next = CreateObject('roSGNode', 'StandardKeyboardDialog') as WebSGStandardModal;
    const closed = vi.fn(() => {
      scene.dialog = next;
    });
    d.observeField('wasClosed', closed);
    try {
      expect(key('Escape')).toBe(true);
      scene.dialog = d;
      expect(key('Escape')).toBe(false);
      expect(closed).toHaveBeenCalledOnce();
      expect(scene.dialog).toBeUndefined();
      expect(d.isInFocusChain()).toBe(true);
      expect(next.isInFocusChain()).toBe(true);
      expect(key('Escape')).toBe(true);
      scene.dialog = next;
      expect(key('ArrowRight')).toBe(false);
      expect(key('Escape')).toBe(false);
      expect(scene.dialog).toBeUndefined();
    } finally {
      scene.unmount();
    }
  });
});
