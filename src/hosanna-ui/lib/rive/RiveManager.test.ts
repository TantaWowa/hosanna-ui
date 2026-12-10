import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { ISGROByteArray, ISGROFileSystem } from '@hs-src/hosanna-bridge-core/brs-api';
import { RiveManager } from './RiveManager';

describe('RiveManager', () => {
  beforeEach(() => {
    new IoCContainer([{ key: 'assetBundleManager', value: { ensureBundle: vi.fn(), clearBundle: vi.fn(), getCachedManifest: vi.fn(), resolve: vi.fn() } }]);
  });
  it('extracts official in-band FileAssetContents directly into CacheFS', async () => {
    const files: Record<string, number[]> = {
      'pkg:/fixture.riv': fixtureWithEmbeddedAsset(),
    };
    const directories: Record<string, boolean> = {};
    const manager = new RiveManager({
      createFileSystem: () =>
        ({
          Exists: (path: string) => files[path] !== undefined || directories[path] === true,
          CreateDirectory: (path: string) => {
            directories[path] = true;
            return true;
          },
        }) as unknown as ISGROFileSystem,
      createByteArray: () => new FakeByteArray(files) as unknown as ISGROByteArray,
    });

    const prepared = await manager.ensureFile({
      fileId: 'fixture',
      filePath: 'pkg:/fixture.riv',
      version: '1',
    });

    const destination = 'cachefs:/hosanna-rive/fixture/1/pixel.png';
    expect(prepared.assetPaths).toMatchObject({
      'asset-99': destination,
      'asset-index-0': destination,
    });
    expect(files[destination]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(prepared.fromCache).toBe(false);
    expect(prepared.compatibility).toMatchObject({
      isSupported: true,
      imageCount: 1,
      imageAssetIndices: [0],
    });
    expect(manager.areAssetsReady(prepared)).toBe(true);
  });

  it('rejects image-backed shapes when their referenced assets are unavailable', async () => {
    const files: Record<string, number[]> = {
      'pkg:/missing-image.riv': fixtureWithMissingImageAsset(),
    };
    const manager = createManager(files);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(
      manager.ensureFile({
        fileId: 'missing-image',
        filePath: 'pkg:/missing-image.riv',
      })
    ).rejects.toThrow(
      'uses image-backed shapes or text, but its required image/font assets are unavailable: poster.png'
    );
    expect(error).toHaveBeenCalledWith(expect.stringContaining('provide externalAssetUrls'));
    error.mockRestore();
  });

  it('rejects unsupported vector paths with baked-shape re-export guidance', async () => {
    const files: Record<string, number[]> = {
      'pkg:/vector-path.riv': fixtureWithUnsupportedVectorPath(),
    };
    const manager = createManager(files);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(
      manager.ensureFile({
        fileId: 'vector-path',
        filePath: 'pkg:/vector-path.riv',
      })
    ).rejects.toThrow('unsupported vector shapes: PointsPath');
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('shapes baked/rasterized as image assets')
    );
    error.mockRestore();
  });

  it('extracts extensionless embedded images and fonts with usable CacheFS extensions', async () => {
    const files: Record<string, number[]> = {
      'pkg:/text-and-image.riv': fixtureWithEmbeddedImageAndFont(),
    };
    const manager = createManager(files);

    const prepared = await manager.ensureFile({
      fileId: 'text-and-image',
      filePath: 'pkg:/text-and-image.riv',
      version: '7.2',
    });

    expect(prepared.assetPaths).toMatchObject({
      'asset-index-0': 'cachefs:/hosanna-rive/text-and-image/7.2/poster.png',
      'asset-index-1': 'cachefs:/hosanna-rive/text-and-image/7.2/Inter.ttf',
    });
    expect(prepared.compatibility).toMatchObject({
      isSupported: true,
      imageAssetIndices: [0],
      fontAssetIndices: [1],
      requiredAssetIndices: [0, 1],
    });
    expect(files['cachefs:/hosanna-rive/text-and-image/7.2/poster.png']).toEqual([
      0x89, 0x50, 0x4e, 0x47,
    ]);
    expect(files['cachefs:/hosanna-rive/text-and-image/7.2/Inter.ttf']).toEqual([
      0x00, 0x01, 0x00, 0x00,
    ]);
    expect(manager.areAssetsReady(prepared)).toBe(true);
  });
});

function createManager(files: Record<string, number[]>): RiveManager {
  const directories: Record<string, boolean> = {};
  return new RiveManager({
    createFileSystem: () =>
      ({
        Exists: (path: string) => files[path] !== undefined || directories[path] === true,
        CreateDirectory: (path: string) => {
          directories[path] = true;
          return true;
        },
      }) as unknown as ISGROFileSystem,
    createByteArray: () => new FakeByteArray(files) as unknown as ISGROByteArray,
  });
}

class FakeByteArray {
  private values: number[] = [];

  constructor(private files: Record<string, number[]>) {}

  Count(): number {
    return this.values.length;
  }

  GetEntry(index: number): number | undefined {
    return this.values[index];
  }

  ReadFile(path: string, start = 0, length = -1): boolean {
    const source = this.files[path];
    if (!source) return false;
    this.values = source.slice(start, length < 0 ? undefined : start + length);
    return true;
  }

  WriteFile(path: string): boolean {
    this.files[path] = [...this.values];
    return true;
  }
}

function fixtureWithEmbeddedAsset(): number[] {
  return [
    0x52, 0x49, 0x56, 0x45,
    ...varUint(7),
    ...varUint(0),
    ...varUint(1),
    ...varUint(0),
    ...object(105, [
      [203, stringValue('pixel.png')],
      [204, varUint(99)],
      [208, floatValue(1)],
      [207, floatValue(1)],
    ]),
    ...object(106, [[212, bytesValue([0x89, 0x50, 0x4e, 0x47])]]),
    ...object(1, [
      [4, stringValue('Artboard')],
      [20, floatValue(10)],
      [21, floatValue(10)],
    ]),
    ...object(100, [[206, varUint(0)]]),
  ];
}

function fixtureWithMissingImageAsset(): number[] {
  return [
    0x52, 0x49, 0x56, 0x45,
    ...varUint(7),
    ...varUint(0),
    ...varUint(1),
    ...varUint(0),
    ...object(105, [
      [203, stringValue('poster.png')],
      [204, varUint(101)],
      [208, floatValue(100)],
      [207, floatValue(100)],
    ]),
    ...object(1, [
      [4, stringValue('Artboard')],
      [20, floatValue(100)],
      [21, floatValue(100)],
    ]),
    ...object(100, [[206, varUint(0)]]),
  ];
}

function fixtureWithUnsupportedVectorPath(): number[] {
  return [
    0x52, 0x49, 0x56, 0x45,
    ...varUint(7),
    ...varUint(0),
    ...varUint(1),
    ...varUint(0),
    ...object(1, [
      [4, stringValue('Artboard')],
      [20, floatValue(100)],
      [21, floatValue(100)],
    ]),
    ...object(3, []),
    ...object(16, [[5, varUint(1)]]),
  ];
}

function fixtureWithEmbeddedImageAndFont(): number[] {
  return [
    0x52, 0x49, 0x56, 0x45,
    ...varUint(7),
    ...varUint(2),
    ...varUint(2),
    ...varUint(0),
    ...object(105, [
      [203, stringValue('poster')],
      [204, varUint(101)],
      [208, floatValue(100)],
      [207, floatValue(100)],
    ]),
    ...object(106, [[212, bytesValue([0x89, 0x50, 0x4e, 0x47])]]),
    ...object(141, [
      [203, stringValue('Inter')],
      [204, varUint(202)],
    ]),
    ...object(106, [[212, bytesValue([0x00, 0x01, 0x00, 0x00])]]),
    ...object(1, [
      [4, stringValue('Artboard')],
      [20, floatValue(100)],
      [21, floatValue(100)],
    ]),
    ...object(100, [
      [5, varUint(0)],
      [206, varUint(0)],
    ]),
    ...object(134, [
      [5, varUint(0)],
      [13, floatValue(10)],
      [14, floatValue(20)],
    ]),
    ...object(137, [
      [5, varUint(2)],
      [274, floatValue(20)],
      [279, varUint(1)],
    ]),
    ...object(135, [
      [5, varUint(2)],
      [272, varUint(3)],
      [268, stringValue('Hello')],
    ]),
  ];
}

function object(typeKey: number, properties: Array<[number, number[]]>): number[] {
  const result = [...varUint(typeKey)];
  for (const [propertyKey, value] of properties) {
    result.push(...varUint(propertyKey), ...value);
  }
  result.push(0);
  return result;
}

function varUint(value: number): number[] {
  const bytes: number[] = [];
  let remaining = value;
  do {
    let byte = remaining % 128;
    remaining = Math.floor(remaining / 128);
    if (remaining > 0) byte |= 0x80;
    bytes.push(byte);
  } while (remaining > 0);
  return bytes;
}

function stringValue(value: string): number[] {
  const bytes = [...Buffer.from(value, 'utf8')];
  return [...varUint(bytes.length), ...bytes];
}

function bytesValue(values: number[]): number[] {
  return [...varUint(values.length), ...values];
}

function floatValue(value: number): number[] {
  const buffer = Buffer.alloc(4);
  buffer.writeFloatLE(value);
  return [...buffer];
}
