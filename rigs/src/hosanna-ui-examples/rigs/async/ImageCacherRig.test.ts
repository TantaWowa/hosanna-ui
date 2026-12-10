/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';

vi.mock('@hs-generated/hosanna-ui-examples/rigs/async/ImageCacherRig-generated-struct', () => ({
  ImageCacherRigViewStruct: {},
  ImageCacherRig: vi.fn(),
}));

vi.mock('@hs-src/hosanna-ui/lib/images/ImageCachePathUtils', () => ({
  getImageCachePathForItem: vi.fn(({ item }: { item: { id: string } }) => `tmp:/hs-image-cache/image-cacher-rig/${item.id}.jpg`),
}));

vi.mock('../video/cloudflarePlaylistAssets', () => ({
  createCloudflarePlaylistPosterItems: vi.fn(() => [
    { id: 'one', title: 'One', images: { poster: 'https://example.com/one.jpg' } },
    { id: 'two', title: 'Two', images: { poster: 'https://example.com/two.jpg' } },
    { id: 'three', title: 'Three', images: { poster: 'https://example.com/three.jpg' } },
  ]),
}));

import { ImageCacherRigView } from './ImageCacherRig';

function flattenStructs(structs: any[]): any[] {
  const flattened: any[] = [];
  for (const struct of structs) {
    flattened.push(struct);
    if (struct._children) {
      flattened.push(...flattenStructs(struct._children));
    }
  }
  return flattened;
}

describe('ImageCacherRig', () => {
  let configure: ReturnType<typeof vi.fn>;
  let session: {
    dispose: ReturnType<typeof vi.fn>;
    getEntryAt: ReturnType<typeof vi.fn>;
    setIndex: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    session = {
      dispose: vi.fn(),
      getEntryAt: vi.fn(),
      setIndex: vi.fn().mockResolvedValue({ index: 0, requested: [], ready: [], pending: [], failed: [] }),
    };
    configure = vi.fn(() => session);
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
        },
        instancePool: { get: vi.fn((_key: string, ctor: new () => unknown) => new ctor()), release: vi.fn(), getClassDefaults: vi.fn(() => ({})) },
        notificationCenter: { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'imageCacher') {
            return { configure };
          }
          if (key === 'instancePool') {
            return { get: vi.fn((_poolKey: string, ctor: new () => unknown) => new ctor()), release: vi.fn(), getClassDefaults: vi.fn(() => ({})) };
          }
          if (key === 'notificationCenter') {
            return { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() };
          }
          if (key === 'focusManager') {
            return { setFocus: vi.fn(), focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) } };
          }
          return undefined;
        }),
      },
    });
  });

  it('shows wrap mode and passes it to ImageCacher configuration', () => {
    const rig = new ImageCacherRigView() as any;

    rig.configureSession();
    let wrapButton = flattenStructs(rig.getViews()).find((struct) => struct.state?.id === 'imageCacherWrapAroundPreload');

    expect(wrapButton.state.text).toBe('Wrap: On');
    expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({ wrapAroundPreload: true }));

    wrapButton.state.onClick();
    wrapButton = flattenStructs(rig.getViews()).find((struct) => struct.state?.id === 'imageCacherWrapAroundPreload');

    expect(wrapButton.state.text).toBe('Wrap: Off');
    expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({ wrapAroundPreload: false }));
    expect(rig.status).toContain('wrap off');
  });
});
