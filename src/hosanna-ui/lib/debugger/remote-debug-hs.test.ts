import { describe, expect, it, vi } from 'vitest';
import { getHSTreeData } from './remote-debug-hs';

vi.mock('@hs-generated-reflection/state-types', () => ({ stateTypes: {} }));

describe('Hosanna test hierarchy serialization', () => {
  it('reports effective visibility, bounds, focusability, and safe primitive state', () => {
    const parent = { visible: false, opacity: 1 };
    const view = {
      id: 'playButton',
      _hid: 'internal-1',
      constructor: { name: 'ButtonView' },
      children: [],
      parent,
      visible: true,
      opacity: 1,
      canReceiveFocus: true,
      isFocused: true,
      calculatedX: 0,
      calculatedY: 0,
      calculatedWidth: 0,
      calculatedHeight: 0,
      getBoundsInApp: () => ({ x: 10, y: 20, width: 300, height: 80 }),
      state: {
        loading: false,
        testId: 'primary-play',
        password: 'never-serialize-me',
        accessToken: 'never-serialize-me-either',
        apiKey: 'never-serialize-me-either',
        authorization: 'never-serialize-me-either',
        address: 'never-serialize-me-either',
        firstName: 'never-serialize-me-either',
        code: '123456',
        items: [1, 2, 3],
        nested: { unsafe: true },
      },
    };

    expect(getHSTreeData(view as never)).toMatchObject({
      id: 'playButton',
      visible: false,
      enabled: true,
      canReceiveFocus: true,
      isFocused: true,
      x: 10,
      y: 20,
      width: 300,
      height: 80,
      state: {
        loading: false,
        testId: 'primary-play',
      },
    });
    const state = (getHSTreeData(view as never).state ?? {}) as Record<string, unknown>;
    expect(state).not.toHaveProperty('password');
    expect(state).not.toHaveProperty('accessToken');
    expect(state).not.toHaveProperty('apiKey');
    expect(state).not.toHaveProperty('authorization');
    expect(state).not.toHaveProperty('address');
    expect(state).not.toHaveProperty('firstName');
    expect(state).not.toHaveProperty('code');
    expect(state).not.toHaveProperty('items');
    expect(state).not.toHaveProperty('nested');
  });

  it('reports inactive controls as disabled even when they remain focusable', () => {
    const view = {
      id: 'continueButton',
      _hid: 'button-1',
      constructor: { name: 'ButtonView' },
      children: [],
      visible: true,
      opacity: 1,
      canReceiveFocus: true,
      isFocused: false,
      isActive: false,
      calculatedX: 0,
      calculatedY: 0,
      calculatedWidth: 300,
      calculatedHeight: 80,
      getBoundsInApp: () => ({ x: 0, y: 0, width: 300, height: 80 }),
      state: { isActive: false },
    };

    expect(getHSTreeData(view as never)).toMatchObject({
      enabled: false,
      canReceiveFocus: true,
      state: { isActive: false },
    });
  });

  it.each([false, true])('serializes image readiness with renderer-only URI=%s', rendererOnly => {
    const view = {
      id: 'poster',
      _hid: 'image-1',
      constructor: { name: 'ImageView' },
      children: [],
      visible: true,
      opacity: 1,
      canReceiveFocus: false,
      isFocused: false,
      calculatedX: 0,
      calculatedY: 0,
      calculatedWidth: 384,
      calculatedHeight: 216,
      getBoundsInApp: () => ({ x: 20, y: 30, width: 384, height: 216 }),
      imageUri: rendererOnly ? undefined : 'pkg:/assets/poster.jpg',
      loadStatus: 'ready',
      renderer: {
        uri: 'pkg:/assets/poster.jpg',
        loadStatus: 'ready',
        loadWidth: 384,
        loadHeight: 216,
        bitmapWidth: 1280,
        bitmapHeight: 720,
      },
      state: rendererOnly ? {} : { imageUri: 'pkg:/assets/poster.jpg' },
    };

    expect(getHSTreeData(view as never)).toMatchObject({
      image: {
        uri: 'pkg:/assets/poster.jpg',
        loadStatus: 'ready',
        width: 384,
        height: 216,
        loadWidth: 384,
        loadHeight: 216,
        bitmapWidth: 1280,
        bitmapHeight: 720,
      },
    });
  });

  it('does not report a ShapeView Poster renderer as an image', () => {
    const view = { constructor: { name: 'ShapeView' }, children: [], state: {},
      getBoundsInApp: () => ({ x: 0, y: 0, width: 10, height: 10 }),
      renderer: { uri: 'cachefs:/shape.9.png', loadStatus: 'ready' } };
    expect(getHSTreeData(view as never)).not.toHaveProperty('image');
  });

  it('omits image state when an ImageView has no URI', () => {
    const view = {
      id: 'emptyPoster',
      _hid: 'image-empty',
      constructor: { name: 'ImageView' },
      children: [],
      visible: true,
      opacity: 1,
      canReceiveFocus: false,
      isFocused: false,
      calculatedX: 0,
      calculatedY: 0,
      calculatedWidth: 384,
      calculatedHeight: 216,
      getBoundsInApp: () => ({ x: 0, y: 0, width: 384, height: 216 }),
      imageUri: '   ',
      loadStatus: 'none',
    };

    expect(getHSTreeData(view as never)).not.toHaveProperty('image');
  });
});
