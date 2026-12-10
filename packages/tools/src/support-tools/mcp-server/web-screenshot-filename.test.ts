/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import {
  buildUniqueWebScreenshotFilename,
  formatTimestampForFilename,
  sanitizeFilePart,
} from './web-screenshot-filename.js';

describe('web-screenshot-filename', () => {
  it('formatTimestampForFilename avoids colons', () => {
    const s = formatTimestampForFilename(new Date('2025-03-25T16:41:30.000Z'));
    expect(s).not.toContain(':');
    expect(s).toContain('2025-03-25');
  });

  it('sanitizeFilePart strips unsafe chars', () => {
    expect(sanitizeFilePart('a/b:c*d?', 20)).toBe('a_b_c_d');
  });

  it('buildUniqueWebScreenshotFilename includes timestamp and hints', () => {
    const name = buildUniqueWebScreenshotFilename({
      screenId: 'homeScreen',
      viewId: 'collectionView',
      viewName: 'HosannaChannelCollectionViewView',
    });
    expect(name).toMatch(/^hosanna-web__/);
    expect(name).toContain('homeScreen');
    expect(name).toContain('collectionView');
    expect(name.endsWith('.png')).toBe(true);
  });

  it('buildUniqueWebScreenshotFilename works with timestamp only', () => {
    const name = buildUniqueWebScreenshotFilename({});
    expect(name.startsWith('hosanna-web__')).toBe(true);
    expect(name.endsWith('.png')).toBe(true);
  });
});
