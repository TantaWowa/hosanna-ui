import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ISGNStandardKeyboardDialog } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { KeyboardDialogResult, KeyboardDialogUtil } from './keyboard-utils';

describe('KeyboardDialogUtil lifecycle', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('replaces the previous dialog, toggles secure entry and returns the text once before closing', () => {
    const previous = { close: false, wasClosed: undefined };
    const scene: { dialog: object | null } = { dialog: previous };
    const observers = new Map<string, (event: unknown) => void>();
    const dialog = {
      id: 'keyboard',
      close: false,
      textEditBox: { secureMode: false, cursorPosition: 0 },
      addFields(fields: object) { Object.assign(this, fields); },
      observeFieldScoped(field: string, observer: (event: unknown) => void) { observers.set(field, observer); },
      unobserveFieldScoped(field: string) { observers.delete(field); },
    };
    vi.stubGlobal('GetGlobalAA', () => ({ scene }));
    vi.stubGlobal('CreateObject', () => dialog);
    const util = new KeyboardDialogUtil();
    const callback = vi.fn(() => {
      expect(observers.size).toBe(0);
      expect(scene.dialog).toBe(dialog);
      expect(dialog.close).toBe(false);
    });

    expect(util.showKeyboardDialog('Enter', [], 'hello', callback, true)).toBe(dialog);
    expect(previous).toEqual({ close: true, wasClosed: {} });
    expect(dialog.textEditBox).toEqual({ secureMode: true, cursorPosition: 5 });
    const select = observers.get('buttonSelected')!;
    select({ getData: () => 3, getRoSGNode: () => dialog });
    expect(dialog.textEditBox.secureMode).toBe(false);
    expect(callback).not.toHaveBeenCalled();
    select({ getData: () => 0, getRoSGNode: () => dialog });
    expect(callback).toHaveBeenCalledExactlyOnceWith({ dialog, text: 'hello', result: KeyboardDialogResult.Continue });
    expect(dialog.close).toBe(true);
    expect(scene.dialog).toBeNull();
  });

  it('dismisses an owned dialog without notifying a retired input', () => {
    const scene: { dialog: ISGNStandardKeyboardDialog | null } = { dialog: null };
    vi.stubGlobal('GetGlobalAA', () => ({ scene }));
    const util = new KeyboardDialogUtil();
    const dialog = {
      close: false,
      text: 'typed@example.com',
      unobserveFieldScoped: vi.fn(),
      wasClosed: undefined,
    } as unknown as ISGNStandardKeyboardDialog;
    const callback = vi.fn();
    util.dialog = dialog;
    scene.dialog = dialog;
    (util as unknown as { callback?: typeof callback }).callback = callback;

    util.dismissKeyboardDialog();

    expect(callback).not.toHaveBeenCalled();
    expect(dialog.unobserveFieldScoped).toHaveBeenCalledWith('wasClosed');
    expect(dialog.unobserveFieldScoped).toHaveBeenCalledWith('buttonSelected');
    expect(dialog.close).toBe(true);
    expect(scene.dialog).toBeNull();
    expect(util.dialog).toBeNull();
  });
});
