import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB_SCENE_ENTRY = resolve(
  process.cwd(),
  'src/hosanna-bridge-targets/web/sg/WebSGScene.ts',
);

const CONCRETE_PREVIEW_MODULES = [
  'WebDevelopmentPreviewLoader',
  'WebDevelopmentPreviewController',
  'WebDevicePickerController',
  '/device-chrome/',
  '/device-preview/',
];

const FORBIDDEN_PRODUCTION_MARKERS = [
  'hosanna-device-chrome',
  '/hosanna-ui/public/device-chrome/',
  '/device-chrome/',
  '/device-preview/',
  'WebDeviceChromeController',
  'WebDevicePickerController',
  'hosanna-device-preview-controls',
];

interface EmittedChunk {
  type: 'chunk';
  fileName: string;
  code: string;
}

interface EmittedAsset {
  type: 'asset';
  fileName: string;
  source: string | Uint8Array;
}

type EmittedFile = EmittedChunk | EmittedAsset;

interface BundleOutput {
  output: EmittedFile[];
}

describe('device preview chrome production bundle boundary', () => {
  it('removes the development controller, asset URL, and source-map markers', async () => {
    const files = await bundleWebScene(false);
    const emittedText = files.map(readEmittedText).join('\n');
    const chunks = files.filter((file): file is EmittedChunk => file.type === 'chunk');

    expect(chunks).toHaveLength(1);
    expect(files.some((file) => file.fileName.endsWith('.map'))).toBe(true);
    expect(files.map((file) => file.fileName)).not.toEqual(expect.arrayContaining([
      expect.stringMatching(/WebDevelopmentPreviewLoader|WebDeviceChromeController|device-chrome/i),
    ]));
    for (const marker of FORBIDDEN_PRODUCTION_MARKERS) {
      expect(emittedText, marker).not.toContain(marker);
    }
  });

  it('keeps the lazy preview module in a development control build', async () => {
    const files = await bundleWebScene(true);
    const emittedText = files.map(readEmittedText).join('\n');

    expect(files.map((file) => file.fileName)).toEqual(expect.arrayContaining([
      expect.stringMatching(/WebDevelopmentPreviewLoader.*\.js$/),
    ]));
    expect(emittedText).toContain('WebDeviceChromeController');
    expect(emittedText).toContain('hosanna-device-chrome');
    expect(emittedText).toContain('hosanna-device-preview-controls');
    expect(emittedText).toContain('/hosanna-ui/public/device-chrome/v1/');
  });
});

async function bundleWebScene(isDevelopment: boolean): Promise<EmittedFile[]> {
  // Vitest's jsdom realm supplies a different Uint8Array constructor from
  // Node's TextEncoder result. Vite's esbuild bridge deliberately rejects that
  // mixed-realm combination, so align the constructor for the duration of the
  // real build and restore the test environment immediately afterwards.
  const originalUint8Array = globalThis.Uint8Array;
  const nodeUint8Array = new TextEncoder().encode('').constructor as typeof Uint8Array;
  globalThis.Uint8Array = nodeUint8Array;
  try {
    const { build } = await import('vite');
    const result = await build({
      configFile: false,
      publicDir: false,
      logLevel: 'silent',
      define: {
        __DEV__: isDevelopment,
      },
      build: {
        write: false,
        minify: 'esbuild',
        sourcemap: true,
        rollupOptions: {
          input: WEB_SCENE_ENTRY,
          external(id) {
            if (id === WEB_SCENE_ENTRY) {
              return false;
            }
            return !CONCRETE_PREVIEW_MODULES.some((moduleId) => id.includes(moduleId));
          },
        },
      },
    }) as unknown as BundleOutput | BundleOutput[];

    const outputs = Array.isArray(result) ? result : [result];
    return outputs.flatMap((output) => output.output);
  } finally {
    globalThis.Uint8Array = originalUint8Array;
  }
}

function readEmittedText(file: EmittedFile): string {
  if (file.type === 'chunk') {
    return file.code;
  }
  return typeof file.source === 'string'
    ? file.source
    : Buffer.from(file.source).toString('utf8');
}
