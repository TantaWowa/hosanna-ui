import { beforeAll, describe, expect, it } from 'vitest';
import { readCandidateRigArtifact } from '../candidate-artifact';
import {
  captureRuntimeState,
  createRealCollection,
  prepareContractRuntime,
  settleCollectionViewWithTrace,
} from '../runtime-harness';
import {
  verticalStickyFocusRectBaseSettings,
  verticalStickyFocusRectItemIds,
  verticalStickyFocusRectRows,
} from './vertical-sticky-focus-rect.fixture';

const candidate = readCandidateRigArtifact('vertical-sticky-focus-rect-rig');
beforeAll(prepareContractRuntime);

function createVerticalStickyFocusRectCollection(strategy: 'fixed' | 'floating' | 'hybrid') {
  const { collectionView, rows } = createRealCollection(strategy, verticalStickyFocusRectRows.map((row) => ({
    id: row.id,
    itemCount: verticalStickyFocusRectItemIds[row.id].length,
    itemIds: verticalStickyFocusRectItemIds[row.id],
    settings: {
      ...verticalStickyFocusRectBaseSettings,
      height: row.height,
      cellSize: row.cellSize,
      spacing: row.spacing,
      ...(row.id === 'vertical-sticky-header' ? {
        sectionHeader: true,
        sectionName: 'verticalStickyFocusRectSection',
      } : {}),
      ...(row.id === 'vertical-sticky-dependent' ? {
        parentSectionName: 'verticalStickyFocusRectSection',
        screenPosition: [0, 364],
        clippingRect: [0, 364, 1920, 790],
      } : {}),
    },
  })));
  const stickyHeader = rows[1];
  const dependentRow = rows[2];
  collectionView.rowSpacing = 72;
  collectionView.viewportHeight = 790;
  collectionView.floatingFocusAreaHeight = 790;
  collectionView.isInFocusChain = () => true;
  collectionView.collectionViewFocusManager.focusIndicatorPoster.visible = true;
  collectionView.getStickyRows = () => collectionView.stickyRows;
  collectionView.buildExpectedHeaderChain = (row: { _hid: number }) =>
    row._hid === dependentRow._hid ? [stickyHeader] : [];
  collectionView.invalidateRowLayout(0, true);
  collectionView.collectionViewFocusManager.setAndRenderFocusInfo(collectionView.getFocusInfo(0, 0));
  return { collectionView, stickyHeader };
}

function focusIndicator(collectionView: any) {
  const poster = collectionView.collectionViewFocusManager.focusIndicatorPoster;
  return {
    translation: [...poster.translation],
    size: [poster.width, poster.height],
    visible: poster.visible && poster.opacity > 0,
  };
}

describe('HUMAN-MAINTAINED executable contract: sticky focus rectangle', () => {
  it('owns the approved deterministic fixture and browser matrix', () => {
    expect(verticalStickyFocusRectRows.map((row) => [row.id, row.cellSize, row.height])).toEqual([
      ['vertical-sticky-lead', [320, 180], 292],
      ['vertical-sticky-header', [340, 120], 232],
      ['vertical-sticky-dependent', [520, 180], 300],
      ['vertical-sticky-tail', [250, 250], 356],
    ]);
    expect(Object.values(verticalStickyFocusRectItemIds).flat()).toHaveLength(16);
    expect(new Set(Object.values(verticalStickyFocusRectItemIds).flat()).size).toBe(16);
    expect(candidate).toMatchObject({ schemaVersion: 4, fixture: 'vertical-sticky-focus-rect' });
    expect(candidate.scenarios).toHaveLength(21);
    expect(new Set(candidate.scenarios.map((scenario) => scenario.strategy))).toEqual(
      new Set(['fixed', 'floating', 'hybrid']),
    );
    expect(candidate.scenarios.every((scenario) =>
      !scenario.isAnimating && scenario.virtualY === scenario.targetVirtualY)).toBe(true);
  });

  it.each(['fixed', 'floating', 'hybrid'] as const)(
    'returns the real continuous focus poster to the pinned sticky row under %s focus',
    (strategy) => {
      const { collectionView, stickyHeader } = createVerticalStickyFocusRectCollection(strategy);
      const journey: unknown[] = [{ event: 'initial', state: captureRuntimeState(collectionView), focusIndicator: focusIndicator(collectionView) }];

      while (collectionView.onKeyPressDown(false, false)) {
        journey.push({
          event: 'down',
          frames: settleCollectionViewWithTrace(collectionView),
          focusIndicator: focusIndicator(collectionView),
        });
      }
      expect(collectionView.focusedIndices).toEqual([3, 0]);

      expect(collectionView.onKeyPressUp(false, false)).toBe(true);
      settleCollectionViewWithTrace(collectionView);
      expect(collectionView.focusedIndices).toEqual([2, 0]);
      expect(collectionView.getStickyRows()).toEqual([stickyHeader]);
      journey.push({ event: 'up-to-dependent', state: captureRuntimeState(collectionView) });

      expect(collectionView.onKeyPressUp(false, false)).toBe(true);
      const returnFrames = settleCollectionViewWithTrace(collectionView);
      const returnedIndicator = focusIndicator(collectionView);
      journey.push({ event: 'up-to-pinned-header', frames: returnFrames, focusIndicator: returnedIndicator });

      const approvedReturn = candidate.scenarios.find((scenario) =>
        scenario.strategy === strategy && scenario.scenario === 'single-up-02');
      expect(collectionView.focusedIndices).toEqual([1, 0]);
      expect(collectionView.getStickyRows()).toEqual([stickyHeader]);
      expect(returnedIndicator).toEqual(approvedReturn?.focusIndicator);
      expect(returnedIndicator.translation[1]).toBe(
        stickyHeader.screenYPosition + stickyHeader.headerHeight + verticalStickyFocusRectBaseSettings.focusSettings.feedbackOffsets[1],
      );
      expect(journey).toMatchSnapshot();
    },
  );
});
