import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB_INITIALIZER_ENTRY = resolve(
  process.cwd(),
  'src/hosanna-ui/targets/web/app/AppInitializer.web.ts',
);

const DEVICE_EMULATION_MARKERS = [
  'WebDeviceEmulationState',
  'WebEmulatedNetworkManager',
  'webDeviceEmulationState',
  'roku-tv',
];

interface EmittedChunk {
  type: 'chunk';
  code: string;
}

interface EmittedAsset {
  type: 'asset';
  source: string | Uint8Array;
}

type EmittedFile = EmittedChunk | EmittedAsset;

interface BundleOutput {
  output: EmittedFile[];
}

describe('web device emulation production bundle boundary', () => {
  it('removes the state, emulated managers, and profile catalog from production', async () => {
    const emittedText = (await bundleWebInitializer(false)).map(readEmittedText).join('\n');

    for (const marker of DEVICE_EMULATION_MARKERS) {
      expect(emittedText, marker).not.toContain(marker);
    }
  });

  it('keeps device emulation in a development control build', async () => {
    const emittedText = (await bundleWebInitializer(true)).map(readEmittedText).join('\n');

    for (const marker of DEVICE_EMULATION_MARKERS) {
      expect(emittedText, marker).toContain(marker);
    }
  });
});

async function bundleWebInitializer(isDevelopment: boolean): Promise<EmittedFile[]> {
  // Vite's esbuild bridge expects the Node Uint8Array constructor rather than
  // the separate constructor supplied by Vitest's jsdom realm.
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
      resolve: {
        alias: {
          '@hs-src': resolve(process.cwd(), 'src'),
        },
      },
      build: {
        write: false,
        minify: false,
        rollupOptions: {
          input: WEB_INITIALIZER_ENTRY,
          preserveEntrySignatures: 'strict',
          external(id, importer) {
            if (id === WEB_INITIALIZER_ENTRY) return false;
            // Bundle only the development seam. All unrelated framework
            // imports are external so this remains a focused DCE contract.
            const isRelativeDeviceEmulationDependency = id.startsWith('.') &&
              importer?.includes('/device-emulation/');
            return !id.includes('/device-emulation/') && !isRelativeDeviceEmulationDependency;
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
  if (file.type === 'chunk') return file.code;
  return typeof file.source === 'string'
    ? file.source
    : Buffer.from(file.source).toString('utf8');
}
