import { beforeAll, describe, expect, it, vi } from 'vitest';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGRSGPalette } from './WebSGRSGPalette';
import { WebSGStandardMessageDialog } from './WebSGStandardMessageDialog';
import { WebSGSceneSurface } from './WebSGSceneSurface';

describe('RSGPalette on an Ultra 4850X, OS 16.0.4', () => {
  beforeAll(() => addWebGlobals());

  it('is a contextual node with a replaceable, case-insensitive colors map', () => {
    const palette = CreateObject<WebSGRSGPalette>('roSGNode', 'RSGPalette');
    expect(palette.subtype()).toBe('RSGPalette');
    expect(palette.isSubtype('ContextualNode')).toBe(true);
    expect(palette.isSubtype('Node')).toBe(false);
    expect(palette.colors).toBeUndefined();
    const values = { DialogBackgroundColor: '0x400000FF', other: 12 };
    palette.colors = values;
    values.other = 18;
    const copy = palette.colors!;
    expect(copy).toEqual({ dialogbackgroundcolor: '0x400000FF', other: 12 });
    copy.other = 24;
    expect(palette.color('OTHER')).toBe(12);
    palette.setField('colors', { DialogTextColor: '0xEF0000FF' });
    expect(palette.colors).toEqual({ dialogtextcolor: '0xEF0000FF' });
    palette.colors = undefined;
    expect(palette.colors).toBeUndefined();
  });

  it('updates a standard dialog on local changes and restores the scene color on clear', () => {
    const scene = new WebSGSceneSurface();
    scene.palette = new WebSGRSGPalette();
    scene.palette.colors = { DialogBackgroundColor: '0x004040ff' };
    const dialog = CreateObject<WebSGStandardMessageDialog>('roSGNode', 'StandardMessageDialog');
    const local = new WebSGRSGPalette();
    local.colors = { DialogBackgroundColor: '0x400000FF', DialogTextColor: '0xEF0000FF' };
    vi.spyOn(dialog, 'getScene').mockReturnValue(scene);
    try {
      dialog.update({ buttons: ['Continue'], palette: local });
      dialog.render();
      const style = dialog._containerElement!.style;
      expect(style.backgroundColor).toBe('rgb(64, 0, 0)');
      expect(dialog._titleElement!.style.color).toBe('rgb(239, 0, 0)');
      dialog.palette = undefined;
      expect(style.backgroundColor).toBe('rgb(0, 64, 64)');
      scene.palette.colors = { DialogBackgroundColor: '0x004000ff' };
      expect(style.backgroundColor).toBe('rgb(0, 64, 64)');
      dialog.palette = local;
      local.colors = { dialogbackgroundcolor: '0x400040ff' };
      expect(style.backgroundColor).toBe('rgb(64, 0, 64)');
      dialog.palette = undefined;
      scene.palette = undefined;
      expect(style.backgroundColor).toBe('rgb(0, 64, 0)');
    } finally {
      dialog.unmount();
    }
  });

  it('notifies each attached owner, detaching only the replaced or closed owner', () => {
    const left = new WebSGSceneSurface();
    const right = new WebSGSceneSurface();
    const palette = new WebSGRSGPalette();
    const changed = vi.fn();
    const shared = vi.fn();
    left.observeField('palette', changed);
    right.observeField('palette', shared);
    left.palette = right.palette = palette;
    left.palette = palette;
    palette.colors = { DialogFocusColor: '0x00EFEFFF' };
    expect(changed).toHaveBeenCalledTimes(2);
    expect(changed.mock.calls[1][0].getData()).toBe(palette);
    left.palette = undefined;
    palette.colors = undefined;
    expect(changed).toHaveBeenCalledTimes(3);
    expect(shared).toHaveBeenCalledTimes(3);
    right.unmount();
    palette.colors = { DialogItemColor: 42 };
    expect(shared).toHaveBeenCalledTimes(3);
  });
});
