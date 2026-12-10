import { describe, expect, it } from 'vitest';
import { catalog, createBrowseRows, createHomeRows, findCatalogItem } from './catalog';

describe('demo catalog', () => {
  it('provides valid details and playback for every visible card', () => {
    const rows = [...createHomeRows(), ...createBrowseRows()];
    for (const row of rows) {
      expect(row.settingsKey).toMatch(/^rows\.starter\./);
      for (const card of row.items) {
        const item = findCatalogItem(card.id);
        expect(item?.title).toBeTruthy();
        expect(item?.description).toBeTruthy();
        expect(item?.videoUrl).toBe('pkg:/assets/videos/starter-preview.mp4');
        expect(item?.videoTitle).toBe('Sintel demo preview');
        expect(item?.streamFormat).toBe('mp4');
      }
    }
    expect(findCatalogItem('missing')).toBeUndefined();
  });

  it('keeps screen data independent and catalog identities stable', () => {
    const first = createHomeRows();
    const second = createHomeRows();
    expect(new Set(catalog.map((item) => item.id)).size).toBe(catalog.length);
    expect(first[0].items).not.toBe(second[0].items);
    expect(first[0].items[0]).not.toBe(second[0].items[0]);
  });
});
