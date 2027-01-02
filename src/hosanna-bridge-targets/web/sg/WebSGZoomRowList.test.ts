import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IROSGNodeEvent } from '../../common/sg-api';
import { addWebGlobals } from './sg-global-functions-web';
import { registerWebSgNodeFactory } from './WebFactoryFunctions';
import { WebSGContentNode } from './WebSGContentNode';
import { WebSGLabel } from './WebSGLabel';
import { WebSGGroup } from './WebSGGroup';
import type { WebSGZoomRowList } from './WebSGZoomRowList';

class ZoomCard extends WebSGGroup {
  index = -1;
  rowIndex = -1;
  focusPercent = 0;
  rowHasFocus = false;
  itemHasFocus = false;
  static views: ZoomCard[] = [];

  constructor() {
    super();
    ZoomCard.views.push(this);
  }
}

function setup() {
  const list = CreateObject<WebSGZoomRowList>('roSGNode', 'ZoomRowList');
  const content = new WebSGContentNode();
  for (const count of [10, 2, 4, 1, 0]) {
    const row = new WebSGContentNode();
    row.title = 'N' + count;
    for (let col = 0; col < count; col++) row.appendChild(new WebSGContentNode());
    content.appendChild(row);
  }
  list.itemComponentName = 'ZoomCard';
  list.content = content;
  list.setFocus(true);
  const events: string[] = [];
  for (const field of [
    'scrollingStatus',
    'rowItemFocused',
    'rowItemSelected',
    'rowSelected',
    'rowUnfocused',
    'rowFocused',
  ]) {
    list.observeField(field, (event: IROSGNodeEvent<unknown>) => events.push(field + '=' + event.getData()));
  }
  const card = (column: number, row = 0) =>
    ZoomCard.views
      .slice()
      .reverse()
      .find(item => item.index === column && item.rowIndex === row && item.div?.parentNode)!;
  return { list, events, card, content };
}

describe('ZoomRowList on the JavaScript factory', () => {
  beforeAll(() => {
    addWebGlobals();
    registerWebSgNodeFactory('ZoomCard', ZoomCard);
  });
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(WebSGLabel.prototype, 'render').mockImplementation(() => {});
    Object.assign(GetGlobalAA(), { __hs_design_width: 1920, __hs_design_height: 1080 });
    ZoomCard.views = [];
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('moves one pitch under a fixed ring and selects the target before announcing focus', () => {
    const { list, events, card } = setup();
    const left = (column: number) => parseFloat(card(column).div!.style.marginLeft);
    const pitch = left(1);
    expect(list.subtype()).toBe('ZoomRowList');
    expect(pitch).toBeCloseTo(603.7, 0);
    expect(list.handleKey('right')).toBe(true);
    expect(events).toEqual(['scrollingStatus=true']);
    expect(card(0).itemHasFocus).toBe(false);
    expect(card(0).rowHasFocus).toBe(true);
    for (const elapsed of [80, 160, 240, 320]) {
      vi.advanceTimersByTime(80);
      const distance = 1 - (1 - elapsed * 0.003) ** 3;
      expect(left(0)).toBeCloseTo(-distance * pitch, 0);
      expect(left(1) - left(0)).toBeCloseTo(pitch, 0);
      expect(card(0).focusPercent + card(1).focusPercent).toBeCloseTo(1);
      expect(card(1).focusPercent).toBeCloseTo(distance, 3);
      expect(list.rowItemFocused).toEqual([0, 0]);
      if (elapsed === 160) list.handleKey('OK');
    }
    expect(events).toEqual(['scrollingStatus=true', 'rowItemSelected=0,1', 'rowSelected=0']);
    vi.advanceTimersByTime(32);
    expect(left(1)).toBe(0);
    expect(card(1).itemHasFocus).toBe(true);
    expect(events.slice(-2)).toEqual(['scrollingStatus=false', 'rowItemFocused=0,1']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reverses in place and coalesces two taps without a false stop', () => {
    const { list, events, card } = setup();
    list.handleKey('right');
    vi.advanceTimersByTime(128);
    const outgoing = card(0).focusPercent;
    list.handleKey('left');
    expect(card(0).focusPercent).toBe(outgoing);
    vi.advanceTimersByTime(32);
    expect(card(0).focusPercent).toBeGreaterThan(outgoing);
    vi.advanceTimersByTime(250);
    expect(events).toEqual(['scrollingStatus=true', 'scrollingStatus=false', 'rowItemFocused=0,0']);
    list.handleKey('right');
    vi.advanceTimersByTime(144);
    list.handleKey('right');
    vi.advanceTimersByTime(430);
    expect(events.slice(3)).toEqual(['scrollingStatus=true', 'scrollingStatus=false', 'rowItemFocused=0,2']);
  });

  it('keeps one scrolling pulse across the repeat delay, then wraps the row in either direction', () => {
    const { list, events, card } = setup();
    for (const key of ['right', 'left']) {
      list.handleKey(key, true);
      vi.advanceTimersByTime(400);
      expect(events).toEqual(['scrollingStatus=true']);
      vi.advanceTimersByTime(800);
      list.releaseKey(key);
      vi.advanceTimersByTime(340);
      expect(events.splice(0)).toEqual([
        'scrollingStatus=true',
        'scrollingStatus=false',
        'rowItemFocused=0,' + (key === 'right' ? 4 : 0),
      ]);
    }
    const buffered = card(9);
    expect(parseFloat(buffered.div!.style.marginLeft)).toBeCloseTo(-603.7, 0);
    list.handleKey('left');
    expect(card(9)).toBe(buffered);
    vi.advanceTimersByTime(96);
    expect(card(9).focusPercent).toBeGreaterThan(0.5);
    expect(parseFloat(card(9).div!.style.marginLeft)).toBeLessThan(0);
    vi.advanceTimersByTime(280);
    expect(list.rowItemFocused).toEqual([0, 9]);
    expect(parseFloat(card(0).div!.style.marginLeft)).toBeCloseTo(603.7, 0);
  });

  it('moves the ring on a short row, returns to its remembered column and cancels on disposal', () => {
    const { list, events, card } = setup();
    list.handleKey('down');
    vi.advanceTimersByTime(352);
    expect(events).toEqual([
      'scrollingStatus=true',
      'rowUnfocused=0',
      'scrollingStatus=false',
      'rowFocused=1',
      'rowItemFocused=1,0',
    ]);
    const ring = list.div!.querySelector<HTMLElement>('.hs-zoom-ring')!;
    list.handleKey('right');
    vi.advanceTimersByTime(160);
    expect(parseFloat(ring.style.left)).toBeGreaterThan(400);
    expect(parseFloat(card(0, 1).div!.style.marginLeft)).toBe(0);
    vi.advanceTimersByTime(208);
    expect(list.handleKey('right')).toBe(false);
    expect(list.rowItemFocused).toEqual([1, 1]);
    list.handleKey('up');
    vi.advanceTimersByTime(352);
    expect(list.rowItemFocused).toEqual([0, 0]);
    list.handleKey('right', true);
    vi.advanceTimersByTime(128);
    list.unmount();
    const n = events.length;
    vi.advanceTimersByTime(2000);
    expect(events).toHaveLength(n);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('finishes a step after blur but stops immediately when detached', () => {
    const { list, events, card } = setup();
    const parent = new WebSGGroup();
    parent.render();
    parent.appendChild(list);
    list.handleKey('right', true);
    vi.advanceTimersByTime(112);
    list.setFocus(false);
    expect(list.scrollingStatus).toBe(true);
    vi.advanceTimersByTime(400);
    expect(events).toEqual(['scrollingStatus=true', 'scrollingStatus=false']);
    expect(card(1).itemHasFocus).toBe(false);
    list.setFocus(true);
    expect(card(1).itemHasFocus).toBe(true);
    expect(events[events.length - 1]).toBe('rowItemFocused=0,1');
    list.handleKey('right');
    vi.advanceTimersByTime(112);
    list.setFocus(false);
    parent.removeChild(list);
    vi.advanceTimersByTime(400);
    expect(events.slice(-2)).toEqual(['scrollingStatus=true', 'rowItemFocused=0,2']);
    expect(vi.getTimerCount()).toBe(0);
    parent.appendChild(list);
    list.setFocus(true);
    expect(list.scrollingStatus).toBe(false);
    expect(card(2).itemHasFocus).toBe(true);
  });

  it('allows either axis to finish first during an overlapping row change', () => {
    const { list, events, card } = setup();
    list.handleKey('right');
    vi.advanceTimersByTime(112);
    list.handleKey('down');
    vi.advanceTimersByTime(240);
    expect(events.slice(-2)).toEqual(['scrollingStatus=true', 'rowItemFocused=1,1']);
    expect(card(1).itemHasFocus).toBe(true);
    vi.advanceTimersByTime(160);
    expect(events.slice(-3)).toEqual(['scrollingStatus=false', 'rowFocused=1', 'rowItemFocused=1,0']);
    list.handleKey('up');
    vi.advanceTimersByTime(352);
    expect(list.rowItemFocused).toEqual([0, 1]);
    list.handleKey('down');
    vi.advanceTimersByTime(112);
    list.handleKey('right');
    vi.advanceTimersByTime(240);
    expect(events.slice(-3)).toEqual(['scrollingStatus=true', 'rowFocused=1', 'rowItemFocused=1,1']);
    expect(card(1, 1).itemHasFocus).toBe(true);
    vi.advanceTimersByTime(160);
    expect(events.slice(-2)).toEqual(['scrollingStatus=false', 'rowItemFocused=1,1']);
    list.handleKey('up');
    vi.advanceTimersByTime(352);
    expect(events.slice(-3)).toEqual(['rowItemFocused=0,1', 'scrollingStatus=false', 'rowItemFocused=0,0']);
    list.handleKey('OK');
    expect(list.rowItemSelected).toEqual([0, 1]);
    list.handleKey('down');
    vi.advanceTimersByTime(352);
    expect(list.rowItemFocused).toEqual([1, 0]);
  });

  it('allows an observer to replace the list at landing without a stale focus callback', () => {
    const { list, events } = setup();
    list.observeField('scrollingStatus', (event: IROSGNodeEvent<boolean>) => {
      if (!event.getData()) list.content = new WebSGContentNode();
    });
    list.handleKey('right');
    vi.advanceTimersByTime(400);
    expect(events).toEqual(['scrollingStatus=true', 'scrollingStatus=false', 'rowFocused=0', 'rowItemFocused=0,0']);
    expect(list.handleKey('OK')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
