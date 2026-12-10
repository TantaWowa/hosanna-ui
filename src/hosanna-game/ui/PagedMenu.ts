import type { Hs2dSceneMenuItem } from './Hs2dSceneMenu';

export interface Hs2dPagedMenuResult {
  items: Hs2dSceneMenuItem[];
  pageIndex: number;
  pageCount: number;
  footerPrefix: string;
}

export const PAGED_MENU_PREVIOUS_ID = '__page_previous';
export const PAGED_MENU_NEXT_ID = '__page_next';

const MAX_UNPAGED_ITEMS = 5;
const PAGE_CONTENT_ITEMS = 3;

/** Keeps game menus inside the safe title-card height on 720p and 1080p. */
export function buildPagedMenu(items: readonly Hs2dSceneMenuItem[], requestedPageIndex = 0): Hs2dPagedMenuResult {
  if (items.length <= MAX_UNPAGED_ITEMS) {
    return { items: items.slice(), pageIndex: 0, pageCount: 1, footerPrefix: '' };
  }
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_CONTENT_ITEMS));
  const pageIndex = Math.max(0, Math.min(pageCount - 1, requestedPageIndex));
  const start = pageIndex * PAGE_CONTENT_ITEMS;
  const pageItems = items.slice(start, start + PAGE_CONTENT_ITEMS);
  if (pageIndex > 0) pageItems.push({ id: PAGED_MENU_PREVIOUS_ID, text: 'Previous Page' });
  if (pageIndex + 1 < pageCount) pageItems.push({ id: PAGED_MENU_NEXT_ID, text: 'Next Page' });
  return {
    items: pageItems,
    pageIndex,
    pageCount,
    footerPrefix: 'Page ' + String(pageIndex + 1) + ' of ' + String(pageCount) + ' — ',
  };
}
