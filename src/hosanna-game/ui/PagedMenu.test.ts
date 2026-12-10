import { describe, expect, it } from 'vitest';
import { buildPagedMenu, PAGED_MENU_NEXT_ID, PAGED_MENU_PREVIOUS_ID } from './PagedMenu';

const ITEMS = [
  { id: 'one', text: 'One' },
  { id: 'two', text: 'Two' },
  { id: 'three', text: 'Three' },
  { id: 'four', text: 'Four' },
  { id: 'five', text: 'Five' },
  { id: 'six', text: 'Six' },
];

describe('buildPagedMenu', () => {
  it('leaves short menus unchanged', () => {
    const result = buildPagedMenu(ITEMS.slice(0, 5));

    expect(result.items).toEqual(ITEMS.slice(0, 5));
    expect(result.pageIndex).toBe(0);
    expect(result.pageCount).toBe(1);
    expect(result.footerPrefix).toBe('');
  });

  it('adds forward and backward navigation around paged content', () => {
    const first = buildPagedMenu(ITEMS, 0);
    const second = buildPagedMenu(ITEMS, 1);

    expect(first.items.map(item => item.id)).toEqual(['one', 'two', 'three', PAGED_MENU_NEXT_ID]);
    expect(second.items.map(item => item.id)).toEqual(['four', 'five', 'six', PAGED_MENU_PREVIOUS_ID]);
    expect(second.footerPrefix).toBe('Page 2 of 2 — ');
  });

  it('clamps page indices to the available range', () => {
    expect(buildPagedMenu(ITEMS, -10).pageIndex).toBe(0);
    expect(buildPagedMenu(ITEMS, 10).pageIndex).toBe(1);
  });
});
