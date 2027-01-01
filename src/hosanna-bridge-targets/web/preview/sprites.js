import { aa } from './values.js';

// The BSL helpers expose ordinary associative arrays. Return fresh, mutable
// values for each call, just as a packaged library function would.
export function controlEventCodes() {
  const buttons = {
    back: 0,
    up: 2,
    down: 3,
    left: 4,
    right: 5,
    select: 6,
    instant_replay: 7,
    rewind: 8,
    fast_forward: 9,
    info: 10,
    play: 13,
    enter: 15,
    a: 17,
    b: 18,
    play_only: 22,
    stop: 23,
  };
  const codes = aa();
  for (const [name, code] of Object.entries(buttons)) {
    codes['button_' + name + '_pressed'] = code;
    codes['button_' + name + '_released'] = code + 100;
  }
  return codes;
}

// Decode file-backed bitmap sets once. Frames reference the same virtual
// roRegions that scripts can inspect or change through the regions table.
export function bitmapSet(xml, make) {
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  if (root.localName.toLowerCase() !== 'bitmapset') return;
  const regions = aa(),
    animations = aa(),
    backgrounds = aa(),
    extrainfo = aa();
  const children = (parent, tag) => Array.from(parent.children).filter(e => e.localName.toLowerCase() === tag);
  const name = (element, key = 'name') => element.getAttribute(key)?.toLowerCase();
  const number = (element, key) => parseInt(element.getAttribute(key), 10) || 0;
  const bitmaps = children(root, 'bitmap');
  if (!bitmaps.length) return;
  for (const element of bitmaps) {
    const id = name(element);
    const uri = element.getAttribute('filespec');
    if (!id || !uri) return;
    const bitmap = make('roBitmap', uri);
    if (!bitmap) return;
    const full = make('roRegion', bitmap, 0, 0, bitmap.GetWidth(), bitmap.GetHeight());
    full.SetTime(number(element, 't'));
    regions[id] = full;
    for (const part of children(element, 'region')) {
      const key = name(part);
      const x = number(part, 'x'),
        y = number(part, 'y'),
        w = number(part, 'w'),
        h = number(part, 'h');
      if (!key || x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > bitmap.GetWidth() || y + h > bitmap.GetHeight()) return;
      const region = make('roRegion', bitmap, x, y, w, h);
      region.SetTime(number(part, 't'));
      regions[id + '.' + key] = region;
    }
  }
  for (const element of children(root, 'animation')) {
    const id = name(element);
    const frames = children(element, 'frame').map(frame => regions[name(frame, 'use') ?? '']);
    if (!id || !frames.length || frames.includes(undefined)) return;
    animations[id] = frames;
  }
  for (const element of children(root, 'background')) {
    const id = name(element),
      uri = element.getAttribute('filespec');
    if (id && uri) backgrounds[id] = uri;
  }
  for (const attribute of children(root, 'extrainfo')[0]?.attributes ?? []) {
    extrainfo[attribute.name.toLowerCase()] = attribute.value;
  }
  return aa({ regions, animations, backgrounds, extrainfo, ticklist: [] });
}
