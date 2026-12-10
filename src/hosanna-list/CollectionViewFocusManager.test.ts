/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { CollectionViewFocusManager } from './CollectionViewFocusManager';
import { CollectionViewFocusIndicatorTransitionType, createFocusInfo, ICollectionView } from './CollectionViewAPI';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';

/** Partial ICollectionView mock: tests use vi.fn for isInFocusChain and assign BaseView-only fields. */
type MockCollectionViewForFocusManagerTests = Omit<ICollectionView, 'isInFocusChain'> & {
  focusManager: any;
  focusedChildId?: string;
  isFocused?: boolean;
  isInFocusChain: ReturnType<typeof vi.fn>;
};

describe('CollectionViewFocusManager', () => {
  let manager: CollectionViewFocusManager;
  let mockCollectionView: MockCollectionViewForFocusManagerTests;
  let mockFocusManager: { setFocus: ReturnType<typeof vi.fn>; focusedView: { isDescendantOf: ReturnType<typeof vi.fn> } };
  let mockTextToSpeechManager: { getEnabled: ReturnType<typeof vi.fn>; sayAudioItem: ReturnType<typeof vi.fn> };
  let mockPoster: any;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        textToSpeechManager: undefined as any, // set in beforeEach
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return mockFocusManager ?? { setFocus: vi.fn(), focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) } };
          }
          if (key === 'textToSpeechManager') {
            return mockTextToSpeechManager;
          }
          return undefined;
        }),
      },
    });
  });

  beforeEach(() => {
    mockFocusManager = {
      setFocus: vi.fn(),
      focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
    };
    mockTextToSpeechManager = {
      getEnabled: vi.fn().mockReturnValue(false),
      sayAudioItem: vi.fn(),
    };
    mockPoster = {
      update: vi.fn(),
      opacity: 0,
      visible: false,
      translation: [0, 0],
      width: 300,
      height: 300,
      uri: '',
      color: '#ffffff',
      scale: [1, 1],
      scaleRotateCenter: [0, 0],
      blendColor: '#ffffff',
    };

    mockCollectionView = {
      isInFocusChain: vi.fn().mockReturnValue(true),
      getCellForIndex: vi.fn(),
      getFocusedRow: vi.fn(),
      getRowForIndex: vi.fn(),
      getFocusedDataSourceItem: vi.fn(),
      getRows: vi.fn().mockReturnValue([]),
      focusedIndices: [0, 0],
      focusIndicatorTransitionType: CollectionViewFocusIndicatorTransitionType.Continuous,
      focusManager: mockFocusManager,
      isFocused: false,
      focusedChildId: undefined as string | undefined,
    } as any;

    manager = new CollectionViewFocusManager(mockCollectionView);
    (manager as any).focusIndicatorPoster = mockPoster;
  });

  describe('constructor', () => {
    it('should create manager with focusIndicatorPoster and null focus info', () => {
      expect(manager.focusIndicatorPoster).toBeDefined();
      expect(manager.isFocusShown).toBe(false);
    });

    it('should use a null focus fallback that carries no image asset path', () => {
      // The "no focus" fallback must never push an asset path onto the poster, otherwise a
      // missing/differently-named asset leaks onto the focus rect after data-source rebuilds.
      expect((manager as any).nullFocusInfo.imageUri).toBe('');
      expect((manager as any).nullFocusInfo.hideFocusIndicator).toBe(true);
    });
  });

  describe('updateFocusIndicatorPosterVisibility', () => {
    it('should set isFocusShown and poster opacity when in focus chain and not hidden', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);

      manager.updateFocusIndicatorPosterVisibility();

      expect(manager.isFocusShown).toBe(true);
      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.uri).toBe('uri');
    });

    it('should hide focus when nextFocusInfo has hideFocusIndicator', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', true);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);

      manager.updateFocusIndicatorPosterVisibility();

      expect(manager.isFocusShown).toBe(false);
      expect(mockPoster.opacity).toBe(0);
    });

    it('does not carry a hidden source-row state into a visible destination row', () => {
      const hiddenInfo = createFocusInfo(0, 0, [0, 0], [100, 100], 'hidden.png', '#fff', true);
      const visibleInfo = createFocusInfo(1, 0, [200, 100], [140, 120], 'visible.png', '#0ff', false);
      (manager as any).focusInfo = hiddenInfo;
      (manager as any).nextFocusInfo = visibleInfo;
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);

      manager.updateFocusIndicatorPosterVisibility();

      expect(manager.isFocusShown).toBe(true);
      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.uri).toBe('visible.png');
    });

    it('should hide focus when not in focus chain', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(false);

      manager.updateFocusIndicatorPosterVisibility();

      expect(manager.isFocusShown).toBe(false);
      expect(mockPoster.opacity).toBe(0);
    });

    it('should not overwrite poster uri when nextFocusInfo has an empty imageUri', () => {
      mockPoster.uri = 'pkg:/last-valid.9.png';
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], '', '#fff', false);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);

      manager.updateFocusIndicatorPosterVisibility();

      expect(mockPoster.uri).toBe('pkg:/last-valid.9.png');
    });

    it('should keep the last valid poster uri when nextFocusInfo imageUri is undefined', () => {
      mockPoster.uri = 'pkg:/last-valid.9.png';
      // Build the focus info directly so imageUri is genuinely undefined (createFocusInfo would
      // substitute its default asset path for an undefined argument).
      const info = { ...createFocusInfo(0, 0, [0, 0], [100, 100], 'x', '#fff', false), imageUri: undefined as any };
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);

      manager.updateFocusIndicatorPosterVisibility();

      expect(mockPoster.uri).toBe('pkg:/last-valid.9.png');
    });

    it('should adopt a real imageUri from nextFocusInfo without clobbering on later empty uris', () => {
      mockPoster.uri = '';
      const realInfo = createFocusInfo(0, 0, [0, 0], [100, 100], 'pkg:/real.9.png', '#fff', false);
      (manager as any).focusInfo = realInfo;
      (manager as any).nextFocusInfo = realInfo;
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);

      manager.updateFocusIndicatorPosterVisibility();
      expect(mockPoster.uri).toBe('pkg:/real.9.png');

      // A subsequent transition with no declared uri must keep the real asset.
      const emptyInfo = createFocusInfo(1, 0, [0, 0], [100, 100], '', '#fff', false);
      (manager as any).nextFocusInfo = emptyInfo;

      manager.updateFocusIndicatorPosterVisibility();
      expect(mockPoster.uri).toBe('pkg:/real.9.png');
    });
  });

  describe('setNextFocusInfo', () => {
    it('should set nextFocusInfo and call updateFocusIndicatorPosterVisibility for valid info', () => {
      const info = createFocusInfo(1, 2, [10, 20], [100, 100], 'img.png', '#fff', false);
      const visibilitySpy = vi.spyOn(manager, 'updateFocusIndicatorPosterVisibility');

      manager.setNextFocusInfo(info);

      expect((manager as any).nextFocusInfo).toBe(info);
      expect(visibilitySpy).toHaveBeenCalled();
    });

    it('should use nullFocusInfo when info is undefined', () => {
      manager.setNextFocusInfo(undefined);

      expect((manager as any).nextFocusInfo).toEqual((manager as any).nullFocusInfo);
    });

    it('should return early and not set nextFocusInfo when rowIndex is -1', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const info = createFocusInfo(-1, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      const prevNext = (manager as any).nextFocusInfo;

      manager.setNextFocusInfo(info);

      expect((manager as any).nextFocusInfo).toBe(prevNext);
      expect(warnSpy).toHaveBeenCalledWith('Illegal index set');
      warnSpy.mockRestore();
    });
  });

  describe('setAndRenderFocusInfo', () => {
    it('should set focusInfo and nextFocusInfo and apply cell view status for valid info', () => {
      const info = createFocusInfo(0, 1, [0, 0], [100, 100], 'uri', '#fff', false);
      const mockCell = {
        row: { selectedIndex: -1, showSelectedStyles: false, showFocusFootprint: false },
        applyViewStatus: vi.fn(),
        applyScale: vi.fn(),
      };
      (mockCollectionView.getCellForIndex as ReturnType<typeof vi.fn>).mockReturnValue(mockCell);
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);

      manager.setAndRenderFocusInfo(info);

      expect((manager as any).focusInfo).toBe(info);
      expect((manager as any).nextFocusInfo).toBe(info);
      expect(mockCollectionView.getCellForIndex).toHaveBeenCalledWith(0, 1);
      expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Focused);
      expect(mockCell.applyScale).toHaveBeenCalled();
    });

    it('should return early when rowIndex is -1', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const info = createFocusInfo(-1, 0, [0, 0], [100, 100], 'uri', '#fff', false);

      manager.setAndRenderFocusInfo(info);

      expect((manager as any).focusInfo).toEqual((manager as any).nullFocusInfo);
      expect(warnSpy).toHaveBeenCalledWith('Illegal index set');
      warnSpy.mockRestore();
    });

    it('should apply ViewStatus.FocusSelected when cell is selected and focused', () => {
      const info = createFocusInfo(0, 1, [0, 0], [100, 100], 'uri', '#fff', false);
      const mockCell = {
        row: { selectedIndex: 1, showSelectedStyles: true, showFocusFootprint: false },
        applyViewStatus: vi.fn(),
        applyScale: vi.fn(),
      };
      (mockCollectionView.getCellForIndex as ReturnType<typeof vi.fn>).mockReturnValue(mockCell);
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);

      manager.setAndRenderFocusInfo(info);

      expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.FocusSelected);
    });

    it('should apply ViewStatus.Focused (not FocusSelected) when selectedIndex matches but showSelectedStyles is false', () => {
      const info = createFocusInfo(0, 1, [0, 0], [100, 100], 'uri', '#fff', false);
      const mockCell = {
        row: { selectedIndex: 1, showSelectedStyles: false, showFocusFootprint: false },
        applyViewStatus: vi.fn(),
        applyScale: vi.fn(),
      };
      (mockCollectionView.getCellForIndex as ReturnType<typeof vi.fn>).mockReturnValue(mockCell);
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);

      manager.setAndRenderFocusInfo(info);

      expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Focused);
    });

    it('should apply ViewStatus.Normal (not Selected) when unfocused, selectedIndex matches, and showSelectedStyles is false', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      const mockCell = {
        row: { selectedIndex: 0, showSelectedStyles: false, showFocusFootprint: false },
        applyViewStatus: vi.fn(),
        applyScale: vi.fn(),
      };
      (mockCollectionView.getCellForIndex as ReturnType<typeof vi.fn>).mockReturnValue(mockCell);

      (manager as any).applyCellViewStatus(0, 0, false, false);

      expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Normal);
    });

    it('should apply ViewStatus.FocusFootprint when unfocused, isFootprint, and row.showFocusFootprint', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      const mockCell = {
        row: { selectedIndex: -1, showSelectedStyles: false, showFocusFootprint: true },
        applyViewStatus: vi.fn(),
        applyScale: vi.fn(),
      };
      (mockCollectionView.getCellForIndex as ReturnType<typeof vi.fn>).mockReturnValue(mockCell);
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(false);

      (manager as any).applyCellViewStatus(0, 0, false, true);

      expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.FocusFootprint);
    });
  });

  describe('renderNextFocusInfo', () => {
    it('should update focus indicator appearance at full progress', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).nextFocusInfo = info;

      manager.renderNextFocusInfo();

      expect(mockPoster.translation).toBeDefined();
      expect(mockPoster.width).toBeDefined();
      expect(mockPoster.height).toBeDefined();
    });
  });

  describe('renderWhileMovingBetweenItems', () => {
    it('should call setFocusComplete when percent >= 1', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      const mockRow = { focusedIndex: 0, canReceiveFocus: true, focusTarget: null, content: { items: [] }, _cacheKey: '' };
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);
      (mockCollectionView.getCellForIndex as ReturnType<typeof vi.fn>).mockReturnValue({
        row: { selectedIndex: -1, showSelectedStyles: false, showFocusFootprint: false },
        applyViewStatus: vi.fn(),
        applyScale: vi.fn(),
      });
      const setFocusCompleteSpy = vi.spyOn(manager, 'setFocusComplete');

      manager.renderWhileMovingBetweenItems(1.0);

      expect(setFocusCompleteSpy).toHaveBeenCalled();
    });

    it('preserves continuous interpolation as the default behavior', () => {
      const currentInfo = createFocusInfo(0, 0, [0, 0], [100, 80], 'old.png', '#fff', false);
      const nextInfo = createFocusInfo(0, 1, [200, 100], [140, 120], 'next.png', '#fff', false);
      manager.setAndRenderFocusInfo(currentInfo);
      manager.setNextFocusInfo(nextInfo);

      manager.renderWhileMovingBetweenItems(0.5);

      expect(mockPoster.translation).toEqual([100, 50]);
      expect(mockPoster.width).toBe(120);
      expect(mockPoster.height).toBe(100);
    });

    it('keeps a continuous indicator hidden until movement from a hidden source completes', () => {
      const hiddenInfo = createFocusInfo(0, 0, [0, 0], [100, 80], 'hidden.png', '#fff', true);
      const visibleInfo = createFocusInfo(0, 1, [200, 100], [140, 120], 'visible.png', '#0ff', false);
      visibleInfo.transitionType = CollectionViewFocusIndicatorTransitionType.Continuous;
      manager.setAndRenderFocusInfo(hiddenInfo);
      vi.spyOn(manager, 'setFocusComplete').mockImplementation(() => {});

      manager.setNextFocusInfo(visibleInfo);
      expect(mockPoster.opacity).toBe(0);

      manager.renderWhileMovingBetweenItems(0.25);
      expect(mockPoster.opacity).toBe(0);

      manager.renderWhileMovingBetweenItems(0.75);
      expect(mockPoster.opacity).toBe(0);

      manager.renderWhileMovingBetweenItems(1);
      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.translation).toEqual([200, 100]);
    });

    it('reveals the final continuous destination after hidden-source movement is interrupted', () => {
      const hiddenInfo = createFocusInfo(0, 0, [0, 0], [100, 80], 'hidden.png', '#fff', true);
      const intermediateInfo = createFocusInfo(0, 1, [200, 100], [140, 120], 'intermediate.png', '#0ff', false);
      const finalInfo = createFocusInfo(0, 2, [400, 100], [160, 120], 'final.png', '#f0f', false);
      manager.setAndRenderFocusInfo(hiddenInfo);
      vi.spyOn(manager, 'setFocusComplete').mockImplementation(() => {});

      manager.setNextFocusInfo(intermediateInfo);
      manager.renderWhileMovingBetweenItems(0.5);
      expect(mockPoster.opacity).toBe(0);

      manager.setNextFocusInfo(finalInfo);
      expect(mockPoster.opacity).toBe(0);

      manager.renderWhileMovingBetweenItems(1);
      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.uri).toBe('final.png');
      expect(mockPoster.translation).toEqual([400, 100]);
    });

    it('snaps once for instant transitions and skips per-frame geometry writes', () => {
      mockCollectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
      const currentInfo = createFocusInfo(0, 0, [0, 0], [100, 80], 'old.png', '#fff', false);
      const nextInfo = createFocusInfo(0, 1, [200, 100], [140, 120], 'next.png', '#0ff', false);
      manager.setAndRenderFocusInfo(currentInfo);
      const appearanceSpy = vi.spyOn(manager, 'renderTransitionAppearance');

      manager.setNextFocusInfo(nextInfo);
      expect(mockPoster.translation).toEqual([200, 100]);
      expect(mockPoster.width).toBe(140);
      expect(mockPoster.height).toBe(120);
      expect(appearanceSpy).toHaveBeenCalledTimes(1);

      manager.renderWhileMovingBetweenItems(0.25);
      manager.renderWhileMovingBetweenItems(0.75);

      expect(appearanceSpy).toHaveBeenCalledTimes(1);
      expect(mockPoster.translation).toEqual([200, 100]);
    });

    it('hides an instant target while horizontal content settles and pops it at the final cell', () => {
      mockCollectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
      const currentInfo = createFocusInfo(0, 1, [500, 100], [640, 270], 'old.png', '#fff', false);
      const nextInfo = createFocusInfo(0, 2, [1260, 100], [640, 270], 'next.png', '#0ff', false);
      const getScreenPositionForIndex = vi.fn().mockReturnValue([1660, 100]);
      const getHorizontalVirtualPositionForIndex = vi.fn().mockReturnValue(1660);
      const layout = { getScreenPositionForIndex, getHorizontalVirtualPositionForIndex, virtualPosition: 0 };
      (mockCollectionView as any).virtualY = 0;
      (mockCollectionView.getRowForIndex as ReturnType<typeof vi.fn>).mockReturnValue({
        isSticky: false,
        renderedListPosition: 80,
        screenYPosition: 80,
        xOffset: 0,
        headerHeight: 20,
        layout,
      });
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue({
        focusedIndex: 1,
        canReceiveFocus: false,
        content: { items: [{}, {}, {}] },
        _cacheKey: 'HosannaChannelRow',
      });
      manager.setAndRenderFocusInfo(currentInfo);
      const appearanceSpy = vi.spyOn(manager, 'renderTransitionAppearance');

      manager.setNextFocusInfo(nextInfo);

      expect(mockPoster.translation).toEqual([1260, 100]);
      expect(mockPoster.opacity).toBe(0);
      manager.renderWhileMovingBetweenItems(0.25);
      manager.renderWhileMovingBetweenItems(0.75);
      expect(appearanceSpy).toHaveBeenCalledTimes(1);

      layout.virtualPosition = 400;
      getScreenPositionForIndex.mockReturnValue([1260, 100]);
      manager.renderWhileMovingBetweenItems(1);
      expect(mockPoster.translation).toEqual([1260, 100]);
      expect(mockPoster.opacity).toBe(1);
      expect(appearanceSpy).toHaveBeenCalledTimes(2);
      expect(appearanceSpy).toHaveBeenLastCalledWith(1, true);
    });

    it('hides an instant target during vertical row movement and pops it at the settled row', () => {
      mockCollectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
      const currentInfo = createFocusInfo(0, 0, [100, 100], [340, 200], 'landscape.png', '#fff', false);
      const nextInfo = createFocusInfo(1, 0, [100, 460], [240, 350], 'portrait.png', '#0ff', false);
      const getScreenPositionForIndex = vi.fn().mockReturnValue([100, 120]);
      const getHorizontalVirtualPositionForIndex = vi.fn().mockReturnValue(100);
      (mockCollectionView as any).virtualY = 360;
      (mockCollectionView.getRowForIndex as ReturnType<typeof vi.fn>).mockReturnValue({
        isSticky: false,
        renderedListPosition: 460,
        screenYPosition: 100,
        xOffset: 0,
        headerHeight: 20,
        layout: {
          getScreenPositionForIndex,
          getHorizontalVirtualPositionForIndex,
          virtualPosition: 0,
        },
      });
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue({
        focusedIndex: 0,
        canReceiveFocus: false,
        content: { items: [{}] },
        _cacheKey: 'HorizontalRow',
      });
      manager.setAndRenderFocusInfo(currentInfo);
      const appearanceSpy = vi.spyOn(manager, 'renderTransitionAppearance');

      manager.setNextFocusInfo(nextInfo);

      expect(mockPoster.translation).toEqual([100, 460]);
      expect(mockPoster.width).toBe(240);
      expect(mockPoster.height).toBe(350);
      expect(mockPoster.opacity).toBe(0);
      manager.renderWhileMovingBetweenItems(0.25);
      manager.renderWhileMovingBetweenItems(0.75);
      expect(appearanceSpy).toHaveBeenCalledTimes(1);
      expect(mockPoster.opacity).toBe(0);

      manager.renderWhileMovingBetweenItems(1);
      expect(mockPoster.opacity).toBe(0);
      expect(appearanceSpy).toHaveBeenCalledTimes(1);

      manager.onFocusIndicatorLayoutSettled();
      expect(mockPoster.translation).toEqual([100, 120]);
      expect(mockPoster.opacity).toBe(1);
      expect(appearanceSpy).toHaveBeenCalledTimes(2);
      expect(appearanceSpy).toHaveBeenLastCalledWith(1, true);
    });

    it('fades fixed start/end endpoints without travelling between them', () => {
      const currentInfo = createFocusInfo(0, 0, [10, 20], [100, 80], 'old.png', '#fff', false);
      const nextInfo = createFocusInfo(1, 0, [300, 220], [180, 130], 'next.png', '#f0f', false);
      nextInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      manager.setAndRenderFocusInfo(currentInfo);
      manager.setNextFocusInfo(nextInfo);

      manager.renderWhileMovingBetweenItems(0.25);
      expect(mockPoster.translation).toEqual([10, 20]);
      expect(mockPoster.opacity).toBe(0.5);
      expect(mockPoster.uri).toBe('old.png');

      manager.renderWhileMovingBetweenItems(0.5);
      expect(mockPoster.translation).toEqual([300, 220]);
      expect(mockPoster.opacity).toBe(0);
      expect(mockPoster.uri).toBe('next.png');

      manager.renderWhileMovingBetweenItems(0.75);
      expect(mockPoster.translation).toEqual([300, 220]);
      expect(mockPoster.opacity).toBe(0.5);
    });

    it('keeps startEnd endpoints attached to live cells while a normal row scrolls', () => {
      const currentInfo = createFocusInfo(0, 0, [10, 20], [100, 80], 'old.png', '#fff', false);
      const nextInfo = createFocusInfo(0, 1, [300, 20], [100, 80], 'next.png', '#fff', false);
      nextInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      currentInfo.feedbackOffsets = [-10, -10, 20, 20];
      nextInfo.feedbackOffsets = [-10, -10, 20, 20];
      const getScreenPositionForIndex = vi.fn().mockImplementation((index: number) => (
        index === 0 ? [80, 40] : [260, 40]
      ));
      const getHorizontalVirtualPositionForIndex = vi.fn().mockImplementation((index: number) => (
        index === 0 ? 70 : 250
      ));
      (mockCollectionView as any).virtualY = 20;
      (mockCollectionView.getRowForIndex as ReturnType<typeof vi.fn>).mockReturnValue({
        isSticky: false,
        renderedListPosition: 100,
        screenYPosition: 0,
        xOffset: 10,
        headerHeight: 20,
        layout: { getScreenPositionForIndex, getHorizontalVirtualPositionForIndex, virtualPosition: 0 },
      });
      manager.setAndRenderFocusInfo(currentInfo);
      manager.setNextFocusInfo(nextInfo);

      manager.renderWhileMovingBetweenItems(0.25);
      expect(mockPoster.translation).toEqual([70, 30]);
      expect(mockPoster.opacity).toBe(0.5);

      manager.renderWhileMovingBetweenItems(0.5);
      expect(mockPoster.translation).toEqual([250, 30]);
      expect(mockPoster.opacity).toBe(0);
      expect(getScreenPositionForIndex).toHaveBeenCalledWith(0, [10, 100]);
      expect(getScreenPositionForIndex).toHaveBeenCalledWith(1, [10, 100]);
    });

    it('uses the pinned screen position for a sticky startEnd endpoint', () => {
      const currentInfo = createFocusInfo(0, 0, [10, 20], [100, 80], 'old.png', '#fff', false);
      const nextInfo = createFocusInfo(1, 0, [300, 220], [100, 80], 'next.png', '#fff', false);
      nextInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const getScreenPositionForIndex = vi.fn().mockImplementation((_index: number, origin: [number, number]) => origin);
      const getHorizontalVirtualPositionForIndex = vi.fn().mockReturnValue(0);
      (mockCollectionView as any).virtualY = 900;
      (mockCollectionView.getRowForIndex as ReturnType<typeof vi.fn>).mockReturnValue({
        isSticky: true,
        renderedListPosition: 1300,
        screenYPosition: 220,
        xOffset: 12,
        headerHeight: 20,
        layout: { getScreenPositionForIndex, getHorizontalVirtualPositionForIndex, virtualPosition: 0 },
      });
      manager.setAndRenderFocusInfo(currentInfo);
      manager.setNextFocusInfo(nextInfo);

      manager.renderWhileMovingBetweenItems(0.5);

      expect(mockPoster.translation).toEqual([12, 240]);
      expect(getScreenPositionForIndex).toHaveBeenCalledWith(0, [12, 240]);
    });

    it('keeps startEnd faint across long-press intermediates and reveals the final endpoint', () => {
      const startInfo = createFocusInfo(0, 0, [10, 20], [100, 80], 'start.png', '#fff', false);
      startInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const intermediateInfo = createFocusInfo(0, 2, [300, 20], [120, 80], 'middle.png', '#0ff', false);
      intermediateInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const finalInfo = createFocusInfo(0, 5, [700, 20], [160, 80], 'final.png', '#f0f', false);
      finalInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const mockRow = { focusedIndex: 0, canReceiveFocus: true, focusTarget: null, content: { items: [] }, _cacheKey: '' };
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);

      manager.setAndRenderFocusInfo(startInfo);
      const appearanceSpy = vi.spyOn(manager, 'renderTransitionAppearance');
      manager.beginLongPressFocusTransition();
      expect(mockPoster.translation).toEqual([10, 20]);
      expect(mockPoster.opacity).toBe(0.35);

      manager.setNextFocusInfo(intermediateInfo);
      manager.renderWhileMovingBetweenItems(0.5);
      manager.renderWhileMovingBetweenItems(1);
      expect(mockPoster.opacity).toBe(0.35);
      expect(mockPoster.translation).toEqual([300, 20]);

      manager.setNextFocusInfo(finalInfo);
      manager.endLongPressFocusTransition();
      manager.renderWhileMovingBetweenItems(1);
      expect(mockPoster.opacity).toBe(0.35);
      expect(mockPoster.translation).toEqual([700, 20]);
      expect(appearanceSpy).toHaveBeenCalledTimes(2);

      expect(manager.completeLongPressFocusTransition()).toBe(true);
      expect(appearanceSpy).toHaveBeenCalledTimes(3);
      expect(mockPoster.translation).toEqual([700, 20]);
      expect(mockPoster.width).toBe(160);
      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.uri).toBe('final.png');
    });

    it('keeps startEnd faint across queued rapid presses and reveals only the settled endpoint', () => {
      const startInfo = createFocusInfo(0, 0, [10, 20], [100, 80], 'start.png', '#fff', false);
      startInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const intermediateInfo = createFocusInfo(0, 1, [220, 20], [120, 80], 'middle.png', '#0ff', false);
      intermediateInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const finalInfo = createFocusInfo(0, 2, [430, 20], [160, 80], 'final.png', '#f0f', false);
      finalInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const mockRow = { focusedIndex: 0, canReceiveFocus: true, focusTarget: null, content: { items: [] }, _cacheKey: '' };
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);

      manager.setAndRenderFocusInfo(startInfo);
      manager.setNextFocusInfo(intermediateInfo);
      expect(manager.beginRapidPressFocusTransition()).toBe(true);
      expect(mockPoster.opacity).toBe(0.35);

      manager.renderWhileMovingBetweenItems(1);
      expect(mockPoster.translation).toEqual([220, 20]);
      expect(mockPoster.opacity).toBe(0.35);

      manager.setNextFocusInfo(finalInfo);
      expect(manager.beginRapidPressFocusTransition()).toBe(true);
      manager.renderWhileMovingBetweenItems(1);
      expect(mockPoster.translation).toEqual([430, 20]);
      expect(mockPoster.opacity).toBe(0.35);

      expect(manager.completeRapidPressFocusTransition()).toBe(true);
      expect(mockPoster.translation).toEqual([430, 20]);
      expect(mockPoster.width).toBe(160);
      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.uri).toBe('final.png');
    });

    it('does not carry a rapid startEnd state into a row with a continuous override', () => {
      const startInfo = createFocusInfo(0, 0, [10, 20], [100, 80], 'start.png', '#fff', false);
      startInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const startEndInfo = createFocusInfo(0, 1, [220, 20], [120, 80], 'middle.png', '#0ff', false);
      startEndInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const continuousInfo = createFocusInfo(1, 0, [430, 200], [160, 100], 'final.png', '#f0f', false);
      continuousInfo.transitionType = CollectionViewFocusIndicatorTransitionType.Continuous;

      manager.setAndRenderFocusInfo(startInfo);
      manager.setNextFocusInfo(startEndInfo);
      expect(manager.beginRapidPressFocusTransition()).toBe(true);
      manager.setNextFocusInfo(continuousInfo);
      manager.renderWhileMovingBetweenItems(0.5);

      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.translation).toEqual([220, 110]);
      expect(manager.completeRapidPressFocusTransition()).toBe(false);
    });

    it('reveals a live startEnd endpoint immediately when a held direction reaches a boundary', () => {
      const startInfo = createFocusInfo(0, 6, [900, 20], [250, 250], 'start.png', '#fff', false);
      startInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const finalInfo = createFocusInfo(0, 7, [1280, 20], [250, 250], 'final.png', '#f0f', false);
      finalInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const getScreenPositionForIndex = vi.fn().mockReturnValue([1120, 40]);
      const getHorizontalVirtualPositionForIndex = vi.fn().mockReturnValue(1120);
      const mockRow = {
        focusedIndex: 6,
        canReceiveFocus: true,
        focusTarget: undefined,
        content: { items: [] },
        _cacheKey: 'HorizontalRow',
        isSticky: false,
        renderedListPosition: 40,
        screenYPosition: 0,
        xOffset: 0,
        headerHeight: 20,
        layout: { getScreenPositionForIndex, getHorizontalVirtualPositionForIndex, virtualPosition: 0 },
      };
      (mockCollectionView as any).virtualY = 20;
      (mockCollectionView.getRowForIndex as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);
      manager.setAndRenderFocusInfo(startInfo);
      manager.setNextFocusInfo(finalInfo);
      manager.beginLongPressFocusTransition();
      manager.renderWhileMovingBetweenItems(1);
      expect(mockPoster.opacity).toBe(0.35);

      expect(manager.completeLongPressFocusTransition(true)).toBe(true);
      expect(mockPoster.translation).toEqual([1120, 40]);
      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.uri).toBe('final.png');
    });

    it('lets a row transition override the CollectionView default', () => {
      mockCollectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
      const currentInfo = createFocusInfo(0, 0, [10, 20], [100, 80], 'old.png', '#fff', false);
      const nextInfo = createFocusInfo(0, 1, [300, 220], [180, 130], 'next.png', '#f0f', false);
      nextInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      manager.setAndRenderFocusInfo(currentInfo);

      manager.setNextFocusInfo(nextInfo);

      expect(mockPoster.translation).toEqual([10, 20]);
      manager.renderWhileMovingBetweenItems(0.5);
      expect(mockPoster.translation).toEqual([300, 220]);
    });

    it('falls back to the CollectionView default after leaving an overridden row', () => {
      const overriddenInfo = createFocusInfo(0, 0, [10, 20], [100, 80], 'old.png', '#fff', false);
      overriddenInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const defaultInfo = createFocusInfo(1, 0, [210, 120], [140, 100], 'next.png', '#0ff', false);
      manager.setAndRenderFocusInfo(overriddenInfo);

      manager.setNextFocusInfo(defaultInfo);
      manager.renderWhileMovingBetweenItems(0.5);

      expect(mockPoster.translation).toEqual([110, 70]);
      expect(mockPoster.width).toBe(120);
      expect(mockPoster.height).toBe(90);
      expect(mockPoster.opacity).toBe(1);
    });

    it('clears an interrupted start/end fade before a continuous fallback transition', () => {
      const currentInfo = createFocusInfo(0, 0, [10, 20], [100, 80], 'old.png', '#fff', false);
      const fadingInfo = createFocusInfo(1, 0, [210, 120], [140, 100], 'fade.png', '#f0f', false);
      fadingInfo.transitionType = CollectionViewFocusIndicatorTransitionType.StartEnd;
      const defaultInfo = createFocusInfo(2, 0, [410, 220], [180, 120], 'next.png', '#0ff', false);
      manager.setAndRenderFocusInfo(currentInfo);
      manager.setNextFocusInfo(fadingInfo);
      manager.renderWhileMovingBetweenItems(0.5);
      expect(mockPoster.opacity).toBe(0);

      manager.setNextFocusInfo(defaultInfo);
      manager.renderWhileMovingBetweenItems(0.5);

      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.translation).toEqual([210, 120]);
      expect(mockPoster.width).toBe(140);
      expect(mockPoster.height).toBe(100);
    });

    it.each([
      CollectionViewFocusIndicatorTransitionType.Continuous,
      CollectionViewFocusIndicatorTransitionType.StartEnd,
    ])('clears hidden row state when entering a visible %s row', transitionType => {
      const hiddenInfo = createFocusInfo(0, 0, [0, 0], [100, 80], 'old.png', '#fff', true);
      const visibleInfo = createFocusInfo(1, 0, [200, 100], [140, 120], 'next.png', '#0ff', false);
      visibleInfo.transitionType = transitionType;
      manager.setAndRenderFocusInfo(hiddenInfo);
      vi.spyOn(manager, 'setFocusComplete').mockImplementation(() => {});

      manager.setNextFocusInfo(visibleInfo);
      manager.renderWhileMovingBetweenItems(1);

      expect(manager.isFocusShown).toBe(true);
      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.uri).toBe('next.png');
      expect(mockPoster.translation).toEqual([200, 100]);
      expect(mockPoster.width).toBe(140);
      expect(mockPoster.height).toBe(120);
    });

    it('clears stale hidden endpoint state when instant focus enters a visible row', () => {
      const hiddenInfo = createFocusInfo(0, 0, [0, 0], [100, 80], 'old.png', '#fff', true);
      const visibleInfo = createFocusInfo(1, 0, [200, 100], [140, 120], 'next.png', '#0ff', false);
      visibleInfo.transitionType = CollectionViewFocusIndicatorTransitionType.Instant;
      manager.setAndRenderFocusInfo(hiddenInfo);
      expect(mockPoster.opacity).toBe(0);
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue({
        focusedIndex: 0,
        canReceiveFocus: false,
        content: { items: [{}] },
        _cacheKey: 'HorizontalRow',
      });

      manager.setNextFocusInfo(visibleInfo);

      expect(manager.isFocusShown).toBe(true);
      expect(mockPoster.opacity).toBe(0);
      expect(mockPoster.uri).toBe('next.png');

      manager.renderWhileMovingBetweenItems(1);

      expect(manager.isFocusShown).toBe(true);
      expect(mockPoster.opacity).toBe(0);

      manager.onFocusIndicatorLayoutSettled();
      expect(mockPoster.opacity).toBe(1);
      expect(mockPoster.translation).toEqual([200, 100]);
    });
  });

  describe('setFocusComplete', () => {
    it('should update focusInfo, set focusedIndices, apply cell status, and call applyFocusToRow', () => {
      const prevInfo = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      const nextInfo = createFocusInfo(1, 1, [10, 10], [100, 100], 'uri2', '#fff', false);
      (manager as any).focusInfo = prevInfo;
      (manager as any).nextFocusInfo = nextInfo;
      const mockRow = { focusedIndex: 0, canReceiveFocus: true, focusTarget: null, content: { items: [{}] }, _cacheKey: 'GridRow' };
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);
      (mockCollectionView.getFocusedDataSourceItem as ReturnType<typeof vi.fn>).mockReturnValue({ title: 'Item' });
      (mockCollectionView.getRows as ReturnType<typeof vi.fn>).mockReturnValue([mockRow]);
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);
      let focusedIndicesSetter: [number, number] = [-1, -1];
      Object.defineProperty(mockCollectionView, 'focusedIndices', {
        set: (v: [number, number]) => { focusedIndicesSetter = v; },
        get: () => focusedIndicesSetter,
        configurable: true,
      });
      const mockCell = {
        row: { selectedIndex: -1, showSelectedStyles: false, showFocusFootprint: false },
        applyViewStatus: vi.fn(),
        applyScale: vi.fn(),
      };
      (mockCollectionView.getCellForIndex as ReturnType<typeof vi.fn>).mockReturnValue(mockCell);

      manager.setFocusComplete();

      expect((manager as any).focusInfo).toBe(nextInfo);
      expect(focusedIndicesSetter).toEqual([1, 1]);
      expect(mockRow.focusedIndex).toBe(1);
      expect(mockCell.applyViewStatus).toHaveBeenCalled();
      expect(mockPoster.opacity).toBeDefined();
    });

    it('moves global focus between CustomViewRows while the collection view remains in the focus chain', () => {
      const sourceInfo = createFocusInfo(0, 0, [0, 0], [100, 100], 'source.png', '#fff', false);
      const destinationInfo = createFocusInfo(1, 0, [0, 100], [100, 100], 'destination.png', '#fff', false);
      const sourceFocusTarget = { id: 'source-focus-target' };
      const destinationFocusTarget = { id: 'destination-focus-target' };
      const rows = [
        {
          focusedIndex: 0,
          canReceiveFocus: true,
          focusTarget: sourceFocusTarget,
          content: { items: [] },
          _cacheKey: 'CustomViewRow',
        },
        {
          focusedIndex: 0,
          canReceiveFocus: true,
          focusTarget: destinationFocusTarget,
          content: { items: [] },
          _cacheKey: 'CustomViewRow',
          isOnScreen: true,
        },
      ];
      mockCollectionView.focusedIndices = [0, 0];
      mockCollectionView.isFocused = false;
      mockCollectionView.focusedChildId = 'source-cta';
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockImplementation(
        () => rows[mockCollectionView.focusedIndices[0]],
      );
      (mockCollectionView.getRows as ReturnType<typeof vi.fn>).mockReturnValue(rows);
      manager.setAndRenderFocusInfo(sourceInfo);
      manager.setNextFocusInfo(destinationInfo);

      manager.setFocusComplete();

      expect(mockCollectionView.focusedIndices).toEqual([1, 0]);
      expect(mockFocusManager.setFocus).toHaveBeenCalledWith(destinationFocusTarget);
    });

    it('keeps an already-focused descendant of the current CustomViewRow focused', () => {
      const focusTarget = { id: 'custom-row-focus-target' };
      mockFocusManager.focusedView.isDescendantOf.mockImplementation(
        (view: unknown) => view === focusTarget,
      );
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue({
        focusedIndex: 0,
        canReceiveFocus: true,
        focusTarget,
        content: { items: [] },
        _cacheKey: 'CustomViewRow',
        isOnScreen: true,
      });

      manager.applyFocusToRow(true);

      expect(mockFocusManager.setFocus).not.toHaveBeenCalled();
    });

    it('returns global focus to the collection view when moving from a CustomViewRow to a normal row', () => {
      const sourceInfo = createFocusInfo(0, 0, [0, 0], [100, 100], 'source.png', '#fff', false);
      const destinationInfo = createFocusInfo(1, 0, [0, 100], [100, 100], 'destination.png', '#fff', false);
      const rows = [
        {
          focusedIndex: 0,
          canReceiveFocus: true,
          focusTarget: { id: 'source-focus-target' },
          content: { items: [] },
          _cacheKey: 'CustomViewRow',
        },
        {
          focusedIndex: 0,
          canReceiveFocus: true,
          focusTarget: undefined,
          content: { items: [{}] },
          _cacheKey: 'HorizontalRow',
        },
      ];
      mockCollectionView.focusedIndices = [0, 0];
      mockCollectionView.isFocused = false;
      mockCollectionView.focusedChildId = 'source-cta';
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockImplementation(
        () => rows[mockCollectionView.focusedIndices[0]],
      );
      (mockCollectionView.getRows as ReturnType<typeof vi.fn>).mockReturnValue(rows);
      manager.setAndRenderFocusInfo(sourceInfo);
      manager.setNextFocusInfo(destinationInfo);

      manager.setFocusComplete();

      expect(mockCollectionView.focusedIndices).toEqual([1, 0]);
      expect(mockCollectionView.focusedChildId).toBeUndefined();
      expect(mockFocusManager.setFocus).toHaveBeenCalledWith(mockCollectionView);
    });
  });

  describe('speakAudioGuideItemForCurrentFocus', () => {
    it('does not look up an item before a focused row exists', () => {
      mockTextToSpeechManager.getEnabled.mockReturnValue(true);
      (mockCollectionView.getFocusedDataSourceItem as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw new Error('Datasource is not bound yet');
      });

      expect(() => manager.speakAudioGuideItemForCurrentFocus(true)).not.toThrow();

      expect(mockCollectionView.getFocusedDataSourceItem).not.toHaveBeenCalled();
      expect(mockTextToSpeechManager.sayAudioItem).not.toHaveBeenCalled();
    });

    it('announces the first ready row after an early speech request was skipped', () => {
      (manager as any).focusInfo = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      mockTextToSpeechManager.getEnabled.mockReturnValue(true);

      manager.speakAudioGuideItemForCurrentFocus();

      expect(mockTextToSpeechManager.sayAudioItem).not.toHaveBeenCalled();
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue({
        content: { data: { label: 'Films' }, items: [{ title: 'First film' }] },
        _cacheKey: 'HorizontalRow',
      });
      (mockCollectionView.getFocusedDataSourceItem as ReturnType<typeof vi.fn>).mockReturnValue({ title: 'First film' });
      (mockCollectionView.getRows as ReturnType<typeof vi.fn>).mockReturnValue([mockCollectionView.getFocusedRow()]);

      manager.speakAudioGuideItemForCurrentFocus();

      expect(mockTextToSpeechManager.sayAudioItem).toHaveBeenCalledExactlyOnceWith({
        text: 'row Films. Row 1 of 1.First film Item 1 of 1.',
        flushPrevious: true,
      });
    });

    it.each([
      ['1939. 1 hour 42 minutes.', '1939. 1 hour 42 minutes.'],
      ['', 'First video'],
      ['  ', 'First video'],
    ])('announces the expected label for %j', (audioGuideLabel, expectedLabel) => {
      (manager as any).focusInfo = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      const item = { title: 'First video', audioGuideLabel };
      const row = { content: { data: { label: 'Featured' }, items: [item] }, _cacheKey: 'HorizontalRow' };
      mockTextToSpeechManager.getEnabled.mockReturnValue(true);
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(row);
      (mockCollectionView.getFocusedDataSourceItem as ReturnType<typeof vi.fn>).mockReturnValue(item);
      (mockCollectionView.getRows as ReturnType<typeof vi.fn>).mockReturnValue([row]);

      manager.speakAudioGuideItemForCurrentFocus(true);

      expect(mockTextToSpeechManager.sayAudioItem).toHaveBeenCalledExactlyOnceWith({
        text: `row Featured. Row 1 of 1.${expectedLabel} Item 1 of 1.`,
        flushPrevious: true,
      });
    });

    it('speaks the current item when focus enters the collection view', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      const mockRow = {
        content: {
          data: { label: 'Featured' },
          items: [{ title: 'First video' }, { title: 'Second video' }],
        },
        _cacheKey: 'HorizontalRow',
      };
      mockTextToSpeechManager.getEnabled.mockReturnValue(true);
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);
      (mockCollectionView.getFocusedDataSourceItem as ReturnType<typeof vi.fn>).mockReturnValue({ title: 'First video' });
      (mockCollectionView.getRows as ReturnType<typeof vi.fn>).mockReturnValue([mockRow]);

      manager.speakAudioGuideItemForCurrentFocus(true);

      expect(mockTextToSpeechManager.sayAudioItem).toHaveBeenCalledWith({
        text: 'row Featured. Row 1 of 1.First video Item 1 of 2.',
        flushPrevious: true,
      });
    });

    it('forces the same item to be announced again when focus re-enters', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      const mockRow = {
        content: { data: {}, items: [{ title: 'First video' }] },
        _cacheKey: 'HorizontalRow',
      };
      mockTextToSpeechManager.getEnabled.mockReturnValue(true);
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);
      (mockCollectionView.getFocusedDataSourceItem as ReturnType<typeof vi.fn>).mockReturnValue({ title: 'First video' });
      (mockCollectionView.getRows as ReturnType<typeof vi.fn>).mockReturnValue([mockRow]);

      manager.speakAudioGuideItemForCurrentFocus(true);
      manager.speakAudioGuideItemForCurrentFocus(true);

      expect(mockTextToSpeechManager.sayAudioItem).toHaveBeenCalledTimes(2);
    });
  });

  describe('applyFocusToRow', () => {
    it('should call focusManager.setFocus on collection view when row cannot receive focus', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      const mockRow = { canReceiveFocus: false, focusTarget: null };
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);
      mockCollectionView.focusedChildId = 'stale-custom-view-id';

      manager.applyFocusToRow(true);

      expect(mockCollectionView.focusedChildId).toBeUndefined();
      expect(mockFocusManager.setFocus).toHaveBeenCalledWith(mockCollectionView);
    });

    it('should call focusManager.setFocus on row focusTarget when focused and row can receive focus', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      const focusTarget = {};
      const mockRow = { canReceiveFocus: true, focusTarget, content: {}, _cacheKey: '' };
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);
      mockCollectionView.isFocused = true;

      manager.applyFocusToRow(true);

      expect(mockFocusManager.setFocus).toHaveBeenCalledWith(focusTarget);
    });

    it('should clear focusedChildId and set focus on collection view when row has no focusTarget (non-CustomViewRow)', () => {
      const info = createFocusInfo(0, 0, [0, 0], [100, 100], 'uri', '#fff', false);
      (manager as any).focusInfo = info;
      (manager as any).nextFocusInfo = info;
      const mockRow = { canReceiveFocus: true, focusTarget: undefined, content: {}, _cacheKey: 'GridRow' };
      (mockCollectionView.getFocusedRow as ReturnType<typeof vi.fn>).mockReturnValue(mockRow);
      (mockCollectionView.isInFocusChain as ReturnType<typeof vi.fn>).mockReturnValue(true);
      mockCollectionView.isFocused = true;
      mockCollectionView.focusedChildId = 'stale-custom-view-id';

      manager.applyFocusToRow(true);

      expect(mockCollectionView.focusedChildId).toBeUndefined();
      expect(mockFocusManager.setFocus).toHaveBeenCalledWith(mockCollectionView);
    });
  });
});
