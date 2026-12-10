/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from './test-utils';
mockPlatformModules();

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { printCVTree, type IAppDebugContext, type IPrintTreeOptions } from './app-debug-utils';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { BaseView } from '../views/lib/BaseView';
import { ViewState } from '../views/lib/view-api';

const mockFindCollectionViewInstances = vi.fn();
const mockGetDebuggerHid = vi.fn();

vi.mock('./debugger/remote-debug-cv', () => ({
  findCollectionViewInstances: (...args: unknown[]) => mockFindCollectionViewInstances(...args),
  findViewByHidInCollectionView: vi.fn(),
}));

vi.mock('./debugger/remote-debug-utils', () => ({
  getDebuggerHid: (v: unknown) => mockGetDebuggerHid(v),
}));

declare function GetGlobalAA(): { __hs_container?: { app?: IAppDebugContext; viewManager?: { rootView?: BaseView<ViewState> } } } | undefined;

describe('printCVTree', () => {
  let consoleInfoSpy: ReturnType<typeof vi.spyOn>;
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;
  let mockApp: IAppDebugContext;
  let mockRootView: BaseView<ViewState>;
  let mockCV: CollectionViewView;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    mockRootView = {
      id: 'root',
      _hid: 'root-hid',
      children: [],
    } as unknown as BaseView<ViewState>;

    mockApp = {
      rootView: mockRootView,
      scene: {} as any,
      focusManager: {} as any,
      dialogManager: {} as any,
      restoreLostFocus: vi.fn().mockReturnValue(mockRootView),
    } as unknown as IAppDebugContext;

    mockCV = {
      id: 'cv-1',
      _hid: 'cv-hid-1',
      focusedIndices: [0, 1],
      getRows: vi.fn().mockReturnValue([]),
    } as unknown as CollectionViewView;

    mockGetDebuggerHid.mockImplementation((v: any) => v?._hid ?? v?.id);
  });

  describe('when root CollectionView is provided', () => {
    it('should print the single CV tree and return output', () => {
      const result = printCVTree(mockCV);

      expect(result).toContain('[App Debug] CollectionView Tree:');
      expect(result).toContain('CollectionView');
      expect(consoleInfoSpy).toHaveBeenCalledWith(result);
    });

    it('should include focus indices when full option is true', () => {
      const result = printCVTree(mockCV, undefined, { full: true });

      expect(result).toContain('focus=');
      expect(result).toContain('[0,1]');
    });
  });

  describe('when no root and no app', () => {
    it('should return message when GetGlobalAA has no app or rootView', () => {
      (global as any).GetGlobalAA = vi.fn().mockReturnValue(undefined);

      const result = printCVTree(undefined, undefined);

      expect(result).toBe('[App Debug] printCVTree: No root view. Provide app or ensure the app is initialized.');
      expect(consoleInfoSpy).toHaveBeenCalledWith(result);
    });

    it('should use app.rootView when app is provided', () => {
      mockFindCollectionViewInstances.mockReturnValue([mockCV]);
      mockGetDebuggerHid.mockImplementation((v: any) => v?._hid ?? v?.id);

      const result = printCVTree(undefined, mockApp);

      expect(mockFindCollectionViewInstances).toHaveBeenCalledWith(mockRootView);
      expect(result).toContain('[App Debug] CollectionView Tree:');
    });
  });

  describe('when finding CVs from app', () => {
    it('should return message when no CollectionViews found', () => {
      mockFindCollectionViewInstances.mockReturnValue([]);

      const result = printCVTree(undefined, mockApp);

      expect(result).toBe('[App Debug] printCVTree: No CollectionViews found.');
    });

    it('should print all CVs when multiple exist', () => {
      const mockCV2 = { id: 'cv-2', _hid: 'cv-hid-2', focusedIndices: [-1, -1], getRows: vi.fn().mockReturnValue([]) } as unknown as CollectionViewView;
      mockFindCollectionViewInstances.mockReturnValue([mockCV, mockCV2]);

      const result = printCVTree(undefined, mockApp);

      expect(result).toContain('CollectionView');
      expect(consoleInfoSpy).toHaveBeenCalled();
    });

    it('should filter to single CV when root_id matches', () => {
      mockFindCollectionViewInstances.mockReturnValue([mockCV]);
      mockGetDebuggerHid.mockImplementation((v: any) => v?._hid ?? v?.id);

      const result = printCVTree(undefined, mockApp, { root_id: 'cv-hid-1' });

      expect(result).toContain('[App Debug] CollectionView Tree:');
      expect(mockFindCollectionViewInstances).toHaveBeenCalledWith(mockRootView);
    });

    it('should warn and print all when root_id does not match', () => {
      mockFindCollectionViewInstances.mockReturnValue([mockCV]);
      mockGetDebuggerHid.mockImplementation((v: any) => v?._hid ?? v?.id);

      printCVTree(undefined, mockApp, { root_id: 'nonexistent' });

      expect(consoleWarnSpy).toHaveBeenCalledWith('[App Debug] printCVTree: root_id not found, printing all CollectionViews:', 'nonexistent');
    });
  });

  describe('when app uses app as root (no rootView)', () => {
    it('should use app as BaseView when rootView is undefined', () => {
      const appAsRoot = { ...mockApp, rootView: undefined, children: [mockCV] } as unknown as IAppDebugContext;
      mockFindCollectionViewInstances.mockReturnValue([mockCV]);

      const result = printCVTree(undefined, appAsRoot);

      expect(mockFindCollectionViewInstances).toHaveBeenCalledWith(appAsRoot);
      expect(result).toContain('[App Debug] CollectionView Tree:');
    });
  });
});
