import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSGFont } from './WebSGFont';
import { WebSGGroup } from './WebSGGroup';
import { WebSGLabel } from './WebSGLabel';
import { WebSGMeasuredLabel } from './WebSGMeasuredLabel';
import { __test__, getFontStatus, registerFont } from '../lib/WebFontService';
import { FontLoadStatus } from '../../common/sg-api';

const regular = 'pkg:/fonts/regular.ttf';
const bold = 'pkg:/fonts/bold.ttf';
const text =
  'Follow the northern light across a quiet coastline. A collection of places that invite you to slow down and look a little closer.';

function face(uri: string) {
  const font = new WebSGFont();
  font.size = 27;
  font.uri = uri;
  return font;
}

describe('wrapped Label activation', () => {
  const add = vi.fn();
  beforeEach(() => {
    Object.defineProperty(document, 'fonts', { configurable: true, value: { add } });
    vi.stubGlobal(
      'FontFace',
      class {
        async load() {
          return this;
        }
      }
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    add.mockClear();
    __test__.registeredFonts.clear();
    __test__.failedFonts.clear();
    document.body.replaceChildren();
  });

  it('only remeasures live borrowers once, and defers work for a removed label until reattachment', async () => {
    const root = new WebSGGroup();
    root.mount();
    document.body.append(root.div!);
    const shared = face(regular);
    const [first, second, gone, removed, moved] = Array.from({ length: 5 }, () => {
      const label = new WebSGLabel();
      root.appendChild(label);
      label.update({ text, wrap: true, width: 620, height: 104, maxLines: 3, font: shared });
      return label;
    });
    moved.font = face(bold);
    gone.unmount();
    root.removeChild(removed);
    const renders = [first, second, gone, removed, moved].map(label => vi.spyOn(label, 'render'));
    const load = registerFont(regular, regular);
    expect(registerFont(regular, regular)).toBe(load);
    await Promise.all([load, registerFont(bold, bold)]);
    expect(add).toHaveBeenCalledTimes(2);
    expect(renders.map(spy => spy.mock.calls.length)).toEqual([1, 1, 0, 0, 1]);
    expect(gone.div).toBeUndefined();
    expect(removed.div!.textContent).toBe('');
    root.appendChild(removed);
    expect(renders[3]).toHaveBeenCalledTimes(1);
    expect(removed.div!.textContent).toBe(first.div!.textContent);
    expect(removed.div!.style.fontFamily).toContain('regular.ttf');
    expect(moved.div!.style.fontFamily).toContain('bold.ttf');
    expect(__test__.fontLoadCallbacks).toHaveLength(0);
    for (const label of [first, second, removed, moved]) label.unmount();
  });

  it('does not detach a child added while text is awaiting its face', async () => {
    const label = new WebSGLabel();
    label.mount();
    document.body.append(label.div!);
    label.update({ font: face(regular), text, wrap: true, width: 620, height: 104 });
    const child = new WebSGGroup();
    label.appendChild(child);
    await registerFont(regular, regular);
    expect(label.div!.textContent).toBeTruthy();
    expect(child.div!.parentElement === label.div).toBe(true);
    label.unmount();
  });

  it('ignores stale completions after changing a shared Font URI or disabling wrapping', async () => {
    const font = face(regular);
    const pair = [new WebSGLabel(), new WebSGLabel()];
    for (const label of pair) {
      label.mount();
      document.body.append(label.div!);
      label.update({ font, text, wrap: true, width: 620, height: 104 });
    }
    font.uri = bold;
    pair[1].wrap = false;
    const renders = pair.map(label => vi.spyOn(label, 'render'));
    await Promise.all([registerFont(regular, regular), registerFont(bold, bold)]);
    expect(renders.map(spy => spy.mock.calls.length)).toEqual([1, 0]);
    expect(pair[0].div!.style.fontFamily).toContain('bold.ttf');
    expect(pair[1].div!.querySelector('span')).toBeNull();
    for (const label of pair) label.unmount();
  });

  it('keeps failed faces blank without a load loop and retries when explicitly reassigned', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let failed = true;
    vi.stubGlobal(
      'FontFace',
      class {
        async load() {
          if (failed) throw Error('Missing face');
          return this;
        }
      }
    );
    const label = new WebSGLabel();
    label.mount();
    document.body.append(label.div!);
    label.update({ font: face(regular), text, wrap: true, width: 620, height: 104 });
    const render = vi.spyOn(label, 'render');
    await registerFont(regular, regular);
    expect(getFontStatus(regular)).toBe(FontLoadStatus.FailedToLoad);
    expect(error).toHaveBeenCalledTimes(1);
    expect(render).not.toHaveBeenCalled();
    expect(label.div!.textContent).toBe('');
    expect(label.numWrappedLines).toBe(1);
    expect(label.isTextEllipsized).toBe(false);
    failed = false;
    label.font = face(regular);
    await registerFont(regular, regular);
    expect(getFontStatus(regular)).toBe(FontLoadStatus.Ready);
    expect(label.div!.textContent).toBeTruthy();
    expect(render).toHaveBeenCalledTimes(2);
    label.unmount();
  });

  it.each([WebSGLabel, WebSGMeasuredLabel])('uses the fitted part of a word only at a soft break in case %#', Label => {
    const label = new Label();
    label.mount();
    label.font = 'font:MediumSystemFont';
    label.font.size = 27;
    label.update({ text, wrap: true, width: 620, height: 104, maxLines: 3, ellipsisText: '' });
    const rows = () => Array.from(label.div!.querySelectorAll('span'), span => span.textContent);
    expect(rows()).toEqual([
      'Follow the northern light across a quiet coastline. A',
      'collection of places that invite you to slow down a...',
    ]);
    expect(label.numWrappedLines).toBe(2);
    expect(label.isTextEllipsized).toBe(true);
    label.ellipsizeOnBoundary = true;
    expect(rows()[1]).toMatch(/slow down \.\.\.$/);
    label.ellipsizeOnBoundary = false;
    label.text = 'Half a trail\nShort stop\na longer trip.';
    expect(rows()).toEqual(['Half a trail', 'Short stop...']);
    label.text = text;
    label.lineSpacing = 8;
    expect(label.numWrappedLines).toBe(3);
    expect(label.isTextEllipsized).toBe(false);
    label.lineSpacing = 9;
    expect(label.numWrappedLines).toBe(2);
    label.maxLines = 1;
    expect(rows()).toHaveLength(1);
    label.unmount();
  });
});
