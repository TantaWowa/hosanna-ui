import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ISGNStandardKeyboardDialog } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { KeyboardDialogUtil } from './keyboard-utils';

describe('KeyboardDialogUtil lifecycle', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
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
