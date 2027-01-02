import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IROSGNodeEvent } from '../../common/sg-api';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGGroup } from './WebSGGroup';
import { WebSGTargetGroup, WebSGTargetList } from './WebSGTargetGroup';
import { WebSGTargetSet } from './WebSGTargetSet';

const fields = ['itemSelected', 'itemFocused', 'itemUnfocused', 'currFocusItemIndex'] as const;
const indices = (row: WebSGTargetGroup) => fields.map(name => row[name]);

function list(wrap = false) {
  const row = CreateObject<WebSGTargetList>('roSGNode', 'TargetList');
  const set = CreateObject<WebSGTargetSet>('roSGNode', 'TargetSet');
  set.targetRects = [
    [-100, 0, 96, 64],
    [0, 0, 96, 64],
    [100, 0, 96, 64],
  ];
  set.focusIndex = 1;
  row.advanceKey = 'right';
  row.reverseKey = 'left';
  row.wrap = wrap;
  row.setTargetSet(set);
  row.setItems(5, () => ({ view: new WebSGGroup(), update() {}, dispose() {} }));
  const events: string[] = [];
  for (const field of ['itemUnfocused', 'itemFocused', 'itemSelected']) {
    row.observeField(field, (event: IROSGNodeEvent<number>) => events.push(field + '=' + event.getData()));
  }
  row.setFocus(true);
  return { row, events };
}

describe('virtual targets on the JavaScript factory', () => {
  beforeAll(() => addWebGlobals());
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('starts at zero without making an empty target selectable', () => {
    expect(CreateObject('roSGNode', 'TargetSet')).toBeInstanceOf(WebSGTargetSet);
    for (const Owner of [WebSGTargetGroup, WebSGTargetList]) {
      const type = Owner === WebSGTargetGroup ? 'TargetGroup' : 'TargetList';
      const node = CreateObject<WebSGTargetGroup>('roSGNode', type);
      expect(node).toBeInstanceOf(Owner);
      expect(node.subtype()).toBe(type);
      const changed = vi.fn();
      node.observeField('itemSelected', changed);
      node.setFocus(true);
      expect(indices(node)).toEqual([0, 0, 0, 0]);
      expect(node.handleKey('OK')).toBe(false);
      expect(changed).not.toHaveBeenCalled();
    }
  });

  // 4850X, OS 16.0.4. Each pair is a direction followed by Select after
  // the specified delay. Expected indices come from the active row itself.
  it.each([
    { keys: 'RLRLRLRL', delay: [50, 50, 135, 135, 215, 215, 420, 420], selected: [0, 0, 0, 0, 0, 0, 1, 0] },
    { keys: 'RRRRLLLL', delay: [420, 55, 135, 215, 55, 135, 215, 420], selected: [1, 1, 2, 3, 3, 2, 1, 0] },
    { keys: 'LRLRLRLR', delay: [80, 80, 135, 135, 230, 230, 420, 420], selected: [4, 4, 4, 4, 4, 4, 4, 0] },
  ])('selects the live item during $keys and preserves observer order', ({ keys, delay, selected }) => {
    const upper = list();
    upper.row.setFocus(false);
    const { row, events } = list(keys[0] === 'L');
    expect(events).toEqual(['itemFocused=0']);
    for (const [i, key] of [...keys].entries()) {
      events.length = 0;
      const start = row.itemFocused;
      const end = (start + (key === 'R' ? 1 : -1) + 5) % 5;
      row.handleKey(key === 'R' ? 'right' : 'left');
      vi.advanceTimersByTime(delay[i]);
      row.handleKey('OK');
      const moving = delay[i] < 300;
      expect(row.itemSelected).toBe(selected[i]);
      expect(row.itemFocused).toBe(moving ? start : end);
      expect(Number.isInteger(row.currFocusItemIndex)).toBe(!moving);
      vi.advanceTimersByTime(850 - delay[i]);
      const pick = 'itemSelected=' + selected[i];
      const focus = 'itemFocused=' + end;
      expect(events).toEqual(['itemUnfocused=' + start, ...(moving ? [pick, focus] : [focus, pick])]);
      expect(indices(upper.row)).toEqual([0, 0, 0, 0]);
    }
  });

  it('presents the final position one frame before the focus event', () => {
    const { row } = list();
    row.handleKey('right');
    vi.advanceTimersByTime(135);
    expect(row.currFocusItemIndex).toBeCloseTo(0.442, 1);
    vi.advanceTimersByTime(160);
    expect(row.currFocusItemIndex).toBe(1);
    expect(row.itemFocused).toBe(0);
    vi.advanceTimersByTime(32);
    expect(row.itemFocused).toBe(1);
  });

  it('keeps held navigation independent of app observers and stops at the boundary', () => {
    const { row } = list();
    row.unobserveField('itemFocused');
    row.handleKey('right', true);
    vi.advanceTimersByTime(1500);
    expect(row.itemFocused).toBe(4);
    expect(vi.getTimerCount()).toBe(0);
    row.releaseKey();
    row.wrap = true;
    row.duration = 0;
    row.handleKey('right', true);
    expect(row.itemFocused).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts each held step before the preceding focus callback and releases on blur', () => {
    const { row, events } = list();
    row.handleKey('right', true);
    vi.advanceTimersByTime(1200);
    row.releaseKey('right');
    vi.advanceTimersByTime(800);
    expect(events).toEqual([
      'itemFocused=0',
      'itemUnfocused=0',
      'itemUnfocused=1',
      'itemFocused=1',
      'itemUnfocused=2',
      'itemFocused=2',
      'itemUnfocused=3',
      'itemFocused=3',
      'itemFocused=4',
    ]);
    row.handleKey('left', true);
    vi.advanceTimersByTime(135);
    row.handleKey('OK');
    expect(indices(row).slice(0, 3)).toEqual([3, 4, 4]);
    row.setFocus(false);
    vi.advanceTimersByTime(1200);
    expect(row.itemFocused).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });
});
