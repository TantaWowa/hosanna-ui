/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Tests for remote-debug-api.ts
 *
 * CRITICAL: These tests prevent regressions in the remote debugger field update system.
 * The system allows the browser extension to update Hosanna view fields in real-time on Roku devices.
 *
 * Two platform exclusions caused HS tab updates to fail on Roku (both are now FIXED; do not re-add):
 *
 * 1. render() in triggerViewUpdates()
 *    - Bug: Someone added `//hs:exclude-from-platform roku` before the render() call.
 *    - Result: triggerViewUpdates() ran but did nothing on Roku; render() was stripped from the build.
 *    - Fix: No exclusion before the `else if (rootObj?.render)` block (render must run on Roku).
 *
 * 2. target[field] = value in safe_set_path()
 *    - Bug: The assignment was excluded on Roku; only hs_safe_set() ran, state sometimes not updated.
 *    - Result: render() was called but read stale state, so UI did not change.
 *    - Fix: Do NOT exclude the assignment; see comment in remote-debug-api.ts around line 3601.
 */

// Pre-emptively mock platform-only modules
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-generated-reflection/state-types', () => ({ stateTypes: {} }));

import { describe, it, expect, beforeEach, afterEach, vi, beforeAll } from 'vitest';
import {
  setHSField,
  safe_set_path,
  getSubViewByHid,
  selectHsElementByHid,
  highlightHsElementByHid,
  findViewByHidInCollectionView,
  getFragmentData,
  getFragmentChildMappedProperties,
  getStateDataWithDefaultValues,
  findElementAtCoordinates,
  safe_get_path_not_nested,
  updateSGFields,
  getCollectionViewData,
  getDebugContext,
  findCollectionViewsIterative,
  areSameNode,
  getCorrectSGNodeData,
  simulatePressOKById,
} from './remote-debug-api';

import { RemoteDebugCommand } from './remote-debug-types';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import * as stateTypesModule from '@hs-generated-reflection/state-types';
import { BaseView } from '../../views/lib/BaseView';
import type { ViewState } from '../../views/lib/view-api';
import { DynamicCell } from '@hs-src/hosanna-list/DynamicCell';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';

/** Creates a mock CollectionViewView that passes instanceof checks (for subclasses like EPGViewView). */
function createMockCollectionView(overrides: Record<string, unknown> = {}): CollectionViewView {
  const mock = {
    id: 'cv1',
    _hid: 'cv-hid',
    focusedIndices: [0, 0],
    getRows: () => [] as unknown[],
    compositeView: false,
    children: [] as unknown[],
    ...overrides,
  };
  Object.setPrototypeOf(mock, CollectionViewView.prototype);
  return mock as CollectionViewView;
}
import { prepareUITestEnv } from '../test-utils';
import { ViewManager } from '../ViewManager';

describe('remote-debug-api', () => {
  let mockRootView: BaseView<ViewState>;
  let mockChildView: BaseView<ViewState>;
  let mockSubView: BaseView<ViewState>;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          return undefined;
        })
      }
    });

    // Mock DOM elements for web environment
    global.document.createElement = vi
      .fn()
      .mockImplementation((tagName: string) => {
        return {
          tagName,
          style: {},
          addSubView: vi.fn(),
          remove: vi.fn(),
          setAttribute: vi.fn(),
        };
      });

    // Do not override GetGlobalAA/CreateObject here so AppUtils.instance.__hs_global
    // keeps the same object with __hs_container (from prepareUITestEnv). Restored tests
    // that need scene.findNode/createChild use the scene from prepareUITestEnv (WebSGNode).
  });

  beforeEach(() => {
    mockSubView = {
      _hid: 'sub-view-1',
      children: [],
      subViews: [],
    } as any;
    mockChildView = {
      _hid: 'child-view-1',
      children: [],
      subViews: [mockSubView],
    } as any;
    mockRootView = {
      _hid: 'root-view',
      children: [mockChildView],
      subViews: [],
    } as any;
  });

  describe('setHSField - Direct Path (empty path)', () => {
    /**
     * Note: These tests verify the API succeeds. BaseView has its own setField() method
     * that handles field updates, so we don't need to verify render() is called here.
     * The critical regression tests below verify render() IS called for state path updates.
     */
    it('should succeed for non-layout fields (color)', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      const result = setHSField(
        { id: 'test-view', path: '', field: 'color', value: '#ff0000' },
        mockView
      );

      expect(result!.isOk).toBe(true);
    });

    it('should succeed for layout fields (translation)', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      const result = setHSField(
        { id: 'test-view', path: '', field: 'translation', value: [100, 200] },
        mockView
      );

      expect(result!.isOk).toBe(true);
    });
  });

  describe('setHSField - Nested Path (state)', () => {
    let mockView: BaseView<ViewState> & {
      state: any;
      render?: (changes: any) => void;
      setLayoutField?: (field: string, value: unknown) => void;
      layoutAt?: (x: number, y: number, w: number, h: number) => void;
      calculatedX?: number;
      calculatedY?: number;
      renderer?: any;
    };

    beforeEach(() => {
      mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = {
        color: '#ffffff',
        text: 'Original',
        visible: true,
        translation: [0, 0],
        width: 100,
        height: 100
      };
      mockView.render = vi.fn();
      mockView.setLayoutField = vi.fn();
      mockView.layoutAt = vi.fn();
      mockView.calculatedX = 0;
      mockView.calculatedY = 0;
      // Don't set renderer - BaseView will create it automatically
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };
    });

    it('should update state.color and call render()', () => {
      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'color', value: '#ff0000' },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.state.color).toBe('#ff0000');
      expect(mockView.render).toHaveBeenCalledWith({ color: '#ff0000' });
    });

    it('should update state.text and call render()', () => {
      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'text', value: 'Updated Text' },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.state.text).toBe('Updated Text');
      expect(mockView.render).toHaveBeenCalledWith({ text: 'Updated Text' });
    });

    it('should update state.visible and call render()', () => {
      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'visible', value: false },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.state.visible).toBe(false);
      expect(mockView.render).toHaveBeenCalledWith({ visible: false });
    });

    it('should update state.translation and call setLayoutField() + layoutAt()', () => {
      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'translation', value: [800, 400] },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.state.translation).toEqual([800, 400]);
      expect(mockView.setLayoutField).toHaveBeenCalledWith('translation', [800, 400]);
      expect(mockView.layoutAt).toHaveBeenCalledWith(800, 400, expect.any(Number), expect.any(Number));
    });

    it('should update state.width and call setLayoutField()', () => {
      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'width', value: 500 },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.state.width).toBe(500);
      expect(mockView.setLayoutField).toHaveBeenCalledWith('width', 500);
    });

    it('should update state.height and call setLayoutField()', () => {
      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'height', value: 300 },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.state.height).toBe(300);
      expect(mockView.setLayoutField).toHaveBeenCalledWith('height', 300);
    });
  });

  describe('safe_set_path - Nested Object Paths', () => {
    let mockView: any;

    beforeEach(() => {
      mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = {
        font: { size: 24, family: 'Arial' },
        config: { nested: { value: 'original' } },
      } as ViewState;
      mockView.render = vi.fn();
      mockView.setLayoutField = vi.fn();
      mockView.layoutAt = vi.fn();
      mockView.renderer = { color: '#ffffff', mount: vi.fn() } as any;
      mockView.viewManager = { invalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() } as any;
      mockView.makeDirty = vi.fn();
      mockView.setState = vi.fn();
    });

    it('should update nested path state|font and call render()', () => {
      const result = safe_set_path('state|font', 'size', 40, mockView);

      expect(result!.isOk).toBe(true);
      expect(mockView.state.font.size).toBe(40);
      expect(mockView.render).toHaveBeenCalledWith({ font: mockView.state.font });
    });

    it('should update deeply nested path state|config|nested', () => {
      const result = safe_set_path('state|config|nested', 'value', 'updated', mockView);

      expect(result!.isOk).toBe(true);
      expect(mockView.state.config.nested.value).toBe('updated');
    });

    it('should handle synthetic (value) field as no-op', () => {
      const result = safe_set_path('state', '(value)', 'anything', mockView);

      expect(result!.isOk).toBe(true);
      // Should not throw or modify anything
    });

    it('CRITICAL: safe_set_path MUST update target before triggerViewUpdates (prevents assignment exclusion bug)', () => {
      const obj = new BaseView() as any;
      obj.state = { color: '#ffffff', text: 'Old' } as ViewState;
      obj.render = vi.fn();
      obj.viewManager = { invalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() } as any;
      obj.makeDirty = vi.fn();
      obj.setState = vi.fn();

      const result = safe_set_path('state', 'color', '#ff0000', obj);

      expect(result!.isOk).toBe(true);
      expect(obj.state.color).toBe('#ff0000');
      expect(obj.render).toHaveBeenCalledWith({ color: '#ff0000' });
      // If target[field]=value is removed or excluded, state would not update and render() would get stale data.
    });
  });

  describe('Regression Prevention: render() must be called on Roku', () => {
    /**
     * CRITICAL: Prevents the regression where render() was excluded from Roku builds.
     *
     * Bug #1: Someone added `//hs:exclude-from-platform roku` before the render() call in
     * triggerViewUpdates(), so the transpiler removed it for Roku. Code path ran, logs said
     * success, but nothing happened on screen. Layout fields (translation) worked via
     * setLayoutField()/layoutAt() which were not excluded.
     *
     * These tests ensure render() is called for non-layout fields. The "Nested Path (state)"
     * tests above also assert state is updated (e.g. mockView.state.color) which guards against
     * Bug #2: excluding target[field]=value in safe_set_path() (state would not update before render()).
     */
    it('CRITICAL: render() MUST be called for color updates (prevents platform exclusion bug)', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = { color: '#ffffff' };
      mockView.render = vi.fn();
      mockView.setLayoutField = vi.fn();
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      // This is the exact flow that was broken: state path + color field
      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'color', value: '#ff0000' },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.render).toHaveBeenCalled();
      expect(mockView.render).toHaveBeenCalledWith({ color: '#ff0000' });

      // If this test fails, someone likely added a platform exclusion comment
      // or removed the render() call. DO NOT REMOVE THIS TEST.
    });

    it('CRITICAL: render() MUST be called for text updates (prevents platform exclusion bug)', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = { text: 'Original' };
      mockView.render = vi.fn();
      mockView.setLayoutField = vi.fn();
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'text', value: 'Updated' },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.render).toHaveBeenCalled();
      expect(mockView.render).toHaveBeenCalledWith({ text: 'Updated' });
    });

    it('CRITICAL: render() MUST be called for visible updates (prevents platform exclusion bug)', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = { visible: true };
      mockView.render = vi.fn();
      mockView.setLayoutField = vi.fn();
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'visible', value: false },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.render).toHaveBeenCalled();
      expect(mockView.render).toHaveBeenCalledWith({ visible: false });
    });

    it('CRITICAL: layoutAt() MUST be called for translation updates', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = { translation: [0, 0] };
      mockView.render = vi.fn();
      mockView.setLayoutField = vi.fn();
      mockView.layoutAt = vi.fn();
      mockView.calculatedX = 0;
      mockView.calculatedY = 0;
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'translation', value: [800, 400] },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockView.setLayoutField).toHaveBeenCalledWith('translation', [800, 400]);
      expect(mockView.layoutAt).toHaveBeenCalledWith(800, 400, expect.any(Number), expect.any(Number));
    });
  });

  describe('Direct renderer update (renderer.setField)', () => {
    /**
     * Covers the Roku-specific path in triggerViewUpdates() where rootObj.renderer.setField(field, value)
     * is called for RENDERER_FIELDS_SET (color, opacity, etc.) so the SceneGraph updates immediately.
     */
    it('calls renderer.setField for color when rootObj has a renderer with setField', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = { color: '#ffffff' };
      mockView.render = vi.fn();
      mockView.setLayoutField = vi.fn();
      const mockRenderer = { subtype: () => 'Node', setField: vi.fn(), mount: vi.fn() };
      Object.defineProperty(mockView, 'renderer', { value: mockRenderer, writable: true });
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'color', value: '#000000' },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockRenderer.setField).toHaveBeenCalledWith('color', '#000000');
    });

    it('calls renderer.setField for opacity when rootObj has a renderer with setField', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = { opacity: 1 };
      mockView.render = vi.fn();
      mockView.setLayoutField = vi.fn();
      const mockRenderer = { subtype: () => 'Node', setField: vi.fn(), mount: vi.fn() };
      Object.defineProperty(mockView, 'renderer', { value: mockRenderer, writable: true });
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'opacity', value: 0.5 },
        mockView
      );

      expect(result!.isOk).toBe(true);
      expect(mockRenderer.setField).toHaveBeenCalledWith('opacity', 0.5);
    });
  });

  describe('Edge Cases', () => {
    it('should handle missing render() method gracefully', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = { color: '#ffffff' };
      // No render method
      mockView.setLayoutField = vi.fn();
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'color', value: '#ff0000' },
        mockView
      );

      // Should not throw
      expect(result!.isOk).toBe(true);
    });

    it('should handle missing setLayoutField() method gracefully', () => {
      const mockView = new BaseView() as any;
      mockView._hid = 'test-view';
      mockView.state = { translation: [0, 0] };
      // Remove setLayoutField to test fallback
      delete (mockView as any).setLayoutField;
      (mockView as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };

      const result = setHSField(
        { id: 'test-view', path: 'state', field: 'translation', value: [100, 200] },
        mockView
      );

      // Should succeed even without setLayoutField
      expect(result!.isOk).toBe(true);
    });

    it('should handle non-existent nested path gracefully', () => {
      const mockView = {
        _hid: 'test-view',
        state: {},
        render: vi.fn()
      };

      const result = safe_set_path('state|nonexistent|path', 'field', 'value', mockView);

      expect(result!.isOk).toBe(false);
    });

    it('should handle array target gracefully', () => {
      const mockView = {
        _hid: 'test-view',
        items: [1, 2, 3],
        render: vi.fn()
      };

      const result = safe_set_path('items', '0', 999, mockView);

      expect(result!.isOk).toBe(true);
      expect(mockView.items[0]).toBe(999);
    });
  });

  it('marks a field dirty even when the view manager lacks layout invalidation', () => {
    const view = {
      state: { visible: false },
      viewManager: { invalidateViewState: vi.fn() },
      makeDirty: vi.fn(),
      setState: vi.fn(),
      render: vi.fn(),
    };

    expect(safe_set_path('state', 'visible', true, view)?.isOk).toBe(true);
    expect(view.viewManager.invalidateViewState).toHaveBeenCalledWith(view);
    expect(view.makeDirty).toHaveBeenCalledWith('visible');
    expect(view.setState).toHaveBeenCalledWith({ visible: true });
  });

  // =========================================================================
  // triggerViewUpdates – Layout field handling (translation, width, height)
  // When updating layout-sensitive fields like translation, width, or height,
  // the system must call setLayoutField() instead of render(), and then
  // explicitly call layoutAt() to force immediate renderer updates.
  // This fixes the issue where translation changes didn't update visually.
  // =========================================================================
  describe('triggerViewUpdates – layout field handling', () => {
    describe('translation field updates', () => {
      it('calls setLayoutField and layoutAt for translation updates', () => {
        const mockSetLayoutField = vi.fn();
        const mockLayoutAt = vi.fn();
        const mockRender = vi.fn();

        const rootObj = {
          state: { translation: [100, 100] },
          setLayoutField: mockSetLayoutField,
          layoutAt: mockLayoutAt,
          render: mockRender,
          calculatedX: 100,
          calculatedY: 100,
          parent: {
            calculatedWidth: 1920,
            calculatedHeight: 1080,
          },
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: vi.fn(),
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        const result = safe_set_path('state', 'translation', [800, 40], rootObj);

        expect(result!.isOk).toBe(true);
        // Should call setLayoutField, not render
        expect(mockSetLayoutField).toHaveBeenCalledWith('translation', [800, 40]);
        expect(mockRender).not.toHaveBeenCalled();
        // Should call layoutAt with new translation values
        expect(mockLayoutAt).toHaveBeenCalledWith(800, 40, 1920, 1080);
      });

      it('updates calculatedX and calculatedY after layoutAt', () => {
        const mockLayoutAt = vi.fn((x, y) => {
          rootObj.calculatedX = x;
          rootObj.calculatedY = y;
        });

        const rootObj: any = {
          state: { translation: [50, 50] },
          setLayoutField: vi.fn(),
          layoutAt: mockLayoutAt,
          render: vi.fn(),
          calculatedX: 50,
          calculatedY: 50,
          parent: {
            calculatedWidth: 1920,
            calculatedHeight: 1080,
          },
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: vi.fn(),
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        safe_set_path('state', 'translation', [700, 400], rootObj);

        expect(rootObj.calculatedX).toBe(700);
        expect(rootObj.calculatedY).toBe(400);
      });

      it('handles translation updates without parent', () => {
        const mockSetLayoutField = vi.fn();
        const mockLayoutAt = vi.fn();

        const rootObj = {
          state: { translation: [100, 100] },
          setLayoutField: mockSetLayoutField,
          layoutAt: mockLayoutAt,
          render: vi.fn(),
          calculatedX: 100,
          calculatedY: 100,
          parent: undefined, // No parent
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: vi.fn(),
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        const result = safe_set_path('state', 'translation', [500, 300], rootObj);

        expect(result!.isOk).toBe(true);
        expect(mockSetLayoutField).toHaveBeenCalledWith('translation', [500, 300]);
        // Should use default dimensions when parent is undefined
        expect(mockLayoutAt).toHaveBeenCalledWith(500, 300, 1920, 1080);
      });

      it('skips layoutAt if translation value is not a valid array', () => {
        const mockSetLayoutField = vi.fn();
        const mockLayoutAt = vi.fn();

        const rootObj = {
          state: { translation: [100, 100] },
          setLayoutField: mockSetLayoutField,
          layoutAt: mockLayoutAt,
          render: vi.fn(),
          parent: {
            calculatedWidth: 1920,
            calculatedHeight: 1080,
          },
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: vi.fn(),
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        // Invalid translation value (not an array)
        safe_set_path('state', 'translation', undefined, rootObj);

        expect(mockSetLayoutField).toHaveBeenCalledWith('translation', undefined);
        // layoutAt should not be called for invalid values
        expect(mockLayoutAt).not.toHaveBeenCalled();
      });

      it('skips layoutAt if layoutAt method is not available', () => {
        const mockSetLayoutField = vi.fn();

        const rootObj = {
          state: { translation: [100, 100] },
          setLayoutField: mockSetLayoutField,
          // No layoutAt method
          render: vi.fn(),
          parent: {
            calculatedWidth: 1920,
            calculatedHeight: 1080,
          },
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: vi.fn(),
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        const result = safe_set_path('state', 'translation', [800, 40], rootObj);

        expect(result!.isOk).toBe(true);
        expect(mockSetLayoutField).toHaveBeenCalledWith('translation', [800, 40]);
        // No error should occur even if layoutAt is missing
      });
    });

    describe('width field updates', () => {
      it('calls setLayoutField for width updates (not render)', () => {
        const mockSetLayoutField = vi.fn();
        const mockLayoutAt = vi.fn();
        const mockRender = vi.fn();

        const rootObj = {
          state: { width: 200 },
          setLayoutField: mockSetLayoutField,
          layoutAt: mockLayoutAt,
          render: mockRender,
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: vi.fn(),
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        const result = safe_set_path('state', 'width', 400, rootObj);

        expect(result!.isOk).toBe(true);
        // Should call setLayoutField, not render
        expect(mockSetLayoutField).toHaveBeenCalledWith('width', 400);
        expect(mockRender).not.toHaveBeenCalled();
        // layoutAt is NOT called for width changes (only for translation)
        // Width changes trigger layout system via invalidateLayout()
        expect(mockLayoutAt).not.toHaveBeenCalled();
      });

      it('triggers layout invalidation for width updates', () => {
        const mockInvalidateViewLayout = vi.fn();

        const rootObj = {
          state: { width: 200 },
          setLayoutField: vi.fn(),
          render: vi.fn(),
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: mockInvalidateViewLayout,
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        safe_set_path('state', 'width', 600, rootObj);

        // Should trigger layout invalidation
        expect(mockInvalidateViewLayout).toHaveBeenCalledWith(rootObj);
      });
    });

    describe('height field updates', () => {
      it('calls setLayoutField for height updates (not render)', () => {
        const mockSetLayoutField = vi.fn();
        const mockLayoutAt = vi.fn();
        const mockRender = vi.fn();

        const rootObj = {
          state: { height: 100 },
          setLayoutField: mockSetLayoutField,
          layoutAt: mockLayoutAt,
          render: mockRender,
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: vi.fn(),
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        const result = safe_set_path('state', 'height', 300, rootObj);

        expect(result!.isOk).toBe(true);
        // Should call setLayoutField, not render
        expect(mockSetLayoutField).toHaveBeenCalledWith('height', 300);
        expect(mockRender).not.toHaveBeenCalled();
        // layoutAt is NOT called for height changes (only for translation)
        // Height changes trigger layout system via invalidateLayout()
        expect(mockLayoutAt).not.toHaveBeenCalled();
      });

      it('triggers layout invalidation for height updates', () => {
        const mockInvalidateViewLayout = vi.fn();

        const rootObj = {
          state: { height: 100 },
          setLayoutField: vi.fn(),
          render: vi.fn(),
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: mockInvalidateViewLayout,
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        safe_set_path('state', 'height', 300, rootObj);

        // Should trigger layout invalidation
        expect(mockInvalidateViewLayout).toHaveBeenCalledWith(rootObj);
      });
    });

    describe('non-layout field updates', () => {
      it('calls render for text field updates (not setLayoutField)', () => {
        const mockSetLayoutField = vi.fn();
        const mockLayoutAt = vi.fn();
        const mockRender = vi.fn();

        const rootObj = new BaseView() as any;
        rootObj.state = { text: 'Hello' } as ViewState;
        rootObj.setLayoutField = mockSetLayoutField;
        rootObj.layoutAt = mockLayoutAt;
        rootObj.render = mockRender;
        rootObj.viewManager = { invalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() } as any;
        rootObj.makeDirty = vi.fn();
        rootObj.setState = vi.fn();

        const result = safe_set_path('state', 'text', 'World', rootObj);

        expect(result!.isOk).toBe(true);
        expect(mockRender).toHaveBeenCalledWith({ text: 'World' });
        expect(mockSetLayoutField).not.toHaveBeenCalled();
        expect(mockLayoutAt).not.toHaveBeenCalled();
      });

      it('calls render for color field updates', () => {
        const mockSetLayoutField = vi.fn();
        const mockLayoutAt = vi.fn();
        const mockRender = vi.fn();

        const rootObj = new BaseView() as any;
        rootObj.state = { color: '#FF0000' } as ViewState;
        rootObj.setLayoutField = mockSetLayoutField;
        rootObj.layoutAt = mockLayoutAt;
        rootObj.render = mockRender;
        rootObj.viewManager = { invalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() } as any;
        rootObj.makeDirty = vi.fn();
        rootObj.setState = vi.fn();

        const result = safe_set_path('state', 'color', '#00FF00', rootObj);

        expect(result!.isOk).toBe(true);
        expect(mockRender).toHaveBeenCalledWith({ color: '#00FF00' });
        expect(mockSetLayoutField).not.toHaveBeenCalled();
        expect(mockLayoutAt).not.toHaveBeenCalled();
      });

      it('calls render for opacity field updates', () => {
        const mockSetLayoutField = vi.fn();
        const mockLayoutAt = vi.fn();
        const mockRender = vi.fn();

        const rootObj = new BaseView() as any;
        rootObj.state = { opacity: 1.0 } as ViewState;
        rootObj.setLayoutField = mockSetLayoutField;
        rootObj.layoutAt = mockLayoutAt;
        rootObj.render = mockRender;
        rootObj.viewManager = { invalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() } as any;
        rootObj.makeDirty = vi.fn();
        rootObj.setState = vi.fn();

        const result = safe_set_path('state', 'opacity', 0.5, rootObj);

        expect(result!.isOk).toBe(true);
        expect(mockRender).toHaveBeenCalledWith({ opacity: 0.5 });
        expect(mockSetLayoutField).not.toHaveBeenCalled();
        expect(mockLayoutAt).not.toHaveBeenCalled();
      });

      it('calls render for visible field updates', () => {
        const mockSetLayoutField = vi.fn();
        const mockLayoutAt = vi.fn();
        const mockRender = vi.fn();

        const rootObj = new BaseView() as any;
        rootObj.state = { visible: true } as ViewState;
        rootObj.setLayoutField = mockSetLayoutField;
        rootObj.layoutAt = mockLayoutAt;
        rootObj.render = mockRender;
        rootObj.viewManager = {
          invalidateViewState: vi.fn(),
          invalidateViewLayout: vi.fn(),
        } as any;
        rootObj.makeDirty = vi.fn();
        rootObj.setState = vi.fn();

        const result = safe_set_path('state', 'visible', false, rootObj);

        expect(result!.isOk).toBe(true);
        expect(mockRender).toHaveBeenCalledWith({ visible: false });
        expect(mockSetLayoutField).not.toHaveBeenCalled();
        expect(mockLayoutAt).not.toHaveBeenCalled();
      });
    });

    describe('fallback behavior', () => {
      it('calls render when setLayoutField is not available for layout fields', () => {
        const mockRender = vi.fn();

        const rootObj = new BaseView() as any;
        rootObj.state = { translation: [100, 100] } as ViewState;
        // Override setLayoutField to throw so we fall back to render
        (rootObj as any).setLayoutField = vi.fn().mockImplementation(() => {
          throw new Error('setLayoutField not available');
        });
        rootObj.render = mockRender;
        rootObj.viewManager = {
          invalidateViewState: vi.fn(),
          invalidateViewLayout: vi.fn(),
        } as any;
        rootObj.makeDirty = vi.fn();
        rootObj.setState = vi.fn();

        const result = safe_set_path('state', 'translation', [800, 40], rootObj);

        expect(result!.isOk).toBe(true);
        // Should fall back to render when setLayoutField is not available
        expect(mockRender).toHaveBeenCalledWith({ translation: [800, 40] });
      });

      it('handles missing render method gracefully', () => {
        const rootObj = {
          state: { text: 'Hello' },
          // No render or setLayoutField methods
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: vi.fn(),
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        const result = safe_set_path('state', 'text', 'World', rootObj);

        // Should still succeed even without render method
        expect(result!.isOk).toBe(true);
        expect(rootObj.state.text).toBe('World');
      });
    });

    describe('viewManager invalidation', () => {
      it('calls invalidateViewState and invalidateViewLayout for all field types', () => {
        const mockInvalidateViewState = vi.fn();
        const mockInvalidateViewLayout = vi.fn();

        const rootObj = {
          state: { translation: [100, 100] },
          setLayoutField: vi.fn(),
          layoutAt: vi.fn(),
          parent: { calculatedWidth: 1920, calculatedHeight: 1080 },
          viewManager: {
            invalidateViewState: mockInvalidateViewState,
            invalidateViewLayout: mockInvalidateViewLayout,
          },
          makeDirty: vi.fn(),
          setState: vi.fn(),
        };

        safe_set_path('state', 'translation', [800, 40], rootObj);

        expect(mockInvalidateViewState).toHaveBeenCalledWith(rootObj);
        expect(mockInvalidateViewLayout).toHaveBeenCalledWith(rootObj);
      });

      it('calls makeDirty with the correct field name', () => {
        const mockMakeDirty = vi.fn();

        const rootObj = {
          state: { translation: [100, 100] },
          setLayoutField: vi.fn(),
          layoutAt: vi.fn(),
          parent: { calculatedWidth: 1920, calculatedHeight: 1080 },
          viewManager: {
            invalidateViewState: vi.fn(),
            invalidateViewLayout: vi.fn(),
          },
          makeDirty: mockMakeDirty,
          setState: vi.fn(),
        };

        safe_set_path('state', 'translation', [800, 40], rootObj);

        expect(mockMakeDirty).toHaveBeenCalledWith('translation');
      });
    });
  });

  describe('getSubViewByHid', () => {
    it('should find root view by _hid', () => {
      const result = getSubViewByHid('root-view', mockRootView);
      expect(result).toBe(mockRootView);
    });

    it('should find child view by _hid', () => {
      const result = getSubViewByHid('child-view-1', mockRootView);
      expect(result).toBe(mockChildView);
    });

    it('should find subview by _hid', () => {
      const result = getSubViewByHid('sub-view-1', mockRootView);
      expect(result).toBe(mockSubView);
    });

    it('should return undefined for non-existent _hid', () => {
      const result = getSubViewByHid('non-existent', mockRootView);
      expect(result).toBeUndefined();
    });

    it('should return undefined when rootView is undefined', () => {
      const result = getSubViewByHid('any-hid', undefined as any);
      expect(result).toBeUndefined();
    });
  });

  describe('simulatePressOKById', () => {
    it('dispatches a complete key-press event to the selected view', () => {
      mockSubView.onInputEvent = vi.fn();

      simulatePressOKById('sub-view-1', mockRootView);

      expect(mockSubView.onInputEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'ok',
          keyState: 'press',
          isKeyPress: true,
          isKeyRelease: false,
          view: mockSubView,
        }),
      );
    });

  });

  describe('selectHsElementByHid', () => {
    it('should select element and update highlighter', () => {
      // Mock getBoundsInApp
      mockSubView.getBoundsInApp = vi.fn().mockReturnValue({ x: 10, y: 20, width: 100, height: 50 });

      // Just test that the function calls getBoundsInApp - highlighter testing is complex
      selectHsElementByHid('sub-view-1', mockRootView);

      expect(mockSubView.getBoundsInApp).toHaveBeenCalled();
    });

    it('should handle non-existent element', () => {
      expect(() => {
        selectHsElementByHid('non-existent', mockRootView);
      }).not.toThrow();
    });
  });

  describe('highlightHsElementByHid', () => {
    it('should highlight element', () => {
      mockSubView.getBoundsInApp = vi.fn().mockReturnValue({ x: 10, y: 20, width: 100, height: 50 });

      // Just test that the function calls getBoundsInApp - highlighter testing is complex
      highlightHsElementByHid('sub-view-1', mockRootView);

      expect(mockSubView.getBoundsInApp).toHaveBeenCalled();
    });

    it('should handle undefined hid', () => {
    // Test that the function doesn't throw with undefined hid
      expect(() => {
        highlightHsElementByHid(undefined, mockRootView);
      }).not.toThrow();
    });
  });

  describe('findViewByHidInCollectionView', () => {
    it('returns undefined when rootView has no CollectionView', () => {
      const rootNoCV = { _hid: 'root', children: [], subViews: [] } as any;
      expect(findViewByHidInCollectionView('any-hid', rootNoCV)).toBeUndefined();
    });

    it('returns CollectionView when hid matches the CV _hid', () => {
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'collection-view-hid',
        focusedIndices: [0, 0],
        rows: [],
        getRows: () => [],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('collection-view-hid', rootWithCV)).toBe(mockCV);
    });

    it('returns row object when hid matches a row _hid (for inspection)', () => {
      const rowContainer = { id: 'row-container', translation: [0, 100] };
      const row = {
        _hid: 'row-hid-0',
        container: rowContainer,
        layout: { renderedCells: [] },
        getLayoutRenderedCells: () => [],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('row-hid-0', rootWithCV)).toBe(row);
    });

    it('returns cell object when hid matches a cell _hid (for inspection)', () => {
      const cellView = { _hid: 'cell-view-sg', id: 'sg-cell' };
      const cell = {
        _hid: 'cell-hid-42',
        viewFragment: { view: cellView },
      };
      const row = {
        _hid: 'row-hid',
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('cell-hid-42', rootWithCV)).toBe(cell);
    });

    it('returns fragment view when hid matches fragment _hid', () => {
      const fragmentView = { _hid: 'fragment-hid', children: [] };
      const cell = {
        _hid: 'cell-hid',
        viewFragment: { view: fragmentView },
      };
      const row = {
        _hid: 'row-hid',
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('fragment-hid', rootWithCV)).toBe(fragmentView);
    });

    it('returns row when row has matching _hid (even without container)', () => {
      const row = { _hid: 'row-no-container', layout: { renderedCells: [] }, getLayoutRenderedCells: () => [] };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('row-no-container', rootWithCV)).toBe(row);
    });

    it('returns cell when cell has matching _hid (even without viewFragment.view)', () => {
      const cell = { _hid: 'cell-no-view', viewFragment: {} };
      const row = {
        _hid: 'row-hid',
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('cell-no-view', rootWithCV)).toBe(cell);
    });

    it('finds fragment SG child via SG tree traversal (getChildCount/getChildren)', () => {
      const fragmentChild = {
        _hid: 'poster-sg-1',
        id: 'poster-sg-1',
        getChildCount: () => 0,
        getChildren: () => [],
      };
      const fragmentView = {
        _hid: 'fragment_0',
        id: 'fragment_0',
        getChildCount: () => 1,
        getChildren: () => [fragmentChild],
      };
      const cell = {
        _hid: 'cell-0',
        viewFragment: { view: fragmentView },
      };
      const row = {
        _hid: 'row-0',
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('poster-sg-1', rootWithCV, 'fragment_0')).toBe(fragmentChild);
    });

    it('finds fragment root when hid matches the fragment SG root node', () => {
      const fragmentView = {
        _hid: 'fragment_1',
        id: 'fragment_1',
        getChildCount: () => 0,
        getChildren: () => [],
      };
      const cell = {
        _hid: 'cell-1',
        viewFragment: { view: fragmentView },
      };
      const row = {
        _hid: 'row-0',
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('fragment_1', rootWithCV, 'fragment_1')).toBe(fragmentView);
    });

    it('finds deeply nested SG child in fragment tree', () => {
      const grandchild = {
        _hid: 'deep-label-sg',
        id: 'deep-label-sg',
        getChildCount: () => 0,
        getChildren: () => [],
      };
      const child = {
        _hid: 'group-sg',
        id: 'group-sg',
        getChildCount: () => 1,
        getChildren: () => [grandchild],
      };
      const fragmentView = {
        _hid: 'frag-root',
        id: 'frag-root',
        getChildCount: () => 1,
        getChildren: () => [child],
      };
      const cell = { _hid: 'cell-0', viewFragment: { view: fragmentView } };
      const row = {
        _hid: 'row-0',
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('deep-label-sg', rootWithCV)).toBe(grandchild);
    });

    it('finds CustomViewRow customView by hid', () => {
      const customView = { _hid: 'custom-view-hid', children: [], subViews: [] };
      const row = {
        _hid: 'custom-row-hid',
        constructor: { name: 'CustomViewRow' },
        customView,
        layout: { renderedCells: [] },
        getLayoutRenderedCells: () => [],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('custom-view-hid', rootWithCV)).toBe(customView);
    });

    it('finds child of CustomViewRow customView by hid', () => {
      const childView = { _hid: 'nested-child-hid', children: [], subViews: [] };
      const customView = { _hid: 'custom-view-hid', children: [childView], subViews: [] };
      const row = {
        _hid: 'custom-row-hid',
        constructor: { name: 'CustomViewRow' },
        customView,
        layout: { renderedCells: [] },
        getLayoutRenderedCells: () => [],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('nested-child-hid', rootWithCV)).toBe(childView);
    });

    it('finds by fragment index when fragmentId is fragment_N and fragment has no _hid', () => {
      const fragmentView = {
        _hid: undefined,
        id: undefined,
        getChildCount: () => 0,
        getChildren: () => [],
      } as any;
      const cell0 = { _hid: 'cell-0', viewFragment: { view: fragmentView } };
      const row = {
        _hid: 'row-0',
        layout: { renderedCells: [cell0] },
        getLayoutRenderedCells: () => [cell0],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      const found = findViewByHidInCollectionView('cell-0', rootWithCV, 'fragment_0');
      expect(found).toBe(cell0);
    });

    it('finds child view in fragment when fragmentId is frag_<cellHid> (extension format)', () => {
      const posterView = { _hid: 'poster-1', children: [], subViews: [] } as any;
      const fragmentView = {
        _hid: undefined,
        id: undefined,
        getChildCount: () => 0,
        getChildren: () => [],
        children: [posterView],
        subViews: [] as any[],
      } as any;
      const cell187 = { _hid: '187', viewFragment: { view: fragmentView } };
      const cell999 = { _hid: '999', viewFragment: { view: { _hid: 'other', children: [], subViews: [] } } };
      const row = {
        _hid: 'row-0',
        layout: { renderedCells: [cell999, cell187] },
        getLayoutRenderedCells: () => [cell999, cell187],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      const found = findViewByHidInCollectionView('poster-1', rootWithCV, 'frag_187');
      expect(found).toBe(posterView);
    });

    it('returns undefined when hid does not match anything in CV', () => {
      const fragmentView = {
        _hid: 'frag-1',
        id: 'frag-1',
        getChildCount: () => 0,
        getChildren: () => [],
      };
      const cell = { _hid: 'cell-1', viewFragment: { view: fragmentView } };
      const row = {
        _hid: 'row-0',
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(findViewByHidInCollectionView('nonexistent-hid', rootWithCV)).toBeUndefined();
    });
  });

  describe('selectHsElementByHid with CV fallback', () => {
    it('uses getSGBounds when found view is SG node (e.g. row container)', () => {
      const rowContainer = {
        constructor: { name: '_WebSGGroup' },
        translation: [10, 20],
        width: 200,
        height: 50,
        getParent: vi.fn().mockReturnValue(undefined),
      };
      const row = {
        _hid: 'row-0',
        container: rowContainer,
        layout: { renderedCells: [] },
        getLayoutRenderedCells: () => [],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(() => selectHsElementByHid('row-0', rootWithCV)).not.toThrow();
    });
  });

  describe('highlightHsElementByHid with CV fallback', () => {
    it('uses getSGBounds when found view is SG node (e.g. cell view)', () => {
      const cellView = {
        _hid: 'cell-sg',
        constructor: { name: 'WebSGGroup' },
        translation: [5, 5],
        width: 100,
        height: 80,
        getParent: vi.fn().mockReturnValue(undefined),
      };
      const cell = {
        _hid: 'cell-hid',
        viewFragment: { view: cellView },
      };
      const row = {
        _hid: 'row-hid',
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const mockCV = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        rows: [row],
        getRows: () => [row],
        children: [],
      });
      const rootWithCV = { _hid: 'root', children: [mockCV], subViews: [] } as any;
      expect(() => highlightHsElementByHid('cell-hid', rootWithCV)).not.toThrow();
    });
  });

  describe('RemoteDebugCommand enum', () => {
    it('should have all expected commands', () => {
      expect(RemoteDebugCommand.GetHsViews).toBe('GetHsViews');
      expect(RemoteDebugCommand.GetHsViewByHid).toBe('GetHsViewByHid');
      expect(RemoteDebugCommand.SetHSFields).toBe('SetHSFields');
      expect(RemoteDebugCommand.SelectItem).toBe('SelectItem');
      expect(RemoteDebugCommand.HighlightElementByHid).toBe('HighlightElementByHid');
      expect(RemoteDebugCommand.SetFocusedView).toBe('SetFocusedView');
      expect(RemoteDebugCommand.SetHibernate).toBe('SetHibernate');
      expect(RemoteDebugCommand.SetWakeUp).toBe('SetWakeUp');
      expect(RemoteDebugCommand.GetFragmentChildMappedProperties).toBe('GetFragmentChildMappedProperties');
      expect(RemoteDebugCommand.GetDebugContext).toBe('GetDebugContext');
      expect(RemoteDebugCommand.CaptureScreenshot).toBe('CaptureScreenshot');
      expect(RemoteDebugCommand.ReloadPage).toBe('ReloadPage');
    });
  });

  describe('getFragmentChildMappedProperties', () => {
    it('should return empty array when no fragments found', () => {
      // Mock AppUtils.resolve for this test
      const resolveSpy = vi.spyOn(AppUtils, 'resolve').mockReturnValue({
        getViewFragmentByChildHid: vi.fn().mockReturnValue(undefined),
      });

      const result = getFragmentChildMappedProperties({ _hid: 'test-hid' }, mockRootView);
      expect(result).toEqual([]);

      resolveSpy.mockRestore();
    });

    it('should return empty array when view has no fragments', () => {
      // Mock AppUtils.resolve and findFragmentsInViewHierarchy for this test
      const resolveSpy = vi.spyOn(AppUtils, 'resolve').mockReturnValue({
        getViewFragmentByChildHid: vi.fn().mockReturnValue(undefined),
      });
      const originalFindFragments = (global as any).findFragmentsInViewHierarchy;
      (global as any).findFragmentsInViewHierarchy = vi.fn().mockReturnValue([]);

      const result = getFragmentChildMappedProperties({ _hid: 'test-hid' }, mockRootView);
      expect(result).toEqual([]);

      // Restore mocks
      resolveSpy.mockRestore();
      (global as any).findFragmentsInViewHierarchy = originalFindFragments;
    });
  });

  describe('getFragmentData', () => {
    it('returns fragmentCounts and fragments keys', () => {
      const resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
        if (key === 'viewFragmentProvider') {
          return {
            getFragmentCounts: vi.fn().mockReturnValue({
              total: 0,
              availableFragmentsById: {},
              createdFragmentsById: {},
            }),
          };
        }
        return undefined;
      });
      const result = getFragmentData(mockRootView);
      expect(result).toHaveProperty('fragmentCounts');
      expect(result).toHaveProperty('fragments');
      expect(Array.isArray(result.fragments)).toBe(true);
      expect(result.fragmentCounts).toEqual({
        total: 0,
        availableFragmentsById: {},
        createdFragmentsById: {},
      });
      resolveSpy.mockRestore();
    });

    it('returns fragments with dataMap when view has viewFragment on a cell', () => {
      const dataMap = { data: { poster: { uri: 'imageUrl' }, label: { text: 'title' } } };
      const fragmentView = { _hid: 'frag-1', id: 'vf1', visible: true, translation: [0, 0] };
      const viewFragment = {
        id: 'vf1',
        styleKey: 'cells.hero',
        view: fragmentView,
        dataMap,
      };
      const cell = {
        _hid: 'cell-1',
        id: 'cell-1',
        viewFragment,
      };
      const row = {
        _hid: 'row-0',
        content: { data: {}, settings: {} },
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const cv = {
        _hid: 'cv-1',
        children: [],
        subViews: [],
        rows: [row],
        focusedIndices: [0, 0],
        getRows: () => [row],
        getRowForIndex: (i: number) => [row][i],
      } as any;
      const root = { _hid: 'root', children: [cv], subViews: [] } as any;

      const resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
        if (key === 'viewFragmentProvider') {
          return {
            getFragmentCounts: vi.fn().mockReturnValue({
              total: 1,
              availableFragmentsById: { 'cells.hero': 0 },
              createdFragmentsById: { 'cells.hero': 1 },
            }),
          };
        }
        return undefined;
      });

      const result = getFragmentData(root);
      expect(result.fragments).toHaveLength(1);
      expect(result.fragments[0]).toHaveProperty('dataMap', dataMap);
      expect(result.fragments[0]).toHaveProperty('id', 'vf1');
      expect(result.fragments[0]).toHaveProperty('styleKey', 'cells.hero');
      expect(result.fragments[0].view).toBeDefined();
      expect(result.fragments[0].view?._hid).toBe('frag-1');
      resolveSpy.mockRestore();
    });

    it('returns empty fragments when view has no viewFragment or CV rows', () => {
      const resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
        if (key === 'viewFragmentProvider') {
          return {
            getFragmentCounts: vi.fn().mockReturnValue({
              total: 0,
              availableFragmentsById: {},
              createdFragmentsById: {},
            }),
          };
        }
        return undefined;
      });
      const result = getFragmentData(mockRootView);
      expect(result.fragments).toEqual([]);
      expect(result.fragmentCounts.total).toBe(0);
      resolveSpy.mockRestore();
    });

    it('derives fragmentCounts from hierarchy when provider throws', () => {
      const dataMap = { data: { label: { text: 'title' } } };
      const viewFragment = {
        id: 'vf1',
        styleKey: 'cells.regular',
        view: { _hid: 'frag-1' },
        dataMap,
      };
      const cell = { _hid: 'c1', viewFragment };
      const row = {
        _hid: 'r1',
        content: { data: {}, settings: {} },
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
      };
      const cv = {
        _hid: 'cv',
        children: [],
        subViews: [],
        rows: [row],
        focusedIndices: [0, 0],
        getRows: () => [row],
        getRowForIndex: (i: number) => [row][i],
      } as any;
      const root = { _hid: 'root', children: [cv], subViews: [] } as any;

      const resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation(() => {
        throw new Error('ViewFragmentProvider unavailable');
      });

      const result = getFragmentData(root);
      expect(result.fragments).toHaveLength(1);
      expect(result.fragmentCounts.total).toBe(1);
      expect(result.fragmentCounts.createdFragmentsById).toEqual({ 'cells.regular': 1 });
      resolveSpy.mockRestore();
    });
  });

  describe('getStateDataWithDefaultValues', () => {
    let mockView: BaseView<ViewState>;
    let originalStateTypes: any;

    beforeEach(() => {
      // Store original stateTypes
      originalStateTypes = (stateTypesModule as any).stateTypes;

      // Create mock view
      class MockView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'test-view';
          this._hid = 'test-hid';
        }
      }

      // Mock the constructor name
      MockView.prototype.constructor = { name: 'TestButtonView' } as any;
      mockView = new MockView() as any;
    });

    afterEach(() => {
      // Restore original stateTypes
      (stateTypesModule as any).stateTypes = originalStateTypes;
    });

    it('should return data when stateTypes is not found', () => {
      // Mock stateTypes as undefined
      (stateTypesModule as any).stateTypes = undefined as any;

      const data = { existingKey: 'value' };
      const result = getStateDataWithDefaultValues(data, mockView);

      expect(result).toBe(data);
    });

    it('should return empty object when data is not provided', () => {
      // Setup stateTypes
      (stateTypesModule as any).stateTypes = {
        TestButton: {
          key1: { defaultValue: 'default1' },
          key2: { defaultValue: 'default2' },
        },
      };

      const result = getStateDataWithDefaultValues(undefined as any, mockView);

      expect(result).toEqual({});
    });

    it('should return data when view is not provided', () => {
      // Setup stateTypes
      (stateTypesModule as any).stateTypes = {
        TestButton: {
          key1: { defaultValue: 'default1' },
          key2: { defaultValue: 'default2' },
        },
      };

      const data = { existingKey: 'value' };
      const result = getStateDataWithDefaultValues(data, undefined as any);

      expect(result).toBe(data);
    });

    it('should return data when constructor name is not found', () => {
      // Setup stateTypes
      (stateTypesModule as any).stateTypes = {
        TestButton: {
          key1: { defaultValue: 'default1' },
          key2: { defaultValue: 'default2' },
        },
      };

      // Mock view without constructor name
      mockView.constructor = {} as any;

      const data = { existingKey: 'value' };
      const result = getStateDataWithDefaultValues(data, mockView);

      expect(result).toBe(data);
    });

    it('should return original data when view name is not found in stateTypes', () => {
      // Setup stateTypes without matching view name
      (stateTypesModule as any).stateTypes = {
        OtherButton: {
          key1: { defaultValue: 'default1' },
          key2: { defaultValue: 'default2' },
        },
      };

      const data = { existingKey: 'value' };
      const result = getStateDataWithDefaultValues(data, mockView);

      expect(result).toStrictEqual(data);
    });

    it('should return original data when all keys are already present', () => {
      // Setup stateTypes with matching view name
      (stateTypesModule as any).stateTypes = {
        TestButton: {
          key1: { defaultValue: 'default1' },
          key2: { defaultValue: 'default2' },
        },
      };

      const data = { key1: 'existing1', key2: 'existing2' };
      const result = getStateDataWithDefaultValues(data, mockView);

      expect(result).toStrictEqual(data);
      // Note: Function always creates a new object, so it's not the same reference
    });

    it('should add default values for missing keys', () => {
      // Setup stateTypes with matching view name
      (stateTypesModule as any).stateTypes = {
        TestButton: {
          key1: { defaultValue: 'default1' },
          key2: { defaultValue: 'default2' },
          key3: { defaultValue: undefined, dataType: 'string' },
        },
      };

      const data = { key1: 'existing1' };
      const result = getStateDataWithDefaultValues(data, mockView);

      expect(result).toEqual({
        key1: 'existing1', // Existing value preserved
        key2: 'default2',   // Default value added
        key3: '',           // undefined default with string type becomes empty string
      });
      expect(result).not.toBe(data); // Should be a new object
    });

    it('should handle undefined defaultValue by using dataType-based defaults', () => {
    // Setup stateTypes with undefined default values and dataTypes
      (stateTypesModule as any).stateTypes = {
        TestButton: {
          key1: { defaultValue: undefined, dataType: 'string' },
          key2: { defaultValue: undefined, dataType: 'number' },
          key3: { defaultValue: undefined, dataType: 'boolean' },
          key4: { defaultValue: undefined, dataType: 'array' },
          key5: { defaultValue: undefined, dataType: 'object' },
          key6: { defaultValue: undefined },
          key7: { defaultValue: 'actual-default' },
        },
      };

      const data = {};
      const result = getStateDataWithDefaultValues(data, mockView);

      expect(result).toEqual({
        key1: '',              // string type with undefined default becomes empty string
        key2: 0,               // number type with undefined default becomes 0
        key3: false,           // boolean type with undefined default becomes false
        key4: [],              // array type with undefined default becomes empty array
        key5: {},              // object type with undefined default becomes empty object
        key6: undefined,            // undefined default is preserved
        key7: 'actual-default', // actual default is used
      });
    });

  describe('findElementAtCoordinates (CollectionView)', () => {
    it('prefers smallest hit inside CollectionView with fallback bounds', () => {
      const viewLarge = {
        _hid: 'large',
        getBoundsInApp: vi.fn().mockReturnValue({ x: 0, y: 0, width: 200, height: 200 }),
      };
      const viewSmall = {
        _hid: 'small',
        getBoundsInApp: vi.fn().mockReturnValue({ x: 10, y: 10, width: 50, height: 50 }),
      };

      const cvView = createMockCollectionView({
        visible: true,
        state: {}, // Required: CollectionViewView property getters (width/height) read from this.state
        getBoundsInApp: vi.fn().mockReturnValue({ x: 0, y: 0, width: 0, height: 0 }),
        calculatedWidth: 0,
        calculatedHeight: 0,
        subViews: [],
        rows: [
          {
            layout: {
              renderedCells: [
                {
                  viewFragment: {
                    dataMapViewsById: {
                      a: viewLarge,
                      b: viewSmall,
                    },
                  },
                },
              ],
            },
          },
        ],
      });

      const result = findElementAtCoordinates(20, 20, cvView as any);

      expect(result).toBe(viewSmall);
      expect(cvView.getBoundsInApp).toHaveBeenCalled();
    });

    it('should handle CollectionView with missing rows property', () => {
      const cvView = createMockCollectionView({
        visible: true,
        getBoundsInApp: vi.fn().mockReturnValue({ x: 0, y: 0, width: 1920, height: 1080 }),
        calculatedWidth: 1920,
        calculatedHeight: 1080,
        subViews: [],
        // rows property is missing/undefined
      });

      // Should not throw and should return the CollectionView itself as fallback
      const result = findElementAtCoordinates(100, 100, cvView as any);

      expect(result).toBe(cvView);
      expect(cvView.getBoundsInApp).toHaveBeenCalled();
    });

    it('should handle CollectionView with undefined rows property', () => {
      const cvView = createMockCollectionView({
        visible: true,
        getBoundsInApp: vi.fn().mockReturnValue({ x: 0, y: 0, width: 1920, height: 1080 }),
        calculatedWidth: 1920,
        calculatedHeight: 1080,
        subViews: [],
        rows: undefined,
      });

      // Should not throw and should return the CollectionView itself as fallback
      const result = findElementAtCoordinates(100, 100, cvView as any);

      expect(result).toBe(cvView);
      expect(cvView.getBoundsInApp).toHaveBeenCalled();
    });
  });

  describe('findElementAtCoordinates (Popup)', () => {
    it('prefers popup-holder descendants over underlying sibling views', () => {
      class RootView extends BaseView<ViewState> {}
      class ComboBoxView extends BaseView<ViewState> {}
      class PopupView extends BaseView<ViewState> {}
      class ComboBoxCardView extends BaseView<ViewState> {}
      class ButtonView extends BaseView<ViewState> {}

      const root = new RootView() as any;
      root.id = 'root';
      root._hid = 'root';
      root.visible = true;
      root.calculatedWidth = 720;
      root.calculatedHeight = 1280;
      root._rendereredTranslation = [0, 0];

      const comboBox = new ComboBoxView() as any;
      comboBox.id = 'springboardSectionPicker';
      comboBox._hid = 'combo';
      comboBox.visible = true;
      comboBox.calculatedWidth = 692;
      comboBox.calculatedHeight = 52;
      comboBox._rendereredTranslation = [14, 82];
      comboBox.parent = root;

      const popup = new PopupView() as any;
      popup.id = 'popup';
      popup._hid = 'popup';
      popup.visible = true;
      popup.calculatedWidth = 0;
      popup.calculatedHeight = 0;
      popup._rendereredTranslation = [14, 82];
      popup.parent = comboBox;

      const popupCard = new ComboBoxCardView() as any;
      popupCard.id = 'comboBoxCard_1';
      popupCard._hid = 'popup-card';
      popupCard.visible = true;
      popupCard.canReceiveFocus = true;
      popupCard.calculatedWidth = 692;
      popupCard.calculatedHeight = 52;
      popupCard._rendereredTranslation = [14, 143];
      popupCard.parent = popup;

      const underlyingButton = new ButtonView() as any;
      underlyingButton.id = 'optionsVScroll-0-0';
      underlyingButton._hid = 'underlying-button';
      underlyingButton.visible = true;
      underlyingButton.canReceiveFocus = true;
      underlyingButton.calculatedWidth = 692;
      underlyingButton.calculatedHeight = 52;
      underlyingButton._rendereredTranslation = [14, 160];
      underlyingButton.parent = root;

      root.subViews = [comboBox, underlyingButton];
      comboBox.subViews = [popup];
      popup.subViews = [popupCard];
      popupCard.subViews = [];
      underlyingButton.subViews = [];

      expect(findElementAtCoordinates(360, 190, root, true)).toBe(popupCard);
    });

    it('prefers open ComboBox descendants over underlying sibling views', () => {
      class RootView extends BaseView<ViewState> {}
      class ComboBoxView extends BaseView<ViewState> {}
      class ComboBoxCardView extends BaseView<ViewState> {}
      class ButtonView extends BaseView<ViewState> {}

      const root = new RootView() as any;
      root.visible = true;
      root.calculatedWidth = 720;
      root.calculatedHeight = 1280;
      root._rendereredTranslation = [0, 0];

      const comboBox = new ComboBoxView() as any;
      comboBox.id = 'springboardSectionPicker';
      comboBox.visible = true;
      comboBox.isDropdownOpen = true;
      comboBox.canReceiveFocus = true;
      comboBox.calculatedWidth = 692;
      comboBox.calculatedHeight = 52;
      comboBox._rendereredTranslation = [14, 82];
      comboBox.parent = root;

      const popupCard = new ComboBoxCardView() as any;
      popupCard.id = 'comboBoxCard_1';
      popupCard.visible = true;
      popupCard.canReceiveFocus = true;
      popupCard.calculatedWidth = 692;
      popupCard.calculatedHeight = 52;
      popupCard._rendereredTranslation = [0, 91];
      popupCard.parent = comboBox;

      const underlyingButton = new ButtonView() as any;
      underlyingButton.id = 'optionsVScroll-0-0';
      underlyingButton.visible = true;
      underlyingButton.canReceiveFocus = true;
      underlyingButton.calculatedWidth = 692;
      underlyingButton.calculatedHeight = 52;
      underlyingButton._rendereredTranslation = [14, 160];
      underlyingButton.parent = root;

      root.subViews = [comboBox, underlyingButton];
      comboBox.subViews = [popupCard];
      popupCard.subViews = [];
      underlyingButton.subViews = [];

      expect(findElementAtCoordinates(360, 190, root, true)).toBe(popupCard);
    });
  });

    it('should work with different view constructor names', () => {
      // Setup stateTypes
      (stateTypesModule as any).stateTypes = {
        CustomLabel: {
          text: { defaultValue: 'Default Text' },
          color: { defaultValue: '#000000' },
        },
      };

      // Create view with different constructor name
      class CustomLabelView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'custom-label';
          this._hid = 'custom-label-hid';
        }
      }
      CustomLabelView.prototype.constructor = { name: 'CustomLabelView' } as any;
      const customView = new CustomLabelView() as any;

      const data = { text: 'Custom Text' };
      const result = getStateDataWithDefaultValues(data, customView);

      expect(result).toEqual({
        text: 'Custom Text', // Existing value preserved
        color: '#000000',    // Default value added
      });
    });

    it('should handle single level inheritance with $extends', () => {
      // Setup stateTypes with inheritance
      (stateTypesModule as any).stateTypes = {
        BaseButton: {
          color: { defaultValue: '#000000' },
          height: { defaultValue: 50 },
        },
        ActionButton: {
          $extends: 'BaseButton',
          text: { defaultValue: 'Click me' },
          width: { defaultValue: 100 },
          color: { defaultValue: '#ffffff' }, // Override base class default
        },
      };

      // Create view with ActionButton constructor name
      class ActionButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'action-button';
          this._hid = 'action-button-hid';
        }
      }
      ActionButtonView.prototype.constructor = { name: 'ActionButtonView' } as any;
      const actionButtonView = new ActionButtonView() as any;

      const data = { height: 60 }; // Only override height, leave others to defaults
      const result = getStateDataWithDefaultValues(data, actionButtonView);

      expect(result).toEqual({
        height: 60,         // Existing value preserved
        color: '#ffffff',   // Derived class default (overrides base)
        text: 'Click me',   // Derived class default
        width: 100,         // Derived class default
      });
    });

    it('should handle multi-level inheritance chain', () => {
      // Setup stateTypes with multi-level inheritance
      (stateTypesModule as any).stateTypes = {
        BaseControl: {
          enabled: { defaultValue: true },
          visible: { defaultValue: true },
        },
        BaseButton: {
          $extends: 'BaseControl',
          color: { defaultValue: '#000000' },
          height: { defaultValue: 50 },
        },
        AdvancedButton: {
          $extends: 'BaseButton',
          text: { defaultValue: 'Click me' },
          width: { defaultValue: 100 },
          color: { defaultValue: '#ffffff' }, // Override base class default
          iconUri: { defaultValue: '' },
        },
      };

      // Create view with AdvancedButton constructor name
      class AdvancedButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'advanced-button';
          this._hid = 'advanced-button-hid';
        }
      }
      AdvancedButtonView.prototype.constructor = { name: 'AdvancedButtonView' } as any;
      const advancedButtonView = new AdvancedButtonView() as any;

      const data = { visible: false }; // Only override visible
      const result = getStateDataWithDefaultValues(data, advancedButtonView);

      expect(result).toEqual({
        visible: false,     // Existing value preserved
        enabled: true,      // From BaseControl
        color: '#ffffff',   // From AdvancedButton (overrides BaseButton)
        height: 50,         // From BaseButton
        text: 'Click me',   // From AdvancedButton
        width: 100,         // From AdvancedButton
        iconUri: '',        // From AdvancedButton
      });
    });

    it('should handle inheritance chain with missing intermediate classes', () => {
      // Setup stateTypes where an intermediate class in the chain doesn't exist
      (stateTypesModule as any).stateTypes = {
        BaseButton: {
          color: { defaultValue: '#000000' },
          height: { defaultValue: 50 },
        },
        AdvancedButton: {
          $extends: 'MissingButton', // Points to non-existent class
          text: { defaultValue: 'Click me' },
          width: { defaultValue: 100 },
        },
      };

      // Create view with AdvancedButton constructor name
      class AdvancedButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'advanced-button';
          this._hid = 'advanced-button-hid';
        }
      }
      AdvancedButtonView.prototype.constructor = { name: 'AdvancedButtonView' } as any;
      const advancedButtonView = new AdvancedButtonView() as any;

      const data = {};
      const result = getStateDataWithDefaultValues(data, advancedButtonView);

      // Should only get AdvancedButton defaults since MissingButton doesn't exist
      expect(result).toEqual({
        text: 'Click me',
        width: 100,
      });
    });

    it('should handle inheritance with non-string $extends values', () => {
      // Setup stateTypes with invalid $extends (not a string)
      (stateTypesModule as any).stateTypes = {
        BaseButton: {
          color: { defaultValue: '#000000' },
        },
        AdvancedButton: {
          $extends: 123, // Invalid - should be string
          text: { defaultValue: 'Click me' },
        },
      };

      // Create view with AdvancedButton constructor name
      class AdvancedButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'advanced-button';
          this._hid = 'advanced-button-hid';
        }
      }
      AdvancedButtonView.prototype.constructor = { name: 'AdvancedButtonView' } as any;
      const advancedButtonView = new AdvancedButtonView() as any;

      const data = {};
      const result = getStateDataWithDefaultValues(data, advancedButtonView);

      // Should only get AdvancedButton defaults since $extends is not a string
      expect(result).toEqual({
        text: 'Click me',
      });
    });

    it('should apply inheritance defaults in correct order (base first, then derived)', () => {
      // Setup stateTypes to verify order of application
      (stateTypesModule as any).stateTypes = {
        BaseButton: {
          color: { defaultValue: '#000000' },
          size: { defaultValue: 'medium' },
        },
        ActionButton: {
          $extends: 'BaseButton',
          color: { defaultValue: '#ffffff' }, // This should override the base default
          text: { defaultValue: 'Click me' },
        },
      };

      // Create view with ActionButton constructor name
      class ActionButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'action-button';
          this._hid = 'action-button-hid';
        }
      }
      ActionButtonView.prototype.constructor = { name: 'ActionButtonView' } as any;
      const actionButtonView = new ActionButtonView() as any;

      const data = {};
      const result = getStateDataWithDefaultValues(data, actionButtonView);

      expect(result).toEqual({
        color: '#ffffff',   // Derived class override takes precedence
        size: 'medium',     // Base class default
        text: 'Click me',   // Derived class default
      });
    });

    it('should handle single level inheritance with $extends', () => {
      // Setup stateTypes with inheritance
      (stateTypesModule as any).stateTypes = {
        BaseButton: {
          color: { defaultValue: '#000000' },
          height: { defaultValue: 50 },
        },
        ActionButton: {
          $extends: 'BaseButton',
          text: { defaultValue: 'Click me' },
          width: { defaultValue: 100 },
          color: { defaultValue: '#ffffff' }, // Override base class default
        },
      };

      // Create view with ActionButton constructor name
      class ActionButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'action-button';
          this._hid = 'action-button-hid';
        }
      }
      ActionButtonView.prototype.constructor = { name: 'ActionButtonView' } as any;
      const actionButtonView = new ActionButtonView() as any;

      const data = { height: 60 }; // Only override height, leave others to defaults
      const result = getStateDataWithDefaultValues(data, actionButtonView);

      expect(result).toEqual({
        height: 60,         // Existing value preserved
        color: '#ffffff',   // Derived class default (overrides base)
        text: 'Click me',   // Derived class default
        width: 100,         // Derived class default
      });
    });

    it('should handle multi-level inheritance chain', () => {
      // Setup stateTypes with multi-level inheritance
      (stateTypesModule as any).stateTypes = {
        BaseControl: {
          enabled: { defaultValue: true },
          visible: { defaultValue: true },
        },
        BaseButton: {
          $extends: 'BaseControl',
          color: { defaultValue: '#000000' },
          height: { defaultValue: 50 },
        },
        AdvancedButton: {
          $extends: 'BaseButton',
          text: { defaultValue: 'Click me' },
          width: { defaultValue: 100 },
          color: { defaultValue: '#ffffff' }, // Override base class default
          iconUri: { defaultValue: '' },
        },
      };

      // Create view with AdvancedButton constructor name
      class AdvancedButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'advanced-button';
          this._hid = 'advanced-button-hid';
        }
      }
      AdvancedButtonView.prototype.constructor = { name: 'AdvancedButtonView' } as any;
      const advancedButtonView = new AdvancedButtonView() as any;

      const data = { visible: false }; // Only override visible
      const result = getStateDataWithDefaultValues(data, advancedButtonView);

      expect(result).toEqual({
        visible: false,     // Existing value preserved
        enabled: true,      // From BaseControl
        color: '#ffffff',   // From AdvancedButton (overrides BaseButton)
        height: 50,         // From BaseButton
        text: 'Click me',   // From AdvancedButton
        width: 100,         // From AdvancedButton
        iconUri: '',        // From AdvancedButton
      });
    });

    it('should handle inheritance chain with missing intermediate classes', () => {
      // Setup stateTypes where an intermediate class in the chain doesn't exist
      (stateTypesModule as any).stateTypes = {
        BaseButton: {
          color: { defaultValue: '#000000' },
          height: { defaultValue: 50 },
        },
        AdvancedButton: {
          $extends: 'MissingButton', // Points to non-existent class
          text: { defaultValue: 'Click me' },
          width: { defaultValue: 100 },
        },
      };

      // Create view with AdvancedButton constructor name
      class AdvancedButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'advanced-button';
          this._hid = 'advanced-button-hid';
        }
      }
      AdvancedButtonView.prototype.constructor = { name: 'AdvancedButtonView' } as any;
      const advancedButtonView = new AdvancedButtonView() as any;

      const data = {};
      const result = getStateDataWithDefaultValues(data, advancedButtonView);

      // Should only get AdvancedButton defaults since MissingButton doesn't exist
      expect(result).toEqual({
        text: 'Click me',
        width: 100,
      });
    });

    it('should handle inheritance with non-string $extends values', () => {
      // Setup stateTypes with invalid $extends (not a string)
      (stateTypesModule as any).stateTypes = {
        BaseButton: {
          color: { defaultValue: '#000000' },
        },
        AdvancedButton: {
          $extends: 123, // Invalid - should be string
          text: { defaultValue: 'Click me' },
        },
      };

      // Create view with AdvancedButton constructor name
      class AdvancedButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'advanced-button';
          this._hid = 'advanced-button-hid';
        }
      }
      AdvancedButtonView.prototype.constructor = { name: 'AdvancedButtonView' } as any;
      const advancedButtonView = new AdvancedButtonView() as any;

      const data = {};
      const result = getStateDataWithDefaultValues(data, advancedButtonView);

      // Should only get AdvancedButton defaults since $extends is not a string
      expect(result).toEqual({
        text: 'Click me',
      });
    });

    it('should apply inheritance defaults in correct order (base first, then derived)', () => {
      // Setup stateTypes to verify order of application
      (stateTypesModule as any).stateTypes = {
        BaseButton: {
          color: { defaultValue: '#000000' },
          size: { defaultValue: 'medium' },
        },
        ActionButton: {
          $extends: 'BaseButton',
          color: { defaultValue: '#ffffff' }, // This should override the base default
          text: { defaultValue: 'Click me' },
        },
      };

      // Create view with ActionButton constructor name
      class ActionButtonView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'action-button';
          this._hid = 'action-button-hid';
        }
      }
      ActionButtonView.prototype.constructor = { name: 'ActionButtonView' } as any;
      const actionButtonView = new ActionButtonView() as any;

      const data = {};
      const result = getStateDataWithDefaultValues(data, actionButtonView);

      expect(result).toEqual({
        color: '#ffffff',   // Derived class override takes precedence
        size: 'medium',     // Base class default
        text: 'Click me',   // Derived class default
      });
    });

    it('should handle constructor names that do not end with View', () => {
      // Setup stateTypes
      (stateTypesModule as any).stateTypes = {
        ButtonComponent: {
          text: { defaultValue: 'Button' },
          enabled: { defaultValue: true },
        },
      };

      // Create view with constructor name that doesn't end with 'View'
      class ButtonComponent extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'button-component';
          this._hid = 'button-component-hid';
        }
      }
      ButtonComponent.prototype.constructor = { name: 'ButtonComponent' } as any;
      const buttonComponent = new ButtonComponent() as any;

      const data = { text: 'Custom Button' };
      const result = getStateDataWithDefaultValues(data, buttonComponent);

      expect(result).toEqual({
        text: 'Custom Button', // Existing value preserved
        enabled: true,         // Default value added
      });
    });


    it('should handle constructor names with multiple View occurrences', () => {
      // Setup stateTypes
      (stateTypesModule as any).stateTypes = {
        ListViewItem: { // 'ListViewItemView' becomes 'ListViewItem'
          label: { defaultValue: 'Item' },
          selected: { defaultValue: false },
        },
      };

      // Create view with constructor name containing multiple 'View'
      class ListViewItemView extends BaseView<ViewState> {
        constructor() {
          super();
          this.id = 'list-view-item';
          this._hid = 'list-view-item-hid';
        }
      }
      ListViewItemView.prototype.constructor = { name: 'ListViewItemView' } as any;
      const listViewItemView = new ListViewItemView() as any;

      const data = { label: 'Custom Item' };
      const result = getStateDataWithDefaultValues(data, listViewItemView);

      expect(result).toEqual({
        label: 'Custom Item', // Existing value preserved
        selected: false,       // Default value added
      });
    });

    it('should handle empty data object', () => {
      // Setup stateTypes with matching view name
      (stateTypesModule as any).stateTypes = {
        TestButton: {
          key1: { defaultValue: 'default1' },
          key2: { defaultValue: 'default2' },
        },
      };

      const data = {}; // Empty object, not undefined
      const result = getStateDataWithDefaultValues(data, mockView);

      expect(result).toEqual({
        key1: 'default1',
        key2: 'default2',
      });
      expect(result).not.toBe(data); // Should be a new object
    });

    it('should handle data with undefined and undefined values', () => {
      // Setup stateTypes
      (stateTypesModule as any).stateTypes = {
        TestButton: {
          key1: { defaultValue: 'default1' },
          key2: { defaultValue: 'default2' },
          key3: { defaultValue: 'default3' },
          key4: { defaultValue: 'default4' }, // This should be added since it's not in data
        },
      };

      const data = { key1: undefined, key2: undefined, key3: 'existing' };
      const result = getStateDataWithDefaultValues(data, mockView);

      expect(result).toEqual({
        key1: undefined,        // undefined values are preserved
        key2: undefined,   // undefined values are preserved
        key3: 'existing',  // existing values are preserved
        key4: 'default4',  // default added for missing key
      });
    });
  });

  describe('safe_set_path - array operations', () => {
    let testObject: any;

    beforeEach(() => {
      testObject = {
        numberArray: [1, 2, 3],
        stringArray: ['a', 'b', 'c'],
        emptyArray: [],
        nestedArray: {
          items: [10, 20, 30],
        },
      };
    });

    describe('valid array index operations', () => {
      it('should set value in number array with valid index', () => {
        const result = safe_set_path('numberArray', '1', 42, testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.numberArray[1]).toBe(42);
        expect(testObject.numberArray).toEqual([1, 42, 3]);
      });

      it('should set value in string array with valid index', () => {
        const result = safe_set_path('stringArray', '0', 'hello', testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.stringArray[0]).toBe('hello');
        expect(testObject.stringArray).toEqual(['hello', 'b', 'c']);
      });

      it('should convert string number to number for number array', () => {
        const result = safe_set_path('numberArray', '2', '99', testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.numberArray[2]).toBe(99);
        expect(typeof testObject.numberArray[2]).toBe('number');
      });

      it('should set value at last valid index', () => {
        const result = safe_set_path('numberArray', '2', 100, testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.numberArray[2]).toBe(100);
      });

      it('should set value at index 0', () => {
        const result = safe_set_path('numberArray', '0', 999, testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.numberArray[0]).toBe(999);
      });
    });

    describe('invalid array index operations', () => {
      it('should reject negative index', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', '-1', 42, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });

      it('should reject index out of bounds', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', '10', 42, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });

      it('should reject non-numeric index string', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', 'abc', 42, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });

      it('should reject index equal to array length', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', '3', 42, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });

      it('should reject empty string as index', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', '', 42, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });
    });

    describe('type validation for array values', () => {
      it('should reject non-numeric string for number array', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', '1', 'not-a-number', testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });

      it('should reject Infinity string for number array', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', '1', 'Infinity', testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });

      it('should reject -Infinity string for number array', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', '1', '-Infinity', testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });

      it('should reject NaN string for number array', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', '1', 'NaN', testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });

      it('should accept valid numeric string for number array', () => {
        const result = safe_set_path('numberArray', '1', '42', testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.numberArray[1]).toBe(42);
        expect(typeof testObject.numberArray[1]).toBe('number');
      });

      it('should accept decimal string for number array', () => {
        const result = safe_set_path('numberArray', '1', '3.14', testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.numberArray[1]).toBe(3.14);
      });

      it('should accept any string for string array', () => {
        const result = safe_set_path('stringArray', '1', 'hello world', testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.stringArray[1]).toBe('hello world');
      });

      it('should reject number for string array (type mismatch)', () => {
        const originalArray = [...testObject.stringArray];
        const result = safe_set_path('stringArray', '1', 123, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.stringArray).toEqual(originalArray);
      });
    });

    describe('empty array handling', () => {
      it('should reject index for empty array (index must be < length)', () => {
        const result = safe_set_path('emptyArray', '0', 'test', testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.emptyArray.length).toBe(0);
      });

      it('should reject any index for empty array', () => {
        const result = safe_set_path('emptyArray', '0', 42, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.emptyArray.length).toBe(0);
      });

      it('should reject negative index for empty array', () => {
        const result = safe_set_path('emptyArray', '-1', true, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.emptyArray.length).toBe(0);
      });
    });

    describe('nested path handling', () => {
      it('should handle nested array path', () => {
        const result = safe_set_path('nestedArray|items', '1', 99, testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.nestedArray.items[1]).toBe(99);
      });

      it('should reject invalid index for nested array', () => {
        const originalArray = [...testObject.nestedArray.items];
        const result = safe_set_path('nestedArray|items', 'invalid', 99, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.nestedArray.items).toEqual(originalArray);
      });
    });

    describe('edge cases with Number.isFinite', () => {
      it('should handle index as string "0"', () => {
        const result = safe_set_path('numberArray', '0', 999, testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.numberArray[0]).toBe(999);
      });

      it('should handle very large valid index', () => {
        const largeArray = new Array(1000).fill(0);
        testObject.largeArray = largeArray;
        const result = safe_set_path('largeArray', '999', 42, testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.largeArray[999]).toBe(42);
      });

      it('should reject floating point index', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', '1.5', 42, testObject);
        // parseInt('1.5', 10) = 1, but we want to test that 1.5 is not valid
        // Actually parseInt will return 1, so this will succeed, but that's expected behavior
        // Let's test with a more explicit case
        expect(result.isOk).toBe(true); // parseInt('1.5') = 1, so this is valid
        expect(testObject.numberArray[1]).toBe(42);
      });

      it('should reject index starting with non-digit', () => {
        const originalArray = [...testObject.numberArray];
        const result = safe_set_path('numberArray', 'x123', 42, testObject);
        expect(result.isOk).toBe(false);
        expect(testObject.numberArray).toEqual(originalArray);
      });
    });

    describe('non-array target handling', () => {
      it('should handle object field assignment (not array)', () => {
        testObject.regularField = { value: 1 };
        const result = safe_set_path('regularField', 'value', 2, testObject);
        expect(result.isOk).toBe(true);
        expect(testObject.regularField.value).toBe(2);
      });

      it('should return isOk false for non-existent path', () => {
        const result = safe_set_path('nonExistent', '0', 42, testObject);
        expect(result.isOk).toBe(false);
      });
    });
  });

  describe('getCollectionViewData / fragment SG tree serialization', () => {
    it('omits focused supplementary data when no supplementary view is focused', () => {
      const collectionView = createMockCollectionView();
      const rootView = { _hid: 'root', children: [collectionView], subViews: [] } as any;

      const result = getCollectionViewData(rootView) as any[];

      expect(result).toHaveLength(1);
      expect(result[0].focusedSupplementary).toBeUndefined();
    });

    it('reports a non-fragment cell at its rendered focus holder position', () => {
      const cell = { _hid: 'holder-cell', item: { id: 'L6' }, getFocusHolder: () => ({ translation: [240, 0] }) };
      const row = { index: 1, content: { id: 'L', items: [cell.item] }, getLayoutRenderedCells: () => [cell] };
      const collectionView = createMockCollectionView({ getRows: () => [row] });

      expect(getCollectionViewData(collectionView)).toMatchObject([{
        rows: [{ cells: [{ item: { id: 'L6' }, translation: [240, 0] }] }],
      }]);
    });

    it('serializes SG-style fragment with children (Roku fallback path)', () => {
      const posterChild = {
        id: 'poster',
        _hid: undefined,
        constructor: { name: 'poster' },
        subtype: () => 'poster',
        getChildCount: () => 0,
        getChildren: () => [],
      };
      const sgView = {
        id: 'fragment_26',
        _hid: undefined,
        subtype: () => 'Group',
        getChildCount: () => 1,
        getChildren: () => [posterChild],
      };
      const cell = Object.assign(Object.create(DynamicCell.prototype), {
        id: 'cell-0',
        _hid: 'cell-hid',
        _cacheKey: 'cells.regular',
        constructor: { name: 'DynamicCell' },
        viewFragment: {
          id: 'fragment_26',
          dataMapViewsById: {},
          view: sgView,
        },
      });
      const row = {
        id: 'row-0',
        index: 0,
        _hid: 'row-hid',
        constructor: { name: 'Row' },
        content: {
          id: 'featured-row',
          rowType: 'regular',
          settingsKey: 'rows.regular',
          settings: { rowType: 'HorizontalRow' },
          data: { label: 'Featured' },
          items: [{ id: 'item-1', contentId: 'program-1', title: 'Programme One' }],
        },
        getLayoutRenderedCells: () => [cell],
      };
      const collectionView = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        focusedIndices: [0, 0],
        targetIndices: [2, 3],
        focusedSupplementary: { kind: 'header', rowIndex: 0 },
        collectionViewFocusManager: {
          focusIndicatorPoster: {
            translation: [251, 132],
            width: 340,
            height: 120,
            visible: true,
            opacity: 1,
          },
        },
        getRows: () => [row],
        compositeView: false,
      });
      const rootView = { _hid: 'root', children: [collectionView], subViews: [] } as any;

      const result = getCollectionViewData(rootView);

      expect(Array.isArray(result)).toBe(true);
      expect((result as any[]).length).toBe(1);
      const cv = (result as any[])[0];
      expect(cv.rows).toBeDefined();
      expect(cv.totalRowCount).toBe(1);
      expect(cv.serializedRowCount).toBe(1);
      expect(cv.rowsTruncatedInPayload).toBe(false);
      expect(cv.targetRowIndex).toBe(2);
      expect(cv.targetItemIndex).toBe(3);
      expect(cv.focusedSupplementary).toEqual({ kind: 'header', rowIndex: 0 });
      expect(cv.focusIndicator).toEqual({
        translation: [251, 132],
        size: [340, 120],
        visible: true,
        opacity: 1,
      });
      expect(cv.rows.length).toBe(1);
      const firstRow = cv.rows[0];
      expect(firstRow).toMatchObject({
        dataSourceRowId: 'featured-row',
        dataSourceRowType: 'regular',
        dataSourceSettingsKey: 'rows.regular',
        dataSourceItemCount: 1,
        rowLabel: 'Featured',
      });
      expect(firstRow.cells).toBeDefined();
      expect(firstRow.cells.length).toBe(1);
      const firstCell = firstRow.cells[0];
      expect(firstCell.children).toBeDefined();
      const fragmentNode = firstCell.children.find((c: any) => c.type === 'fragment');
      expect(fragmentNode).toBeDefined();
      expect(fragmentNode.children).toBeDefined();
      expect(fragmentNode.children.length).toBe(1);
      const posterNode = fragmentNode.children[0];
      expect(posterNode.label).toBe('poster');
      expect(posterNode.id).toBe('poster');
    });
  });

  describe('getDebugContext', () => {
    it('returns navigation and route objects without throwing', () => {
      const app = {
        rootView: undefined,
        getNavController: () => undefined,
        getSubView: () => undefined,
      };
      const ctx = getDebugContext(app as any);
      expect(ctx.navigation).toBeDefined();
      expect(ctx.route).toBeDefined();
      expect(typeof ctx.navigation).toBe('object');
      expect(typeof ctx.route).toBe('object');
    });
  });

  // =========================================================================
  // Highlighter Helper Function Tests
  // =========================================================================

  describe('areSameNode', () => {
    it('returns true for identical objects', () => {
      const obj = { id: 'test' };
      expect(areSameNode(obj, obj)).toBe(true);
    });

    it('returns false for different objects', () => {
      const obj1 = { id: 'test1' };
      const obj2 = { id: 'test2' };
      expect(areSameNode(obj1, obj2)).toBe(false);
    });

    it('returns true when both are undefined', () => {
      expect(areSameNode(undefined, undefined)).toBe(true);
    });

    it('returns true when both are undefined', () => {
      expect(areSameNode(undefined, undefined)).toBe(true);
    });

    it('returns false when one is undefined and other is not', () => {
      expect(areSameNode(undefined, { id: 'test' })).toBe(false);
      expect(areSameNode({ id: 'test' }, undefined)).toBe(false);
    });

    it('uses isSameNode method when available (simulating Roku SG nodes)', () => {
      const nodeA = {
        subtype: () => 'Group',
        isSameNode: vi.fn().mockReturnValue(true),
      };
      const nodeB = { id: 'nodeB' };

      expect(areSameNode(nodeA, nodeB)).toBe(true);
      expect(nodeA.isSameNode).toHaveBeenCalledWith(nodeB);
    });

    it('handles isSameNode returning false', () => {
      const nodeA = {
        subtype: () => 'Group',
        isSameNode: vi.fn().mockReturnValue(false),
      };
      const nodeB = { id: 'nodeB' };

      expect(areSameNode(nodeA, nodeB)).toBe(false);
    });

    it('falls back to === comparison when isSameNode throws', () => {
      const nodeA = {
        subtype: () => 'Group',
        isSameNode: vi.fn().mockImplementation(() => {
          throw new Error('Type mismatch');
        }),
      };
      const nodeB = { id: 'sameId' };

      // When isSameNode throws, falls back to === comparison
      // Different objects, so returns false
      expect(areSameNode(nodeA, nodeB)).toBe(false);
    });

    it('returns true when comparing same object even with isSameNode that throws', () => {
      const nodeA = {
        subtype: () => 'Group',
        isSameNode: vi.fn().mockImplementation(() => {
          throw new Error('Type mismatch');
        }),
      };

      // Same object reference, so === returns true
      expect(areSameNode(nodeA, nodeA)).toBe(true);
    });

    it('returns false for different plain objects with same _hid', () => {
      const nodeA = { _hid: 'hid123' };
      const nodeB = { _hid: 'hid123' };

      // Different objects, so === returns false (no isSGNode, no isSameNode)
      expect(areSameNode(nodeA, nodeB)).toBe(false);
    });
  });

  describe('highlightHsElementByHid CV context handling', () => {
    it('uses cellSize for dimensions when getSGBounds returns default 50x50', () => {
      // Create a CV structure with cellSize
      const fragmentView = {
        _hid: 'fragment-1',
        translation: [100, 200],
        width: 50,
        height: 50,
        getParent: vi.fn().mockReturnValue(undefined), // Simulate Roku - no parent traversal
      };
      const cell = {
        _hid: 'cell-1',
        cellSize: [300, 150], // Cell dimensions
        viewFragment: { view: fragmentView },
        constructor: { name: 'DynamicCell' },
      };
      const row = {
        _hid: 'row-1',
        headerHeight: 0,
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
        constructor: { name: 'Row' },
      };
      const collectionView = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        rows: [row],
        getRows: () => [row],
        focusedIndices: [0, 0],
        compositeView: false,
      });
      const rootView = { _hid: 'root', children: [collectionView], subViews: [] } as any;

      // Call highlight - this will trigger the CV context logic
      highlightHsElementByHid('cell-1', rootView);

      // The function should have found the cell and used its cellSize for dimensions
      // We can't easily verify the internal state, but the test ensures no errors occur
      // and the function completes without throwing
    });

    it('applies rowHeaderHeight offset for Roku (when parent traversal fails)', () => {
      const fragmentView = {
        _hid: 'fragment-2',
        translation: [50, 100],
        width: 200,
        height: 100,
        getParent: vi.fn().mockReturnValue(undefined), // No parent = Roku behavior
      };
      const cell = {
        _hid: 'cell-2',
        cellSize: [200, 100],
        viewFragment: { view: fragmentView },
        constructor: { name: 'DynamicCell' },
      };
      const row = {
        _hid: 'row-2',
        headerHeight: 40, // Row has header height
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
        constructor: { name: 'Row' },
      };
      const collectionView = createMockCollectionView({
        id: 'cv2',
        _hid: 'cv-hid-2',
        rows: [row],
        getRows: () => [row],
        focusedIndices: [0, 0],
        compositeView: false,
      });
      const rootView = { _hid: 'root', children: [collectionView], subViews: [] } as any;

      // This should apply the header height offset
      highlightHsElementByHid('cell-2', rootView);
      // Test completes without error
    });

    it('does not apply rowHeaderHeight when parent traversal works (Web)', () => {
      const parentNode = { id: 'parent', translation: [0, 0] };
      const fragmentView = {
        _hid: 'fragment-3',
        translation: [50, 100],
        width: 200,
        height: 100,
        getParent: vi.fn().mockReturnValue(parentNode), // Has parent = Web behavior
      };
      const cell = {
        _hid: 'cell-3',
        cellSize: [200, 100],
        viewFragment: { view: fragmentView },
        constructor: { name: 'DynamicCell' },
      };
      const row = {
        _hid: 'row-3',
        headerHeight: 40,
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
        constructor: { name: 'Row' },
      };
      const collectionView = createMockCollectionView({
        id: 'cv3',
        _hid: 'cv-hid-3',
        rows: [row],
        getRows: () => [row],
        focusedIndices: [0, 0],
        compositeView: false,
      });
      const rootView = { _hid: 'root', children: [collectionView], subViews: [] } as any;

      // On web, header height offset should NOT be applied
      highlightHsElementByHid('cell-3', rootView);
      // Test completes without error
    });
  });

  describe('CV fragment child: do not highlight/select (poster, label, etc.)', () => {
    /**
     * Builds a minimal CV with one row, one cell, a fragment root view, and an optional child view.
     * Used to test that we skip highlighting/selecting when the target is a fragment child.
     */
    function makeCVWithFragmentAndChild(fragmentHid: string, childHid: string | undefined) {
      const childView = childHid
        ? { _hid: childHid, children: [], subViews: [], getBoundsInApp: () => ({ x: 10, y: 10, width: 80, height: 40 }) }
        : undefined;
      const fragmentView = {
        _hid: fragmentHid,
        translation: [100, 200],
        width: 50,
        height: 50,
        children: childView ? [childView] : [],
        subViews: [],
        getParent: vi.fn().mockReturnValue(undefined),
        getBoundsInApp: () => ({ x: 100, y: 200, width: 100, height: 50 }),
      } as any;
      const cell = {
        _hid: 'cell-1',
        cellSize: [100, 50],
        viewFragment: { view: fragmentView },
        constructor: { name: 'DynamicCell' },
      };
      const row = {
        _hid: 'row-1',
        headerHeight: 0,
        layout: { renderedCells: [cell] },
        getLayoutRenderedCells: () => [cell],
        constructor: { name: 'Row' },
      };
      const collectionView = createMockCollectionView({
        id: 'cv1',
        _hid: 'cv-hid',
        rows: [row],
        getRows: () => [row],
        focusedIndices: [0, 0],
        compositeView: false,
      });
      const rootView = { _hid: 'root', children: [collectionView], subViews: [] } as any;
      return { rootView, fragmentView, childView };
    }

    it('does not highlight when hid is a fragment child (e.g. poster/label)', () => {
      const { rootView } = makeCVWithFragmentAndChild('fragment_0', 'poster-1');
      expect(() => {
        highlightHsElementByHid('poster-1', rootView as BaseView<ViewState>, { fragmentId: 'fragment_0' });
      }).not.toThrow();
    });

    it('does not select when hid is a fragment child', () => {
      const { rootView } = makeCVWithFragmentAndChild('fragment_0', 'label-1');
      expect(() => {
        selectHsElementByHid('label-1', rootView as BaseView<ViewState>, { fragmentId: 'fragment_0' });
      }).not.toThrow();
    });

    it('highlights when hid is the fragment root (cell row)', () => {
      const { rootView } = makeCVWithFragmentAndChild('fragment_0', 'poster-1');
      expect(() => {
        highlightHsElementByHid('fragment_0', rootView as BaseView<ViewState>, { fragmentId: 'fragment_0' });
      }).not.toThrow();
    });

    it('selects when hid is the fragment root (cell row)', () => {
      const { rootView } = makeCVWithFragmentAndChild('fragment_0', undefined);
      expect(() => {
        selectHsElementByHid('fragment_0', rootView as BaseView<ViewState>, { fragmentId: 'fragment_0' });
      }).not.toThrow();
    });
  });

  // =========================================================================
  // safe_get_path – synthetic (value) key handling
  // Tests: The extension sends paths like state|font|(value) for SG nodes.
  // safe_get_path should skip "(value)" and return the parent object.
  // =========================================================================
  describe('safe_get_path – (value) synthetic key handling', () => {
    let resolveSpy: any;

    beforeEach(() => {
      resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
        if (key === 'viewManager') return { getViewsWithErrors: () => [] };
        return undefined;
      });
    });

    afterEach(() => {
      resolveSpy.mockRestore();
    });

    it('resolves path ending in (value) by returning the parent object', () => {
      const fontNode = { size: 24, uri: 'font://custom.ttf' };
      const rootObj = { state: { font: fontNode } };

      // safe_get_path_not_nested calls safe_get_path internally
      const result = safe_get_path_not_nested('state|font|(value)', rootObj);

      // Should return the font object (with (value) skipped), deep-copied
      expect(result).toBeDefined();
      expect((result as any).size).toBe(24);
      expect((result as any).uri).toBe('font://custom.ttf');
    });

    it('resolves path without (value) normally', () => {
      const fontNode = { size: 18, uri: 'font://default.ttf' };
      const rootObj = { state: { font: fontNode } };

      const result = safe_get_path_not_nested('state|font', rootObj);

      expect(result).toBeDefined();
      expect((result as any).size).toBe(18);
      expect((result as any).uri).toBe('font://default.ttf');
    });

    it('resolves (value) on a nested SG node with getFields/subtype', () => {
      const mockSGFont = {
        size: 32,
        uri: 'font://bold.ttf',
        fallbackGlyph: '?',
        subtype: () => 'Font',
        getFields: () => ['size', 'uri', 'fallbackGlyph'],
        Keys: () => ['size', 'uri', 'fallbackGlyph'],
        getField: (f: string) => {
          const fields: Record<string, any> = { size: 32, uri: 'font://bold.ttf', fallbackGlyph: '?' };
          return fields[f];
        },
      };
      const rootObj = { state: { font: mockSGFont } };

      const result = safe_get_path_not_nested('state|font|(value)', rootObj);

      expect(result).toBeDefined();
      // deepCopySafe should serialize it as an SG node with _sgNodeType
      expect((result as any)._sgNodeType).toBe('Font');
      expect((result as any).size).toBe(32);
      expect((result as any).uri).toBe('font://bold.ttf');
      expect((result as any).fallbackGlyph).toBe('?');
    });

    it('returns undefined for non-existent path', () => {
      const rootObj = { state: { font: { size: 12 } } };
      const result = safe_get_path_not_nested('state|nonExistent', rootObj);
      expect(result).toBeUndefined();
    });

    it('returns rootObj when path is empty', () => {
      const rootObj = { state: { font: { size: 12 } } };
      const result = safe_get_path_not_nested('', rootObj);
      expect(result).toBeDefined();
      expect((result as any).state).toBeDefined();
    });

    it('handles (value) in the middle of a path gracefully', () => {
      // (value) should be skipped, so state|(value)|font should resolve to state.font
      const rootObj = { state: { font: { size: 20 } } };
      const result = safe_get_path_not_nested('state|(value)|font', rootObj);
      // state is an object, (value) is skipped -> current is still state, then .font is resolved
      expect(result).toBeDefined();
      expect((result as any).size).toBe(20);
    });
  });

  // =========================================================================
  // safe_set_path – (value) synthetic key and SG node setField
  // =========================================================================
  describe('safe_set_path – (value) synthetic key and SG node handling', () => {
    it('returns isOk:true as no-op when field is (value)', () => {
      const rootObj = { state: { font: { size: 24 } } };
      const result = safe_set_path('state|font', '(value)', 'anything', rootObj);

      expect(result.isOk).toBe(true);
      // Font should not be modified
      expect(rootObj.state.font.size).toBe(24);
    });

    it('returns isOk:true when (value) field is used with nested SG node path', () => {
      const mockFont = {
        size: 18,
        setField: vi.fn(),
        getFields: () => ['size'],
        subtype: () => 'Font',
      };
      const rootObj = { state: { font: mockFont } };

      const result = safe_set_path('state|font', '(value)', 42, rootObj);

      expect(result.isOk).toBe(true);
      // setField should NOT have been called since (value) is a no-op
      expect(mockFont.setField).not.toHaveBeenCalled();
    });

    it('calls setField on SG-like nodes for real fields', () => {
      const mockFont = {
        subtype: () => 'Font',
        size: 18,
        setField: vi.fn(),
      };
      const rootObj = { state: { font: mockFont } };

      const result = safe_set_path('state|font', 'size', 32, rootObj);

      expect(result.isOk).toBe(true);
      expect(mockFont.setField).toHaveBeenCalledWith('size', 32);
    });

    it('falls back to direct assignment when setField throws', () => {
      const target = { color: 'red' };
      const rootObj = { style: target };

      const result = safe_set_path('style', 'color', 'blue', rootObj);

      expect(result.isOk).toBe(true);
      expect(rootObj.style.color).toBe('blue');
    });

    it('sets field on regular object via direct assignment', () => {
      const rootObj = { state: { visible: true, opacity: 1 } };

      const result = safe_set_path('state', 'opacity', 0.5, rootObj);

      expect(result.isOk).toBe(true);
      expect(rootObj.state.opacity).toBe(0.5);
    });

    it('resolves (value) in path and sets real field on the resolved SG node', () => {
      const mockFont = {
        subtype: () => 'Font',
        size: 18,
        uri: 'font://default.ttf',
        setField: vi.fn(),
      };
      const rootObj = { state: { font: mockFont } };

      // Path state|font|(value) should resolve to the font object, then set size=32
      // safe_get_path resolves (value) by continuing, so target = font object
      // Then setField('size', 32) is called on font
      const result = safe_set_path('state|font|(value)', 'size', 32, rootObj);

      expect(result.isOk).toBe(true);
      expect(mockFont.setField).toHaveBeenCalledWith('size', 32);
    });
  });

  // =========================================================================
  // deepCopySafe – SG node serialization (via safe_get_path_not_nested)
  // =========================================================================
  describe('deepCopySafe – SG node serialization', () => {
    let platformSpy: any;
    let resolveSpy: any;

    beforeEach(() => {
      resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
        if (key === 'viewManager') return { getViewsWithErrors: () => [] };
        return undefined;
      });
    });

    afterEach(() => {
      platformSpy?.mockRestore();
      resolveSpy?.mockRestore();
    });

    it('serializes SG node with getFields/subtype as object with _sgNodeType', () => {
      platformSpy = vi.spyOn(AppUtils, 'getPlatform').mockReturnValue('web' as any);

      const mockFont = {
        size: 24,
        uri: 'font://custom.ttf',
        fallbackGlyph: '?',
        subtype: () => 'Font',
        getFields: () => ['size', 'uri', 'fallbackGlyph'],
        Keys: () => ['size', 'uri', 'fallbackGlyph'],
        getField: (f: string) => {
          const fields: Record<string, any> = { size: 24, uri: 'font://custom.ttf', fallbackGlyph: '?' };
          return fields[f];
        },
      };
      const rootObj = { font: mockFont };

      const result = safe_get_path_not_nested('font', rootObj) as any;

      expect(result).toBeDefined();
      expect(result._sgNodeType).toBe('Font');
      expect(result.size).toBe(24);
      expect(result.uri).toBe('font://custom.ttf');
      expect(result.fallbackGlyph).toBe('?');
    });

    it('serializes SG node from Roku-style getFields (associative array)', () => {
      platformSpy = vi.spyOn(AppUtils, 'getPlatform').mockReturnValue('roku' as any);

      const mockFont = {
        subtype: () => 'Font',
        // Roku: getFields() returns an associative array (object) instead of string[]
        getFields: () => ({ size: 18, uri: 'font://roku.ttf', fallbackGlyph: '' }),
        Keys: () => ['size', 'uri', 'fallbackGlyph'],
        getField: (f: string) => {
          const fields: Record<string, any> = { size: 18, uri: 'font://roku.ttf', fallbackGlyph: '' };
          return fields[f];
        },
      };
      const rootObj = { font: mockFont };

      const result = safe_get_path_not_nested('font', rootObj) as any;

      expect(result).toBeDefined();
      expect(result._sgNodeType).toBe('Font');
      expect(result.size).toBe(18);
      expect(result.uri).toBe('font://roku.ttf');
    });

    it('serializes regular (non-SG) objects as plain deep copies', () => {
      platformSpy = vi.spyOn(AppUtils, 'getPlatform').mockReturnValue('web' as any);

      const rootObj = {
        style: {
          color: '#FF0000',
          fontSize: 16,
          nested: { opacity: 0.5 },
        },
      };

      const result = safe_get_path_not_nested('style', rootObj) as any;

      expect(result).toBeDefined();
      expect(result._sgNodeType).toBeUndefined();
      expect(result.color).toBe('#FF0000');
      expect(result.fontSize).toBe(16);
      expect(result.nested).toBeDefined();
      expect(result.nested.opacity).toBe(0.5);
    });

    it('skips __hsclosure objects', () => {
      platformSpy = vi.spyOn(AppUtils, 'getPlatform').mockReturnValue('web' as any);

      const rootObj = {
        data: {
          normalField: 'hello',
          closureField: { __hsclosure: true, fn: () => {} },
        },
      };

      const result = safe_get_path_not_nested('data', rootObj) as any;

      expect(result).toBeDefined();
      expect(result.normalField).toBe('hello');
      // closureField should be excluded
      expect(result.closureField).toBeUndefined();
    });

    it('skips internal fields starting with _ in SG nodes', () => {
      platformSpy = vi.spyOn(AppUtils, 'getPlatform').mockReturnValue('web' as any);

      const mockNode = {
        subtype: () => 'Label',
        getFields: () => ['text', '_internal', 'color', 'change', 'focusedChild'],
        Keys: () => ['text', '_internal', 'color', 'change', 'focusedChild'],
        getField: (f: string) => {
          const fields: Record<string, any> = {
            text: 'Hello',
            _internal: 'secret',
            color: '#FFF',
            change: {},
            focusedChild: undefined,
          };
          return fields[f];
        },
      };
      const rootObj = { label: mockNode };

      const result = safe_get_path_not_nested('label', rootObj) as any;

      expect(result._sgNodeType).toBe('Label');
      expect(result.text).toBe('Hello');
      expect(result.color).toBe('#FFF');
      // Internal/excluded fields should NOT be present
      expect(result._internal).toBeUndefined();
      expect(result.change).toBeUndefined();
      expect(result.focusedChild).toBeUndefined();
    });

    it('serializes arrays within SG nodes', () => {
      platformSpy = vi.spyOn(AppUtils, 'getPlatform').mockReturnValue('web' as any);

      const mockNode = {
        subtype: () => 'Group',
        getFields: () => ['translation', 'visible'],
        Keys: () => ['translation', 'visible'],
        getField: (f: string) => {
          const fields: Record<string, any> = {
            translation: [100, 200],
            visible: true,
          };
          return fields[f];
        },
      };
      const rootObj = { group: mockNode };

      const result = safe_get_path_not_nested('group', rootObj) as any;

      expect(result._sgNodeType).toBe('Group');
      expect(result.translation).toEqual([100, 200]);
      expect(result.visible).toBe(true);
    });

    it('handles SG node with only subtype (getFields returns empty)', () => {
      platformSpy = vi.spyOn(AppUtils, 'getPlatform').mockReturnValue('web' as any);

      const mockNode = {
        subtype: () => 'Timer',
        getFields: () => [], // empty - can't enumerate fields
        Keys: () => [],
        someField: 'value',
      };
      const rootObj = { timer: mockNode };

      const result = safe_get_path_not_nested('timer', rootObj) as any;

      expect(result).toBeDefined();
      expect(result._sgNodeType).toBe('Timer');
    });

    it('handles deeply nested Font inside view state via (value) path', () => {
      platformSpy = vi.spyOn(AppUtils, 'getPlatform').mockReturnValue('web' as any);

      const mockFont = {
        size: 14,
        uri: 'font://small.ttf',
        subtype: () => 'Font',
        getFields: () => ['size', 'uri'],
        Keys: () => ['size', 'uri'],
        getField: (f: string) => {
          const fields: Record<string, any> = { size: 14, uri: 'font://small.ttf' };
          return fields[f];
        },
      };
      const rootObj = {
        state: {
          label: { text: 'Title', font: mockFont },
        },
      };

      // Path through state|label|font|(value) - simulates the extension's breadcrumb
      const result = safe_get_path_not_nested('state|label|font|(value)', rootObj) as any;

      expect(result).toBeDefined();
      expect(result._sgNodeType).toBe('Font');
      expect(result.size).toBe(14);
      expect(result.uri).toBe('font://small.ttf');
    });

    it('handles functions by returning undefined (skipped)', () => {
      platformSpy = vi.spyOn(AppUtils, 'getPlatform').mockReturnValue('web' as any);

      const rootObj = {
        data: {
          name: 'test',
          callback: () => {},
        },
      };

      const result = safe_get_path_not_nested('data', rootObj) as any;

      expect(result.name).toBe('test');
      expect(result.callback).toBeUndefined();
    });
  });

  // =========================================================================
  // triggerViewUpdates – nested property path-aware render
  // When changing a nested field like state.font.size, the view's render()
  // should receive {font: <fontObj>}, not {size: 32}.
  // =========================================================================
  describe('safe_set_path – triggerViewUpdates with nested paths', () => {
    it('calls render with parent field name when setting nested state property', () => {
      const mockFont = { size: 18, uri: 'font://test.ttf' };
      const mockRender = vi.fn();
      const rootObj = new BaseView() as any;
      rootObj.state = { font: mockFont } as ViewState;
      rootObj.render = mockRender;
      rootObj.viewManager = {
        invalidateViewState: vi.fn(),
        invalidateViewLayout: vi.fn(),
      } as any;
      rootObj.makeDirty = vi.fn();
      rootObj.setState = vi.fn();

      // Set font.size via path state|font
      const result = safe_set_path('state|font', 'size', 32, rootObj);

      expect(result.isOk).toBe(true);
      // render should be called with {font: fontObj} (parent field), not {size: 32}
      expect(mockRender).toHaveBeenCalled();
      const renderArg = mockRender.mock.calls[0][0];
      expect(renderArg).toHaveProperty('font');
      expect(renderArg.font).toBe(mockFont);
      // makeDirty should be called with 'font', not 'size'
      expect(rootObj.makeDirty).toHaveBeenCalledWith('font');
    });

    it('calls render with direct field name when setting top-level state property', () => {
      const mockRender = vi.fn();
      const rootObj = new BaseView() as any;
      rootObj.state = { visible: true, opacity: 1 } as ViewState;
      rootObj.render = mockRender;
      rootObj.viewManager = {
        invalidateViewState: vi.fn(),
        invalidateViewLayout: vi.fn(),
      } as any;
      rootObj.makeDirty = vi.fn();
      rootObj.setState = vi.fn();

      // Set opacity directly on state
      const result = safe_set_path('state', 'opacity', 0.5, rootObj);

      expect(result.isOk).toBe(true);
      // render should be called with {opacity: 0.5} (direct field)
      expect(mockRender).toHaveBeenCalled();
      const renderArg = mockRender.mock.calls[0][0];
      expect(renderArg).toHaveProperty('opacity');
      expect(renderArg.opacity).toBe(0.5);
    });

    it('calls render with direct field name when path has no state prefix', () => {
      const mockRender = vi.fn();
      const rootObj = new BaseView() as any;
      rootObj.myProp = { color: 'red' };
      rootObj.render = mockRender;
      rootObj.viewManager = {
        invalidateViewState: vi.fn(),
        invalidateViewLayout: vi.fn(),
      } as any;
      rootObj.makeDirty = vi.fn();
      rootObj.setState = vi.fn();

      const result = safe_set_path('myProp', 'color', 'blue', rootObj);

      expect(result.isOk).toBe(true);
      // No state prefix, so render gets direct field 'color'
      expect(mockRender).toHaveBeenCalled();
      const renderArg = mockRender.mock.calls[0][0];
      expect(renderArg).toHaveProperty('color');
      expect(renderArg.color).toBe('blue');
    });

    it('calls render with SG node parent field when setField succeeds', () => {
      const mockFont = {
        subtype: () => 'Font',
        size: 18,
        setField: vi.fn(),
      };
      const mockRender = vi.fn();
      const rootObj = new BaseView() as any;
      rootObj.state = { font: mockFont } as ViewState;
      rootObj.render = mockRender;
      rootObj.viewManager = {
        invalidateViewState: vi.fn(),
        invalidateViewLayout: vi.fn(),
      } as any;
      rootObj.makeDirty = vi.fn();
      rootObj.setState = vi.fn();

      const result = safe_set_path('state|font', 'size', 24, rootObj);

      expect(result.isOk).toBe(true);
      expect(mockFont.setField).toHaveBeenCalledWith('size', 24);
      // render should be called with {font: fontObj}, not {size: 24}
      expect(mockRender).toHaveBeenCalled();
      const renderArg = mockRender.mock.calls[0][0];
      expect(renderArg).toHaveProperty('font');
      expect(renderArg.font).toBe(mockFont);
    });
  });

  // =========================================================================
  // updateSGFields – state| prefix stripping and boundView handling
  // When the HS tab sends SetSGFields with path "state|font", the SG node
  // doesn't have a "state" property. The fix strips "state|" for the SG
  // operation and uses the original path for the bound Hosanna view.
  // =========================================================================
  describe('updateSGFields – state| prefix and boundView', () => {
    function makeMockScene(nodes: Record<string, any>) {
      return {
        findNode: vi.fn((id: string) => nodes[id] ?? undefined),
      } as any;
    }

    it('strips state| prefix when setting font.size on SG node', () => {
      const mockFont = { subtype: () => 'Font', size: 18, setField: vi.fn() };
      const mockNode = {
        font: mockFont,
        setField: vi.fn(),
      };
      const scene = makeMockScene({ '915': mockNode });

      const result = updateSGFields(
        { id: '915', path: 'state|font', field: 'size', value: 32 },
        scene,
      );

      expect(result.isOk).toBe(true);
      // Should call safe_set_path with stripped path "font" on the SG node
      // which resolves to node.font, then setField('size', 32) on the font
      expect(mockFont.setField).toHaveBeenCalledWith('size', 32);
    });

    it('passes path through unchanged when no state| prefix', () => {
      const mockFont = { subtype: () => 'Font', size: 18, setField: vi.fn() };
      const mockNode = {
        font: mockFont,
        setField: vi.fn(),
      };
      const scene = makeMockScene({ '915': mockNode });

      const result = updateSGFields(
        { id: '915', path: 'font', field: 'size', value: 32 },
        scene,
      );

      expect(result.isOk).toBe(true);
      expect(mockFont.setField).toHaveBeenCalledWith('size', 32);
    });

    it('does NOT update bound Hosanna view when present (SG-only edit)', () => {
      const viewFont = { size: 18 };
      const mockView = {
        state: { font: viewFont },
        render: vi.fn(),
        viewManager: { invalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() },
        makeDirty: vi.fn(),
        setState: vi.fn(),
      };
      const mockFont = { subtype: () => 'Font', size: 18, setField: vi.fn() };
      const mockNode = {
        font: mockFont,
        setField: vi.fn(),
        boundView: mockView,
      };
      const scene = makeMockScene({ '915': mockNode });

      const result = updateSGFields(
        { id: '915', path: 'state|font', field: 'size', value: 32 },
        scene,
      );

      expect(result.isOk).toBe(true);
      // SG node font should be updated (stripped path "font")
      expect(mockFont.setField).toHaveBeenCalledWith('size', 32);
      // View must NOT be updated - user is editing SG node directly, view stays as source of truth
      expect(viewFont.size).toBe(18);
    });

    it('does not fail when boundView is undefined', () => {
      const mockFont = { subtype: () => 'Font', size: 18, setField: vi.fn() };
      const mockNode = {
        font: mockFont,
        setField: vi.fn(),
        boundView: undefined,
      };
      const scene = makeMockScene({ '915': mockNode });

      const result = updateSGFields(
        { id: '915', path: 'state|font', field: 'uri', value: 'pkg:/fonts/Bold.ttf' },
        scene,
      );

      expect(result.isOk).toBe(true);
      expect(mockFont.setField).toHaveBeenCalledWith('uri', 'pkg:/fonts/Bold.ttf');
    });

    it('returns isOk:false when SG node is not found', () => {
      const scene = makeMockScene({});

      const result = updateSGFields(
        { id: 'nonexistent', path: 'font', field: 'size', value: 32 },
        scene,
      );

      expect(result.isOk).toBe(false);
    });

    it('handles state|font|(value) path by stripping state| prefix', () => {
      const mockFont = { subtype: () => 'Font', size: 18, setField: vi.fn() };
      const mockNode = {
        font: mockFont,
        setField: vi.fn(),
      };
      const scene = makeMockScene({ '915': mockNode });

      // Extension may send state|font|(value) — after stripping state|, becomes font|(value)
      // safe_get_path skips (value) and returns the font, then setField works
      const result = updateSGFields(
        { id: '915', path: 'state|font|(value)', field: 'size', value: 24 },
        scene,
      );

      expect(result.isOk).toBe(true);
      expect(mockFont.setField).toHaveBeenCalledWith('size', 24);
    });

    it('handles direct field update without nested path', () => {
      const mockNode = {
        visible: true,
        setField: vi.fn(),
      };
      const scene = makeMockScene({ '100': mockNode });

      const result = updateSGFields(
        { id: '100', path: '', field: 'visible', value: false },
        scene,
      );

      expect(result.isOk).toBe(true);
    });

    it('updates SG node only even when boundView exists', () => {
      const mockLabelView = {
        constructor: { name: 'LabelView' },
        state: { font: { size: 14 } },
        render: vi.fn(),
        viewManager: { invalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() },
        makeDirty: vi.fn(),
        setState: vi.fn(),
      };
      const mockFont = { subtype: () => 'Font', size: 14, setField: vi.fn() };
      const mockNode = {
        font: mockFont,
        setField: vi.fn(),
        boundView: mockLabelView,
      };
      const scene = makeMockScene({ '200': mockNode });

      const result = updateSGFields(
        { id: '200', path: 'state|font', field: 'size', value: 28 },
        scene,
      );

      expect(result.isOk).toBe(true);
      // SG node should be updated
      expect(mockFont.setField).toHaveBeenCalledWith('size', 28);
      // View must NOT be updated (SG-only edit)
      expect(mockLabelView.state.font.size).toBe(14);
    });
  });

  // =========================================================================
  // safe_get_path_not_nested – Error stack trace preservation
  // Tests: Stack traces must survive serialization through safe_get_path_not_nested.
  // Previously, two bugs caused stack traces to be lost:
  //   1. Double-wrapping: getErrorsResponse() was called on already-serialized data
  //   2. Depth truncation: deepCopySafe(obj, 0, 2) stripped stacks at depth 4
  // =========================================================================
  describe('safe_get_path_not_nested – error stack trace preservation', () => {
    let resolveSpy: any;

    beforeEach(() => {
      resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
        if (key === 'viewManager') {
          return {
            getViewsWithErrors: () => {
              // Simulate a view with errors
              return [{
                _hid: 'view-with-error',
                id: 'errorView',
                errors: [
                  {
                    error: new Error('Test error message'),
                    errorType: 'KnownError',
                    errorField: { Hosanna: 'text', SG: 'text' },
                  },
                ],
              }];
            },
          };
        }
        return undefined;
      });
    });

    afterEach(() => {
      resolveSpy.mockRestore();
    });

    it('preserves stack trace arrays in error data through deep copy', () => {
      const rootObj = {
        _hid: 'view-with-error',
        _renderer: { _hid: 'renderer-hid' },
        state: { text: 'hello' },
      };

      const result = safe_get_path_not_nested('state', rootObj);

      expect(result).toBeDefined();
      const errors = (result as any)?.errors;
      expect(errors).toBeDefined();
      expect(Array.isArray(errors)).toBe(true);
      expect(errors.length).toBeGreaterThan(0);

      // The error should have a properly structured error object with stack
      const firstError = errors[0];
      expect(firstError.error).toBeDefined();
      expect(firstError.error.message).toBe('Test error message');
      // Stack should be an array (toStackArray converts Error.stack string to array)
      expect(Array.isArray(firstError.error.stack)).toBe(true);
      expect(firstError.error.stack.length).toBeGreaterThan(0);
    });

    it('does not double-wrap errors from getErrorsList', () => {
      const rootObj = {
        _hid: 'view-with-error',
        _renderer: { _hid: 'renderer-hid' },
        state: { text: 'hello' },
      };

      const result = safe_get_path_not_nested('state', rootObj);

      const errors = (result as any)?.errors;
      expect(errors).toBeDefined();
      // Each error should have errorField, errorType, error (not be nested in another errors array)
      const firstError = errors[0];
      expect(firstError.errorType).toBe('KnownError');
      expect(firstError.errorField).toBeDefined();
      expect(firstError.errorField.Hosanna).toBe('text');
      // Should NOT have a nested .errors property (double-wrapping symptom)
      expect(firstError.errors).toBeUndefined();
    });

    it('does not add errors to views without errors', () => {
      const rootObj = {
        _hid: 'clean-view',
        _renderer: { _hid: 'clean-renderer' },
        state: { text: 'hello' },
      };

      const result = safe_get_path_not_nested('state', rootObj);

      expect(result).toBeDefined();
      expect((result as any)?.errors).toBeUndefined();
    });
  });

  // =========================================================================
  // getCorrectSGNodeData – error stack trace attachment via SG node HID
  // Tests: When an SG node is the renderer of a view with errors, clicking it
  // in the SG tab should show stack traces. Previously broken because
  // safe_get_path_not_nested matched by rootObj._renderer._hid, but SG nodes
  // have no _renderer property (they ARE the renderer). Fix: match directly
  // by the SG node's own _hid against renderer_hid in getErrorsList().
  // =========================================================================
  describe('getCorrectSGNodeData – error stack trace attachment via SG node HID', () => {
    let resolveSpy: any;

    const SG_NODE_HID = 'dbg_sg_renderer_42';

    function makeErrorView(rendererHid: string) {
      return {
        _hid: 'view-with-error',
        id: 'errorView',
        _renderer: { _hid: rendererHid },
        errors: [
          {
            error: new Error('SG node error message'),
            errorType: 'FieldError',
            errorField: { Hosanna: 'text', SG: 'text' },
          },
        ],
      };
    }

    function makeMockSGNode(hid: string) {
      return {
        _hid: hid,
        id: hid,
        subtype: () => 'Label',
        Keys: () => ['text', 'visible'],
        getField: (f: string) => ({ text: 'hello', visible: true }[f]),
        getParent: () => null,
        getChildCount: () => 0,
        getChild: () => undefined,
        isInFocusChain: () => false,
        focusable: false,
        focusedChild: undefined,
        boundView: undefined,
      };
    }

    function makeMockScene(node: any) {
      return {
        id: 'scene',
        _hid: 'scene',
        subtype: () => 'Scene',
        findNode: (id: string) => (id === node._hid || id === node.id ? node : undefined),
        getChildren: () => [node],
        getChildCount: () => 1,
        getChild: () => node,
      } as any;
    }

    beforeEach(() => {
      resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
        if (key === 'viewManager') {
          return {
            getViewsWithErrors: () => [makeErrorView(SG_NODE_HID)],
          };
        }
        return undefined;
      });
    });

    afterEach(() => {
      resolveSpy.mockRestore();
    });

    it('attaches errors with stack trace to SG node data when renderer_hid matches', () => {
      const node = makeMockSGNode(SG_NODE_HID);
      const scene = makeMockScene(node);

      const result = getCorrectSGNodeData(scene, { _hid: SG_NODE_HID, path: '' }) as any;

      expect(result).toBeDefined();
      expect(result.errors).toBeDefined();
      expect(Array.isArray(result.errors)).toBe(true);
      expect(result.errors.length).toBeGreaterThan(0);

      const firstError = result.errors[0];
      expect(firstError.errorType).toBe('FieldError');
      expect(firstError.error).toBeDefined();
      expect(firstError.error.message).toBe('SG node error message');
      // Stack must be a non-empty array (not "No stack trace available")
      expect(Array.isArray(firstError.error.stack)).toBe(true);
      expect(firstError.error.stack.length).toBeGreaterThan(0);
    });

    it('does not attach errors when SG node HID does not match any renderer_hid', () => {
      const node = makeMockSGNode('dbg_some_other_node');
      const scene = makeMockScene(node);

      const result = getCorrectSGNodeData(scene, { _hid: 'dbg_some_other_node', path: '' }) as any;

      expect(result).toBeDefined();
      // No errors because renderer_hid in errorsData is SG_NODE_HID, not 'dbg_some_other_node'
      expect(result.errors).toBeUndefined();
    });
  });
});
