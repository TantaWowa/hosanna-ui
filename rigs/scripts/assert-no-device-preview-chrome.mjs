#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEVICE_PREVIEW_CHROME_MARKERS = [
  'hosanna-device-chrome',
  'hosanna-device-preview-controls',
  'hosanna-device-status-overlay',
  '/hosanna-ui/public/device-chrome/',
  '/device-chrome/',
  '/device-preview/',
  'WebDeviceChromeController',
  'WebDevicePickerController',
  'WebDeviceStatusOverlayController',
];
const DEVICE_PREVIEW_FILE_MARKERS = ['device-chrome', 'device-preview'];
const PUBLIC_TEXT_EXTENSIONS = new Set([
  '.css',
  '.cjs',
  '.html',
  '.js',
  '.json',
  '.map',
  '.mjs',
  '.svg',
  '.txt',
  '.webmanifest',
  '.xml',
]);

export async function findDevicePreviewChromeLeaks(distDirectory) {
  const leaks = [];
  const pendingDirectories = [distDirectory];

  while (pendingDirectories.length > 0) {
    const directory = pendingDirectories.pop();
    const entries = await fs.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const filePath = path.join(directory, entry.name);
      const relativePath = path.relative(distDirectory, filePath);
      if (entry.isDirectory()) {
        pendingDirectories.push(filePath);
        continue;
      }

      const lowerRelativePath = relativePath.toLowerCase();
      for (const marker of DEVICE_PREVIEW_FILE_MARKERS) {
        if (lowerRelativePath.includes(marker)) {
          leaks.push(`${relativePath} (file name: ${marker})`);
        }
      }
      if (!PUBLIC_TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        continue;
      }

      const contents = await fs.readFile(filePath, 'utf8');
      for (const marker of DEVICE_PREVIEW_CHROME_MARKERS) {
        if (contents.includes(marker)) {
          leaks.push(`${relativePath} (${marker})`);
        }
      }
    }
  }

  return leaks;
}

async function main() {
  const requestedDirectory = process.argv[2] ?? process.env.HS_WEB_DIST_DIR ?? 'dist';
  const distDirectory = path.resolve(process.cwd(), requestedDirectory);
  const leaks = await findDevicePreviewChromeLeaks(distDirectory);
  if (leaks.length > 0) {
    throw new Error(`Development-only device preview UI leaked into the web build:\n${leaks.join('\n')}`);
  }
  console.info(`[device-preview] Production build is clean: ${distDirectory}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
