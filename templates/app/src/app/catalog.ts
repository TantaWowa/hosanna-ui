import type { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';

export interface CatalogItem {
  id: string;
  title: string;
  eyebrow: string;
  description: string;
  imageUrl: string;
  heroUrl: string;
  accentColor: string;
  videoUrl: string;
  videoTitle: string;
  streamFormat: 'mp4' | 'hls';
  metadata: string;
}

const PREVIEW_URL = 'pkg:/assets/videos/starter-preview.mp4';

/** Local demo data: replace this catalog with your own service when ready. */
export const catalog: CatalogItem[] = [
  {
    id: 'aurora', title: 'Beyond the blue', eyebrow: 'THE FEATURED JOURNEY',
    description: 'Follow the northern light across a quiet coastline. A collection of places that invite you to slow down and look a little closer.',
    imageUrl: 'pkg:/assets/images/starter/aurora.jpg', heroUrl: 'pkg:/assets/images/starter/hero.jpg',
    accentColor: '#94E7D5', videoUrl: PREVIEW_URL, videoTitle: 'Sintel demo preview', streamFormat: 'mp4', metadata: 'Nature · Demo collection',
  },
  {
    id: 'forest', title: 'A quieter world', eyebrow: 'FIND YOUR STILLNESS',
    description: 'Step beneath the canopy and discover the small details of a world that moves at its own pace.',
    imageUrl: 'pkg:/assets/images/starter/forest.jpg', heroUrl: 'pkg:/assets/images/starter/forest.jpg',
    accentColor: '#C0E6A6', videoUrl: PREVIEW_URL, videoTitle: 'Sintel demo preview', streamFormat: 'mp4', metadata: 'Discovery · Demo collection',
  },
  {
    id: 'ocean', title: 'Where the tide goes', eyebrow: 'OUT INTO THE OPEN',
    description: 'A glimpse beneath the surface, where changing light and gentle currents reveal something unexpected.',
    imageUrl: 'pkg:/assets/images/starter/ocean.jpg', heroUrl: 'pkg:/assets/images/starter/ocean.jpg',
    accentColor: '#99DDF5', videoUrl: PREVIEW_URL, videoTitle: 'Sintel demo preview', streamFormat: 'mp4', metadata: 'Oceans · Demo collection',
  },
  {
    id: 'city', title: 'After the last light', eyebrow: 'A DIFFERENT PERSPECTIVE',
    description: 'Explore the reflections, colours and quiet corners that appear when a familiar city changes after dark.',
    imageUrl: 'pkg:/assets/images/starter/city.jpg', heroUrl: 'pkg:/assets/images/starter/city.jpg',
    accentColor: '#E6B6F2', videoUrl: PREVIEW_URL, videoTitle: 'Sintel demo preview', streamFormat: 'mp4', metadata: 'Culture · Demo collection',
  },
];

export function findCatalogItem(id: string): CatalogItem | undefined {
  return catalog.find((item) => item.id === id);
}

export function createCatalogRow(id: string, label: string, settingsKey: string, items: CatalogItem[]): ICollectionViewDataSourceRow {
  return { id, settingsKey, data: { label }, items: items.map((item) => ({ ...item })) };
}

export function createHomeRows(): ICollectionViewDataSourceRow[] {
  return [
    createCatalogRow('featured', '', 'rows.starter.hero', [catalog[0]]),
    createCatalogRow('discover', 'Find your next journey', 'rows.starter.rail', catalog),
    createCatalogRow('unwind', 'Take a moment', 'rows.starter.rail', [catalog[1], catalog[2], catalog[0], catalog[3]]),
  ];
}

export function createBrowseRows(): ICollectionViewDataSourceRow[] {
  return [createCatalogRow('catalog', 'The collection', 'rows.starter.grid', catalog)];
}
