/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi, describe, it, expect, beforeEach, beforeAll } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({ PlatformTaskAppInitializer: {}, default: {} }));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-src/hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { prepareUITestEnv } from '../../lib/test-utils';
import { ViewManager } from '../../lib/ViewManager';
import { NativeVoiceTextEditBoxView } from './NativeVoiceTextEditBox';

function makeMockRenderer() {
  const observers: Record<string, (event: { getData: () => unknown }) => void> = {};
  const mock: any = {
    id: '',
    text: '',
    cursorPosition: 0,
    voiceEnabled: true,
    voiceEntryType: 'generic',
    voiceInputRegexFilter: '',
    voiceToolTipWidth: 321,
    width: 400,
    height: 50,
    hintText: '',
    secureMode: false,
    backgroundUri: undefined as string | undefined,
    boundView: undefined as any,
    translation: [0, 0] as [number, number],
    div: undefined as any,
    mount: vi.fn(),
    unmount: vi.fn(),
    setFocus: vi.fn(),
    update: vi.fn(function (this: any, fields: Record<string, unknown>) {
      if (fields && typeof fields === 'object') {
        if ('text' in fields && fields.text !== undefined) this.text = fields.text;
        if ('cursorPosition' in fields && fields.cursorPosition !== undefined) this.cursorPosition = fields.cursorPosition;
        const textCb = this._observers['text'];
        if ('text' in fields && textCb) textCb({ getData: () => this.text });
      }
    }),
    observeFieldScoped: vi.fn((field: string, callback: (e: { getData: () => unknown }) => void) => {
      observers[field] = callback;
    }),
    unobserveFieldScoped: vi.fn((field: string) => {
      delete observers[field];
    }),
    _observers: observers,
    _emit(field: string, data: unknown) {
      const cb = observers[field];
      if (cb) cb({ getData: () => data });
    },
  };
  return mock;
}

describe('NativeVoiceTextEditBoxView', () => {
  let mockRenderer: ReturnType<typeof makeMockRenderer>;
  let setNativeFocusMock: ReturnType<typeof vi.fn>;
  let nodePoolGetMock: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    setNativeFocusMock = vi.fn();
    mockRenderer = makeMockRenderer();
    nodePoolGetMock = vi.fn().mockReturnValue(mockRenderer);
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        nodePool: { get: nodePoolGetMock, release: vi.fn() },
        focusManager: { setFocus: vi.fn(), setNativeFocus: setNativeFocusMock, focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) } },
        viewBuilder: {} as any,
        instancePool: {} as any,
        appConfig: {} as any,
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          const c = (global as any).__hs_global?.__hs_container;
          return c?.[key];
        }),
      },
    });
    (global as any).confirm = vi.fn().mockReturnValue(true);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockRenderer = makeMockRenderer();
    nodePoolGetMock.mockReturnValue(mockRenderer);
  });

  describe('defaults', () => {
    it('should have expected default state', () => {
      const view = new NativeVoiceTextEditBoxView();
      expect(view.voiceEnabled).toBe(true);
      expect(view.voiceEntryType).toBe('generic');
      expect(view.voiceToolTipWidth).toBe(321);
      expect(view.width).toBe(400);
      expect(view.height).toBe(50);
      expect(view.canReceiveFocus).toBe(true);
      expect(view.canReceiveNativeFocus).toBe(true);
    });
  });

  describe('createRenderer', () => {
    it('should reserve VoiceTextEditBox and register observers for isDictating, text, cursorPosition', () => {
      const view = new NativeVoiceTextEditBoxView();
      (view as any).applyInitialState({});
      const renderer = (view as any).createRenderer();
      expect(nodePoolGetMock).toHaveBeenCalledWith('VoiceTextEditBox');
      expect(renderer.observeFieldScoped).toHaveBeenCalledWith('isDictating', expect.any(Function));
      expect(renderer.observeFieldScoped).toHaveBeenCalledWith('text', expect.any(Function));
      expect(renderer.observeFieldScoped).toHaveBeenCalledWith('cursorPosition', expect.any(Function));
    });
  });

  describe('onMount', () => {
    it('should sync view state to renderer and call setNativeFocus', () => {
      const view = new NativeVoiceTextEditBoxView();
      view.voiceEnabled = true;
      view.voiceEntryType = 'email';
      view.voiceInputRegexFilter = '[0-9]';
      view.voiceToolTipWidth = 200;
      view.width = 500;
      view.text = 'hello';
      view.hintText = 'Hint';
      view.maxTextLength = 180;
      view.secureMode = true;
      view.cursorPosition = 2;
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = (view as any)._renderer;
      view.onMount({} as any, 0);
      const r = mockRenderer;
      expect(r.voiceEnabled).toBe(true);
      expect(r.voiceEntryType).toBe('email');
      expect(r.voiceInputRegexFilter).toBe('[0-9]');
      expect(r.voiceToolTipWidth).toBe(200);
      expect(r.width).toBe(500);
      expect(r.text).toBe('hello');
      expect(r.hintText).toBe('Hint');
      expect(r.maxTextLength).toBe(180);
      expect(r.secureMode).toBe(true);
      expect(r.cursorPosition).toBe(2);
      expect(setNativeFocusMock).toHaveBeenCalledWith(mockRenderer);
      expect(setNativeFocusMock).toHaveBeenLastCalledWith(undefined);
    });
  });

  describe('render', () => {
    it('should set renderer cursorPosition when changes.text is provided and cursorPosition is set', () => {
      const view = new NativeVoiceTextEditBoxView();
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      (view as any).previousText = '';
      mockRenderer.text = 'ab';
      view.cursorPosition = 2;
      view.render({ text: 'ab' });
      expect(mockRenderer.cursorPosition).toBe(2);
    });

    it('should update renderer maxTextLength when it changes', () => {
      const view = new NativeVoiceTextEditBoxView();
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      view.maxTextLength = 180;
      view.render({ maxTextLength: 180 });
      expect(mockRenderer.maxTextLength).toBe(180);
    });
  });

  describe('observer callbacks (handleTextChange)', () => {
    it('should update text and cursorPosition and call onTextChange when renderer text observer fires', () => {
      const view = new NativeVoiceTextEditBoxView();
      const onTextChange = vi.fn();
      view.onTextChange = onTextChange;
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      (view as any).previousText = '';
      view.placeholderText = '';
      const textCallback = (mockRenderer.observeFieldScoped as any).mock.calls.find((c: any[]) => c[0] === 'text')?.[1];
      expect(textCallback).toBeDefined();
      textCallback({ getData: () => 'new text' });
      expect(view.text).toBe('new text');
      expect(view.cursorPosition).toBe(8);
      expect(onTextChange).toHaveBeenCalledWith(expect.objectContaining({ type: 'textChange', text: 'new text', view }));
    });

    it('should strip placeholder prefix from new text in handleTextChange', () => {
      const view = new NativeVoiceTextEditBoxView();
      view.placeholderText = 'Placeholder: ';
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      (view as any).previousText = '';
      const textCallback = (mockRenderer.observeFieldScoped as any).mock.calls.find((c: any[]) => c[0] === 'text')?.[1];
      textCallback({ getData: () => 'Placeholder: actual' });
      expect(view.text).toBe('actual');
    });

    it('should call onTextChange exactly once when render is called with a text change', () => {
      const view = new NativeVoiceTextEditBoxView();
      const onTextChange = vi.fn();
      view.onTextChange = onTextChange;
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      view.placeholderText = '';
      mockRenderer.text = '';
      view.render({ text: 'new text' });
      expect(onTextChange).toHaveBeenCalledTimes(1);
      expect(onTextChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'textChange', text: 'new text', view }),
      );
    });
  });

  describe('observer callbacks (onDictatingStateChange)', () => {
    it('should call onDictatingChange when isDictating observer fires', () => {
      const view = new NativeVoiceTextEditBoxView();
      const onDictatingChange = vi.fn();
      view.onDictatingChange = onDictatingChange;
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      const dictatingCallback = (mockRenderer.observeFieldScoped as any).mock.calls.find((c: any[]) => c[0] === 'isDictating')?.[1];
      expect(dictatingCallback).toBeDefined();
      dictatingCallback({ getData: () => true });
      expect(onDictatingChange).toHaveBeenCalledWith(expect.objectContaining({ type: 'dictatingStateChange', isDictating: true, view }));
    });
  });

  describe('observer callbacks (onCursorPositionChange)', () => {
    it('should update cursorPosition when cursorPosition observer fires', () => {
      const view = new NativeVoiceTextEditBoxView();
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      const cursorCallback = (mockRenderer.observeFieldScoped as any).mock.calls.find((c: any[]) => c[0] === 'cursorPosition')?.[1];
      cursorCallback({ getData: () => 5 });
      expect(view.cursorPosition).toBe(5);
    });
  });

  describe('onFocus / onBlur', () => {
    it('onFocus should call setNativeFocus with renderer', () => {
      const view = new NativeVoiceTextEditBoxView();
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      view.onFocus();
      expect(setNativeFocusMock).toHaveBeenCalledWith(mockRenderer);
    });

    it('onBlur should call setNativeFocus with undefined', () => {
      const view = new NativeVoiceTextEditBoxView();
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      view.onBlur();
      expect(setNativeFocusMock).toHaveBeenCalledWith(undefined);
    });
  });

  describe('releaseRenderer', () => {
    it('should unobserve before nodePool.release', () => {
      const view = new NativeVoiceTextEditBoxView();
      (view as any).applyInitialState({});
      (view as any).createRenderer();
      view.renderer = mockRenderer as any;
      const order: string[] = [];
      (mockRenderer.unobserveFieldScoped as any).mockImplementation((field: string) => order.push(`unobserve:${field}`));
      vi.spyOn((view as any).nodePool, 'release').mockImplementation(() => order.push('pool:release'));
      (view as any).releaseRenderer();
      expect(mockRenderer.unobserveFieldScoped).toHaveBeenCalledWith('isDictating');
      expect(mockRenderer.unobserveFieldScoped).toHaveBeenCalledWith('text');
      expect(mockRenderer.unobserveFieldScoped).toHaveBeenCalledWith('cursorPosition');
      const poolIdx = order.indexOf('pool:release');
      expect(poolIdx).toBeGreaterThan(0);
      expect(order.slice(0, poolIdx).every((s) => s.startsWith('unobserve:'))).toBe(true);
    });
  });
});
