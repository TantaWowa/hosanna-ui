import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve('scripts/assert-no-device-preview-chrome.mjs');

function runScanner(files: Record<string, string>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'samples-device-preview-chrome-'));
  const dist = path.join(root, 'dist');
  try {
    for (const [relativePath, contents] of Object.entries(files)) {
      const filePath = path.join(dist, relativePath);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, contents);
    }
    return spawnSync(process.execPath, [scriptPath, dist], {
      cwd: process.cwd(),
      encoding: 'utf8',
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

describe('Samples production device preview UI boundary', () => {
  it('accepts a clean web bundle', () => {
    expect(runScanner({ 'assets/main.js': 'console.info("Samples");' }).status).toBe(0);
  });

  it('accepts the inert WebSGScene property name retained in a production source map', () => {
    const sourceMap = JSON.stringify({
      version: 3,
      sourcesContent: ['class WebSGScene { private _developmentPreviewController?: unknown; }'],
    });
    expect(runScanner({ 'assets/main.js.map': sourceMap }).status).toBe(0);
  });

  it.each([
    ['overlay marker', 'hosanna-device-chrome'],
    ['framework asset URL', '/hosanna-ui/public/device-chrome/v1/iphone-15.svg'],
    ['controller source-map path', '/device-chrome/WebDeviceChromeController.ts'],
    ['controller chunk marker', 'WebDeviceChromeController'],
    ['picker overlay marker', 'hosanna-device-preview-controls'],
    ['status overlay marker', 'hosanna-device-status-overlay'],
    ['picker source-map path', '/device-preview/WebDevicePickerController.ts'],
    ['picker controller chunk marker', 'WebDevicePickerController'],
    ['status controller chunk marker', 'WebDeviceStatusOverlayController'],
  ])('rejects the %s', (_name, marker) => {
    const result = runScanner({ 'assets/main.js': marker });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Development-only device preview UI leaked');
  });

  it.each(['device-chrome-frame.bin', 'device-preview-picker.bin'])(
    'rejects %s even when its contents are opaque',
    fileName => {
      const result = runScanner({ [`assets/${fileName}`]: 'binary-like-content' });
      expect(result.status).not.toBe(0);
    },
  );
});
