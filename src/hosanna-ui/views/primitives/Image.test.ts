/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, beforeAll, vi } from 'vitest';
import { NodePool } from '../../lib/NodePool';
import { ImageView } from './Image';
import { SGImageLoadDisplayMode, SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '../../lib/test-utils';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

describe('ImageView', () => {
  let imageView: ImageView;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: {
          registerControlWithError: vi.fn()
        }
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'viewManager') {
            return {
              registerControlWithError: vi.fn()
            };
          }
          if (key === 'nodePool') {
            return {
              bindPosterUri: (poster: any, uri: string) => { poster.uri = uri; },
              get: vi.fn().mockReturnValue({
                observeField: vi.fn(),
                observeFieldScoped: vi.fn(),
                unobserveFieldScoped: vi.fn(),
                id: 'test-renderer'
              })
            };
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    imageView = new ImageView();
    imageView.setState({
      width: 200,
      height: 150
    });
  });

  describe('constructor and properties', () => {
    it('creates ImageView with default state', () => {
      expect(imageView).toBeInstanceOf(ImageView);
      expect(imageView.color).toBe('#ffffff');
      expect(imageView.imageUri).toBe('');
      expect(imageView.loadingBitmapOpacity).toBe(0);
      expect(imageView.failedBitmapOpacity).toBe(0);
      expect(imageView.loadDisplayMode).toBe(SGImageLoadDisplayMode.LimitSize);
      expect(imageView.loadSync).toBe(false);
      expect(imageView.retryCount).toBe(0);
      expect(imageView.retryDelayMs).toBe(100);
      expect(imageView.retryTimeoutMs).toBe(5000);
      expect(imageView.loadStatus).toBe(SGImageLoadStatus.None);
      expect(imageView.canReceiveFocus).toBe(false);
      expect(imageView.compositeView).toBe(false);
    });

    it('allows state properties to be modified', () => {
      imageView.setState({
        color: '#ff0000',
        imageUri: 'test.jpg',
        loadingBitmapOpacity: 0.5,
        failedBitmapOpacity: 0.8
      });

      expect(imageView.color).toBe('#ff0000');
      expect(imageView.imageUri).toBe('test.jpg');
      expect(imageView.loadingBitmapOpacity).toBe(0.5);
      expect(imageView.failedBitmapOpacity).toBe(0.8);
    });
  });

  describe('view structure', () => {
    it('has correct composite view flag', () => {
      expect(imageView.compositeView).toBe(false);
    });

    it('supports custom loading and error bitmaps', () => {
      imageView.setState({
        loadingBitmapUri: 'loading.png',
        failedBitmapUri: 'error.png'
      });

      expect(imageView.loadingBitmapUri).toBe('loading.png');
      expect(imageView.failedBitmapUri).toBe('error.png');
    });

    it('supports load display mode configuration', () => {
      imageView.setState({
        loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill
      });

      expect(imageView.loadDisplayMode).toBe(SGImageLoadDisplayMode.ScaleToFill);
    });

    it('supports loadSync configuration', () => {
      imageView.setState({ loadSync: true });

      expect(imageView.loadSync).toBe(true);
    });

    it('supports image retry configuration', () => {
      imageView.setState({
        retryCount: 1,
        retryDelayMs: 250,
        retryTimeoutMs: 4000,
      });

      expect(imageView.retryCount).toBe(1);
      expect(imageView.retryDelayMs).toBe(250);
      expect(imageView.retryTimeoutMs).toBe(4000);
    });
  });

  describe('renderer creation', () => {
    it('creates a poster renderer', () => {
      const renderer = (imageView as any).createRenderer();

      expect(renderer).toBeDefined();
      expect(typeof renderer.observeFieldScoped).toBe('function');
    });

    it('observes loadStatus field on renderer', () => {
      const mockRenderer = {
        observeFieldScoped: vi.fn()
      };

      // Mock reserveRenderer to return our mock
      vi.spyOn(imageView as any, 'reserveRenderer').mockReturnValue(mockRenderer);

      (imageView as any).createRenderer();

      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('loadStatus', expect.any(Function));
    });
  });

  it('keeps a retained Image empty when rebound during system suspend', () => {
    const pool = new NodePool();
    const posterStub: any = {
      subtype: () => 'Poster', Keys: () => [], mount: vi.fn(), div: {},
      observeFieldScoped: vi.fn(), update: (s: object) => Object.assign(posterStub, s)
    };
    pool['holder'].createChild = vi.fn().mockReturnValue(posterStub);
    imageView.nodePool = pool;
    imageView.renderer = (imageView as any).createRenderer();
    const url = 'https://example.org/replaced.jpg';
    imageView.setState({ imageUri: url });
    imageView.render({});
    expect(imageView.renderer!.uri).toBe(url);
    posterStub.loadStatus = SGImageLoadStatus.Loading;
    pool.suspendLoadingPosters();
    expect(imageView.renderer!.uri).toBe('');
    imageView.setState({ imageUri: '' });
    imageView.render({});
    expect(imageView.imageUri).toBe('');
    expect(imageView.renderer!.uri).toBe('');
    pool.resumeLoadingPosters();
    expect(imageView.renderer!.uri, 'retained image after resume').toBe('');
  });

  describe('render method', () => {
    it('calls parent render method', () => {
      const superSpy = vi.spyOn(imageView as any, 'render');

      imageView.render({ color: '#ff0000' });

      expect(superSpy).toHaveBeenCalledWith({ color: '#ff0000' });
    });

    it('updates renderer properties when renderer exists', () => {
      const mockRenderer = {
        _hid: 'image-retry-test-poster',
        blendColor: '',
        loadingBitmapOpacity: 0,
        loadingBitmapUri: '',
        failedBitmapOpacity: 0,
        failedBitmapUri: '',
        loadDisplayMode: SGImageLoadDisplayMode.LimitSize,
        loadSync: false,
        loadHeight: 0,
        loadWidth: 0,
        uri: '',
        mount: vi.fn(),
        div: {},
        boundView: null,
        update: vi.fn()
      };

      imageView.renderer = mockRenderer as any;

      imageView.setState({
        color: '#00ff00',
        imageUri: 'test.jpg',
        loadingBitmapOpacity: 0.7,
        failedBitmapOpacity: 0.3,
        loadingBitmapUri: 'loading.png',
        failedBitmapUri: 'error.png',
        loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
        loadSync: true
      });

      imageView.render({});

      expect(mockRenderer.blendColor).toBe('#00ff00');
      expect(mockRenderer.uri).toBe('test.jpg');
      expect(mockRenderer.loadingBitmapOpacity).toBe(0.7);
      expect(mockRenderer.failedBitmapOpacity).toBe(0.3);
      expect(mockRenderer.loadingBitmapUri).toBe('loading.png');
      expect(mockRenderer.failedBitmapUri).toBe('error.png');
      expect(mockRenderer.loadDisplayMode).toBe(SGImageLoadDisplayMode.ScaleToFill);
      expect(mockRenderer.loadSync).toBe(true);
      expect(mockRenderer.loadWidth).toBe(200);
      expect(mockRenderer.loadHeight).toBe(150);
    });

    it('handles missing renderer gracefully', () => {
      imageView.renderer = undefined;

      // Should not throw when renderer is undefined
      expect(() => {
        imageView.render({ color: '#ff0000' });
      }).not.toThrow();
    });

    it('attaches image retry observer when retryCount is enabled', () => {
      const mockRenderer = {
        _hid: 'image-retry-observer-poster',
        blendColor: '',
        loadingBitmapOpacity: 0,
        loadingBitmapUri: '',
        failedBitmapOpacity: 0,
        failedBitmapUri: '',
        loadDisplayMode: SGImageLoadDisplayMode.LimitSize,
        loadSync: false,
        loadHeight: 0,
        loadWidth: 0,
        uri: '',
        loadStatus: SGImageLoadStatus.None,
        observeField: vi.fn(),
        mount: vi.fn(),
        update: vi.fn(),
      };
      imageView.renderer = mockRenderer as any;

      imageView.setState({
        imageUri: 'tmp:/poster.jpg',
        retryCount: 1,
        retryDelayMs: 100,
      });
      imageView.render({});

      expect(mockRenderer.observeField).toHaveBeenCalledWith('loadStatus', expect.any(Function));
    });
  });

  describe('load status handling', () => {
    it('updates load status when event handler is provided', () => {
      const mockHandler = vi.fn();
      imageView.setState({ onLoadStatusChange: mockHandler });

      const mockEvent = {
        getData: () => SGImageLoadStatus.Ready
      };

      // Access private method through any cast for testing
      (imageView as any).onLoadStatus(mockEvent);

      expect(imageView.loadStatus).toBe(SGImageLoadStatus.Ready);
      expect(mockHandler).toHaveBeenCalledWith({
        type: 'loadStatusChange',
        status: SGImageLoadStatus.Ready,
        view: imageView
      });
    });

    it('handles missing event handler gracefully', () => {
      const mockEvent = {
        getData: () => SGImageLoadStatus.Failed
      };

      // Should not throw when handler is undefined
      expect(() => {
        (imageView as any).onLoadStatus(mockEvent);
      }).not.toThrow();

      expect(imageView.loadStatus).toBe(SGImageLoadStatus.Failed);
    });

    it('handles different load statuses', () => {
      const mockHandler = vi.fn();
      imageView.setState({ onLoadStatusChange: mockHandler });

      const statuses = [
        SGImageLoadStatus.None,
        SGImageLoadStatus.Loading,
        SGImageLoadStatus.Ready,
        SGImageLoadStatus.Failed
      ];

      statuses.forEach(status => {
        const mockEvent = { getData: () => status };
        (imageView as any).onLoadStatus(mockEvent);

        expect(imageView.loadStatus).toBe(status);
        expect(mockHandler).toHaveBeenCalledWith({
          type: 'loadStatusChange',
          status,
          view: imageView
        });
      });
    });
  });

  describe('animation properties', () => {
    it('returns color animation bindings', () => {
      const mockRenderer = {
        blendColor: '#ffffff',
        mount: vi.fn(),
        div: {},
        boundView: null
      };
      imageView.renderer = mockRenderer as any;

      const result = imageView.getAnimationPropsForStateProperty('color');

      expect(result).toBeDefined();
      expect(result).toHaveLength(1);
      expect(result![0].renderer).toBe(mockRenderer);
      expect(result![0].field).toBe('blendColor');
    });

    it('delegates to parent for unknown properties', () => {
      const result = imageView.getAnimationPropsForStateProperty('unknownProperty');

      expect(result).toBeDefined();
    });
  });

  describe('renderer cleanup', () => {
    it('unobserves loadStatus and clears poster URIs before nodePool.release', () => {
      const order: string[] = [];
      const mockRenderer = {
        uri: 'https://cdn.example/poster.jpg',
        loadingBitmapUri: 'pkg:/loading.png',
        failedBitmapUri: 'pkg:/failed.png',
        unobserveFieldScoped: vi.fn((field: string) => {
          order.push(`unobserve:${field}`);
        }),
        mount: vi.fn(),
        unmount: vi.fn(),
        div: {},
        boundView: null
      };
      const release = vi.fn(() => order.push('pool:release'));
      (imageView as any).nodePool = { ...((imageView as any).nodePool || {}), release };
      imageView.renderer = mockRenderer as any;

      (imageView as any).releaseRenderer();

      expect(mockRenderer.unobserveFieldScoped).toHaveBeenCalledWith('loadStatus');
      expect(mockRenderer.uri).toBe('');
      expect(mockRenderer.loadingBitmapUri).toBe('');
      expect(mockRenderer.failedBitmapUri).toBe('');
      expect(release).toHaveBeenCalledWith(mockRenderer);
      const unobserveIdx = order.findIndex((s) => s.startsWith('unobserve'));
      const poolIdx = order.indexOf('pool:release');
      expect(unobserveIdx).toBeGreaterThanOrEqual(0);
      expect(poolIdx).toBeGreaterThan(unobserveIdx);
    });

    it('handles missing renderer gracefully during cleanup', () => {
      imageView.renderer = undefined;

      expect(() => {
        (imageView as any).releaseRenderer();
      }).not.toThrow();
    });
  });

  describe('edge cases', () => {
    it('handles empty image URI', () => {
      imageView.setState({ imageUri: '' });

      expect(imageView.imageUri).toBe('');
    });

    it('handles undefined onLoadStatusChange handler', () => {
      expect(imageView.onLoadStatusChange).toBeUndefined();

      // Should not throw when accessing undefined handler
      expect(() => {
        imageView.setState({ onLoadStatusChange: undefined });
      }).not.toThrow();
    });

    it('handles zero opacity values', () => {
      imageView.setState({
        loadingBitmapOpacity: 0,
        failedBitmapOpacity: 0
      });

      expect(imageView.loadingBitmapOpacity).toBe(0);
      expect(imageView.failedBitmapOpacity).toBe(0);
    });

    it('handles extreme opacity values', () => {
      imageView.setState({
        loadingBitmapOpacity: 1,
        failedBitmapOpacity: 1
      });

      expect(imageView.loadingBitmapOpacity).toBe(1);
      expect(imageView.failedBitmapOpacity).toBe(1);
    });

    it('handles missing renderer during property updates', () => {
      imageView.renderer = undefined;

      // Should not throw when trying to update renderer properties
      expect(() => {
        imageView.render({ color: '#ff0000' });
      }).not.toThrow();
    });

    it('handles different load display modes', () => {
      const modes = [
        SGImageLoadDisplayMode.LimitSize,
        SGImageLoadDisplayMode.ScaleToFill,
        SGImageLoadDisplayMode.ScaleToFit
      ];

      modes.forEach(mode => {
        imageView.setState({ loadDisplayMode: mode });
        expect(imageView.loadDisplayMode).toBe(mode);
      });
    });
  });
});
