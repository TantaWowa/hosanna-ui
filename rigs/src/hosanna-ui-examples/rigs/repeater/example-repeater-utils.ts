import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';

export interface ISimpleItem extends IIdentifiable {
  title?: string;
  description?: string;
  size?: [number, number]; // Size in the format [width, height]
  imageUrl?: string;
  index?: number; // Optional index for easier identification
}

export interface IChannelItem extends IIdentifiable {
  title?: string;
  description?: string;
  index?: number; // Optional index for easier identification
  programs: ISimpleItem[];
}

export interface IChannelCateogry extends IIdentifiable {
  title?: string;
  description?: string;
  channels: IChannelItem[];
}

export interface IEPG {
  title?: string;
  description?: string;
  categories: IChannelCateogry[];
}

export function getTimeStringForDate(date: HsDate): string {
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${hour}:${minute}`;
}

/**
 * Produces empty json objects to drive a repeater that simply contain
 * id, and index - date is not calculated to save compute.
 * @param numberOfHours The number of hours from the current time to generate time objects.
 * @param minutesPerUnit The number of minutes each unit represents, default is set to 30 minutes.
 */
export function createTimeHeaderDataItems(numberOfHours: number, minutesPerUnit: number = 30): JsonData[] {
  const items = [];
  //choose a start date, from 2 hours before now, with - minutes
  const startDate = new HsDate();
  startDate.setHours(startDate.getHours() - 2);
  startDate.setMinutes(0);
  for (let i = 0; i < numberOfHours * (60 / minutesPerUnit); i++) {
    items.push({
      id: `time-object-${i}`,
      index: i,
      text: getTimeStringForDate(startDate),
    });
    startDate.setMinutes(startDate.getMinutes() + minutesPerUnit);
  }
  return items;
}
export function createEPG(): IEPG {
  const epg: IEPG = {
    title: 'Example EPG',
    description: 'This is an example EPG structure',
    categories: []
  };
  const numCategories = 3;
  for (let i = 0; i < numCategories; i++) {
    const category: IChannelCateogry = {
      id: `category-${i}`,
      title: `Category ${i + 1}`,
      description: `Description for Category ${i + 1}`,
      channels: []
    };

    const numChannels = Math.floor(Math.random() * 10) + 20; // Random number of channels between 1 and 5
    for (let j = 0; j < numChannels; j++) {
      const channel: IChannelItem = {
        id: `channel-${i}-${j}`,
        title: `C: ${j + 1} - ${i + 1}`,
        index: j,
        description: `Description for Channel ${j + 1} in Category ${i + 1}`,
        programs: getRowItems(Math.floor(Math.random() * 100) + 100, 100, 600, 250, 0)
      };
      category.channels.push(channel);
    }
    epg.categories.push(category);
  }
  return epg;
}


export function getRowItems(numItems: number, minSize: number = 150, maxSize: number = 150, otherSize: number = 0, direction: number = 0): ISimpleItem[] {
  const items: ISimpleItem[] = [];
  for (let i = 0; i < numItems; i++) {


    //size should be randome in 50 pixel chunks between minSize and maxSize
    const minSizeInChunks = Math.floor(minSize / 50) * 50;
    const maxSizeInChunks = Math.floor(maxSize / 50) * 50;
    const sizeChunk = Math.floor(Math.random() * (maxSizeInChunks - minSizeInChunks + 1)) + minSizeInChunks;
    //make it so the size is 75% likely to be half the size
    let size = Math.random() < 0.75 ? sizeChunk / 2 : sizeChunk;
    size = Math.random() < 0.35 ? size * 3 : size;
    const width = direction === 0 ? size : otherSize;
    const height = direction === 0 ? otherSize : size;

    items.push({
      id: `${i}`,
      title: `I:${i}`,
      size: [width, height],
      index: i,
      imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`
    });
  }
  return items;
}

export const horizontalAlignmentOptions = [
  ScrollHorizontalAlignment.Floating,
  ScrollHorizontalAlignment.Left,
  ScrollHorizontalAlignment.Right,
  ScrollHorizontalAlignment.Center,
];

export const verticalAlignmentOptions = [
  ScrollVerticalAlignment.Top,
  ScrollVerticalAlignment.Center,
  ScrollVerticalAlignment.Bottom,
  ScrollVerticalAlignment.Floating
];
