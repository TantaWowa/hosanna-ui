import { beforeAll, describe, expect, it } from 'vitest';
import { CollectionViewFocusIndicatorTransitionType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { createRealCollection, prepareContractRuntime } from '../runtime-harness';
import { focusTransitionFixture } from './collection-view-focus-transitions.fixture';

beforeAll(prepareContractRuntime);

interface IndicatorSignature {
  translation: [number, number];
  size: [number, number];
  opacity: number;
  uri: string;
  color: string;
}

function createFocusTransitionCollection(): { collectionView: any; manager: any } {
  const { collectionView } = createRealCollection('floating', focusTransitionFixture.rows.map((row) => ({
    id: row.id,
    itemCount: row.itemCount,
    settings: row.settings,
  })));
  collectionView.focusIndicatorTransitionType = focusTransitionFixture.collectionDefault;
  collectionView.isInFocusChain = () => true;
  collectionView.virtualY = 0;
  collectionView.targetVirtualY = 0;
  return { collectionView, manager: collectionView.collectionViewFocusManager };
}

function indicator(manager: any): IndicatorSignature {
  const poster = manager.focusIndicatorPoster;
  return {
    translation: [...poster.translation] as [number, number],
    size: [poster.width, poster.height],
    opacity: poster.opacity,
    uri: poster.uri,
    color: poster.blendColor,
  };
}

function midpoint(from: number, to: number): number {
  return from + (to - from) * 0.5;
}

function liveIndicatorTranslation(collectionView: any, info: any): [number, number] {
  const row = collectionView.getRowForIndex(info.rowIndex);
  return [
    row.layout.getHorizontalVirtualPositionForIndex(info.itemIndex)
      - row.layout.virtualPosition
      + row.xOffset
      + info.feedbackOffsets[0],
    row.renderedListPosition
      - collectionView.virtualY
      + row.headerHeight
      + info.feedbackOffsets[1],
  ];
}

describe('HUMAN-MAINTAINED executable contract: CollectionView focus transitions', () => {
  it('owns deterministic heterogeneous rows and all supported transition sources', () => {
    expect(focusTransitionFixture.collectionDefault).toBe(CollectionViewFocusIndicatorTransitionType.Continuous);
    expect(focusTransitionFixture.rows.map((row) => [
      row.id,
      row.itemCount,
      row.settings.cellSize,
      row.transitionType,
    ])).toEqual([
      ['default-continuous-landscape', 4, [320, 180], undefined],
      ['instant-portrait', 4, [220, 330], CollectionViewFocusIndicatorTransitionType.Instant],
      ['start-end-square', 4, [250, 250], CollectionViewFocusIndicatorTransitionType.StartEnd],
    ]);
  });

  it('keeps Continuous as the CollectionView default and interpolates visible geometry', () => {
    const { collectionView, manager } = createFocusTransitionCollection();
    const source = collectionView.getFocusInfo(0, 0);
    const target = collectionView.getFocusInfo(0, 1);

    expect(source.transitionType).toBeUndefined();
    expect(target.transitionType).toBeUndefined();
    manager.setAndRenderFocusInfo(source);
    manager.setNextFocusInfo(target);
    manager.renderWhileMovingBetweenItems(0.5);

    const current = indicator(manager);
    expect(current.opacity).toBe(1);
    expect(current.translation).toEqual([
      midpoint(source.targetTranslation[0] + source.feedbackOffsets[0], target.targetTranslation[0] + target.feedbackOffsets[0]),
      midpoint(source.targetTranslation[1] + source.feedbackOffsets[1], target.targetTranslation[1] + target.feedbackOffsets[1]),
    ]);
    expect(current.size).toEqual([
      midpoint(source.size[0] + source.feedbackOffsets[2], target.size[0] + target.feedbackOffsets[2]),
      midpoint(source.size[1] + source.feedbackOffsets[3], target.size[1] + target.feedbackOffsets[3]),
    ]);
  });

  it('snaps Instant geometry immediately but reveals a vertical destination only after layout settles', () => {
    const { collectionView, manager } = createFocusTransitionCollection();
    const source = collectionView.getFocusInfo(0, 0);
    const target = collectionView.getFocusInfo(1, 0);

    expect(target.transitionType).toBe(CollectionViewFocusIndicatorTransitionType.Instant);
    manager.setAndRenderFocusInfo(source);
    manager.setNextFocusInfo(target);

    expect(indicator(manager)).toMatchObject({
      size: [target.size[0] + target.feedbackOffsets[2], target.size[1] + target.feedbackOffsets[3]],
      opacity: 0,
      uri: target.imageUri,
      color: target.color,
    });

    manager.renderWhileMovingBetweenItems(1);
    expect(indicator(manager).opacity).toBe(0);
    expect(manager.onFocusIndicatorLayoutSettled()).toBe(true);
    expect(indicator(manager).opacity).toBe(1);
  });

  it('fades Start/End out at the source and back in at the destination for a fast press', () => {
    const { collectionView, manager } = createFocusTransitionCollection();
    const source = collectionView.getFocusInfo(2, 0);
    const target = collectionView.getFocusInfo(2, 1);

    manager.setAndRenderFocusInfo(source);
    manager.setNextFocusInfo(target);

    manager.renderWhileMovingBetweenItems(0.25);
    expect(indicator(manager)).toMatchObject({
      translation: [source.targetTranslation[0] + source.feedbackOffsets[0], source.targetTranslation[1] + source.feedbackOffsets[1]],
      opacity: 0.5,
    });

    manager.renderWhileMovingBetweenItems(0.5);
    expect(indicator(manager)).toMatchObject({
      translation: liveIndicatorTranslation(collectionView, target),
      opacity: 0,
    });

    manager.renderWhileMovingBetweenItems(0.75);
    expect(indicator(manager).opacity).toBe(0.5);
    manager.renderWhileMovingBetweenItems(1);
    expect(indicator(manager)).toMatchObject({
      translation: liveIndicatorTranslation(collectionView, target),
      opacity: 1,
      uri: target.imageUri,
      color: target.color,
    });
  });

  it('keeps queued Start/End destinations partially visible and clears that state on Continuous entry', () => {
    const { collectionView, manager } = createFocusTransitionCollection();
    const source = collectionView.getFocusInfo(2, 0);
    const queuedTarget = collectionView.getFocusInfo(2, 2);
    const continuousTarget = collectionView.getFocusInfo(0, 2);

    manager.setAndRenderFocusInfo(source);
    manager.setNextFocusInfo(queuedTarget);
    expect(manager.beginRapidPressFocusTransition()).toBe(true);
    manager.renderWhileMovingBetweenItems(1);

    const queued = indicator(manager);
    expect(queued.translation).toEqual(liveIndicatorTranslation(collectionView, queuedTarget));
    expect(queued.opacity).toBeGreaterThan(0);
    expect(queued.opacity).toBeLessThan(1);

    manager.setNextFocusInfo(continuousTarget);
    manager.renderWhileMovingBetweenItems(0.5);
    expect(indicator(manager).opacity).toBe(1);
    expect(manager.completeRapidPressFocusTransition()).toBe(false);
  });
});
