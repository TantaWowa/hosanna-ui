import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CollectionViewInteractions, ICollectionInteraction, CollectionViewInteractionType } from './CollectionViewInteractions';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';

// Mock HsDate.now() to return a consistent timestamp for testing
const MOCK_TIMESTAMP = 1000000 as roLongInteger;
let mockTimestampCounter = 0;

vi.mock('@hs-src/hosanna-bridge-core/hs-date', () => ({
  HsDate: {
    now: vi.fn(() => {
      // Return incrementing timestamps to simulate time passing
      return (MOCK_TIMESTAMP + mockTimestampCounter++ * 100) as roLongInteger;
    })
  }
}));

describe('CollectionViewInteractions', () => {
  let interactions: CollectionViewInteractions;

  beforeEach(() => {
    interactions = new CollectionViewInteractions();
    mockTimestampCounter = 0; // Reset timestamp counter for each test
  });

  describe('addInteraction', () => {
    it('should set isInteracting to true when adding first interaction', () => {
      expect(interactions.isInteracting).toBe(false);
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.isInteracting).toBe(true);
    });

    it('should set lastTime when adding first interaction', () => {
      expect(interactions.lastTime).toBe(0);
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.lastTime).toBeGreaterThan(0);
    });

    it('should set initializationType and lastInteractionType correctly for press', () => {
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.initializationType).toBe(CollectionViewInteractionType.press);
      expect(interactions.lastInteractionType).toBe(CollectionViewInteractionType.press);
      expect(interactions.accumulatedPresses).toBe(1);
    });

    it('should set initializationType and lastInteractionType correctly for longPress', () => {
      interactions.addInteraction({ type: CollectionViewInteractionType.longPress, key: Key.Down });
      expect(interactions.initializationType).toBe(CollectionViewInteractionType.longPress);
      expect(interactions.lastInteractionType).toBe(CollectionViewInteractionType.longPress);
      expect(interactions.accumulatedPresses).toBe(0);
    });

    it('should set initializationType and lastInteractionType correctly for jump', () => {
      interactions.addInteraction({ type: CollectionViewInteractionType.jump });
      expect(interactions.initializationType).toBe(CollectionViewInteractionType.jump);
      expect(interactions.lastInteractionType).toBe(CollectionViewInteractionType.jump);
      expect(interactions.accumulatedPresses).toBe(0);
    });

    it('should set initializationType and lastInteractionType correctly for animation', () => {
      interactions.addInteraction({ type: CollectionViewInteractionType.animation });
      expect(interactions.initializationType).toBe(CollectionViewInteractionType.animation);
      expect(interactions.lastInteractionType).toBe(CollectionViewInteractionType.animation);
      expect(interactions.accumulatedPresses).toBe(0);
    });

    it('should set direction correctly based on key', () => {
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.direction).toBe(1);

      interactions.reset();
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Right });
      expect(interactions.direction).toBe(1);

      interactions.reset();
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Up });
      expect(interactions.direction).toBe(-1);

      interactions.reset();
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Left });
      expect(interactions.direction).toBe(-1);
    });

    it('should add press interaction to queue when already interacting with same direction', () => {
      // Start first interaction
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.isInteracting).toBe(true);
      expect(interactions.nextActions.length).toBe(0);

      // Add second interaction in same direction
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.nextActions.length).toBe(1);
      expect(interactions.nextActions[0].type).toBe(CollectionViewInteractionType.press);
      expect(interactions.nextActions[0].key).toBe(Key.Down);
    });

    it('should clear queue and add when direction changes', () => {
      // Start with Right
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Right });
      expect(interactions.isInteracting).toBe(true);

      // Add more Right presses
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Right });
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Right });
      expect(interactions.nextActions.length).toBe(2);

      // Change to Left - should clear queue
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Left });
      expect(interactions.nextActions.length).toBe(1);
      expect(interactions.nextActions[0].key).toBe(Key.Left);
    });

    it('should clear queue when long press is added', () => {
      // Start with Down press
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.nextActions.length).toBe(1);

      // Add long press - should clear queue
      interactions.addInteraction({ type: CollectionViewInteractionType.longPress, key: Key.Down });
      expect(interactions.nextActions.length).toBe(1);
      expect(interactions.nextActions[0].type).toBe(CollectionViewInteractionType.longPress);
    });

    it('should handle API-initiated jump interaction', () => {
      interactions.addInteraction({ type: CollectionViewInteractionType.jump });
      expect(interactions.isInteracting).toBe(true);
      expect(interactions.nextActions.length).toBe(0);
    });

    it('should handle API-initiated animation interaction', () => {
      interactions.addInteraction({ type: CollectionViewInteractionType.animation });
      expect(interactions.isInteracting).toBe(true);
      expect(interactions.nextActions.length).toBe(0);
    });

    it('should clear queue when API-initiated interaction interrupts', () => {
      // Start with press interactions
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.nextActions.length).toBe(1);

      // API-initiated jump should clear queue
      interactions.addInteraction({ type: CollectionViewInteractionType.jump });
      expect(interactions.nextActions.length).toBe(1);
      expect(interactions.nextActions[0].type).toBe(CollectionViewInteractionType.jump);
    });
  });

  describe('popInteraction', () => {
    it('should return undefined and keep isInteracting unchanged when queue is empty', () => {
      interactions.isInteracting = true;
      const result = interactions.popInteraction();
      expect(result).toBeUndefined();
      // popInteraction doesn't modify isInteracting - caller is responsible
      expect(interactions.isInteracting).toBe(true);
    });

    it('should return first interaction and keep isInteracting true when queue has items', () => {
      interactions.isInteracting = true;
      const interaction1: ICollectionInteraction = { type: CollectionViewInteractionType.press, key: Key.Down };
      const interaction2: ICollectionInteraction = { type: CollectionViewInteractionType.press, key: Key.Down };
      interactions.nextActions.push(interaction1, interaction2);

      const result = interactions.popInteraction();
      expect(result).toEqual(interaction1);
      expect(interactions.nextActions.length).toBe(1);
      expect(interactions.isInteracting).toBe(true);
    });

    it('should return second interaction and keep isInteracting true when queue has one item', () => {
      interactions.isInteracting = true;
      const interaction: ICollectionInteraction = { type: CollectionViewInteractionType.press, key: Key.Down };
      interactions.nextActions.push(interaction);

      const result = interactions.popInteraction();
      expect(result).toEqual(interaction);
      expect(interactions.nextActions.length).toBe(0);
      // popInteraction doesn't modify isInteracting - caller is responsible
      expect(interactions.isInteracting).toBe(true);
    });

    it('should return undefined and keep isInteracting unchanged when popping from empty queue', () => {
      interactions.isInteracting = true;
      const interaction: ICollectionInteraction = { type: CollectionViewInteractionType.press, key: Key.Down };
      interactions.nextActions.push(interaction);

      interactions.popInteraction(); // Pop the item
      const result = interactions.popInteraction(); // Try to pop again
      expect(result).toBeUndefined();
      // popInteraction doesn't modify isInteracting - caller is responsible
      expect(interactions.isInteracting).toBe(true);
    });
  });

  describe('reset', () => {
    it('should reset all state including isInteracting and nextActions', () => {
      interactions.isInteracting = true;
      interactions.nextActions.push({ type: CollectionViewInteractionType.press, key: Key.Down });
      interactions.direction = -1;
      interactions.accumulatedPresses = 5;
      interactions.lastTime = 1000 as roLongInteger;
      interactions.initializationType = CollectionViewInteractionType.longPress;
      interactions.lastInteractionType = CollectionViewInteractionType.longPress;
      interactions.startIndex = [5, 2];
      interactions.originalTargetIndex = [7, 3];
      interactions.isListAnimatingToTargetIndex = true;

      interactions.reset();

      expect(interactions.isInteracting).toBe(false);
      expect(interactions.nextActions.length).toBe(0);
      expect(interactions.direction).toBe(1);
      expect(interactions.accumulatedPresses).toBe(0);
      expect(interactions.lastTime).toBe(0);
      expect(interactions.initializationType).toBe(CollectionViewInteractionType.press);
      expect(interactions.lastInteractionType).toBe(CollectionViewInteractionType.press);
      expect(interactions.startIndex).toEqual([-1, -1]);
      expect(interactions.originalTargetIndex).toEqual([-1, -1]);
      expect(interactions.isListAnimatingToTargetIndex).toBe(false);
    });
  });

  describe('updateForAnimation', () => {
    it('should set isInteracting to true when starting animation', () => {
      expect(interactions.isInteracting).toBe(false);
      interactions.updateForAnimation([5, 2]);
      expect(interactions.isInteracting).toBe(true);
    });

    it('should set startIndex and originalTargetIndex when starting new animation', () => {
      interactions.updateForAnimation([5, 2]);
      expect(interactions.startIndex).toEqual([5, 2]);
      expect(interactions.originalTargetIndex).toEqual([5, 2]);
      expect(interactions.isListAnimatingToTargetIndex).toBe(true);
      expect(interactions.lastInteractionType).toBe(CollectionViewInteractionType.animation);
    });

    it('should update originalTargetIndex when extending existing animation', () => {
      interactions.updateForAnimation([5, 2]);
      expect(interactions.originalTargetIndex).toEqual([5, 2]);

      // Extend animation
      interactions.updateForAnimation([7, 3]);
      expect(interactions.originalTargetIndex).toEqual([7, 3]);
      expect(interactions.isListAnimatingToTargetIndex).toBe(true);
    });

    it('should not update originalTargetIndex if already extended', () => {
      interactions.updateForAnimation([5, 2]);
      interactions.updateForAnimation([7, 3]);
      const originalTarget = [...interactions.originalTargetIndex];

      // Further extension should not change originalTargetIndex
      interactions.updateForAnimation([8, 4]);
      expect(interactions.originalTargetIndex).toEqual(originalTarget);
    });
  });

  describe('updateForPress', () => {
    it('should handle long press correctly', () => {
      interactions.updateForPress(1, true, 1000 as roLongInteger);
      expect(interactions.initializationType).toBe(CollectionViewInteractionType.longPress);
      expect(interactions.lastInteractionType).toBe(CollectionViewInteractionType.longPress);
      expect(interactions.accumulatedPresses).toBe(0);
      expect(interactions.direction).toBe(1);
      expect(interactions.lastTime).toBe(1000);
    });

    it('should accumulate rapid presses in same direction', () => {
      interactions.direction = 1;
      interactions.lastInteractionType = CollectionViewInteractionType.press;
      interactions.lastTime = 1000 as roLongInteger;

      // Rapid press within window (300ms)
      interactions.updateForPress(1, false, 1200 as roLongInteger);
      expect(interactions.accumulatedPresses).toBe(1);

      // Another rapid press
      interactions.updateForPress(1, false, 1400 as roLongInteger);
      expect(interactions.accumulatedPresses).toBe(2);
    });

    it('should reset accumulation when press is outside rapid tap window', () => {
      interactions.direction = 1;
      interactions.lastInteractionType = CollectionViewInteractionType.press;
      interactions.lastTime = 1000 as roLongInteger;

      // Press outside window (>300ms)
      interactions.updateForPress(1, false, 1500 as roLongInteger);
      expect(interactions.accumulatedPresses).toBe(1);
    });

    it('should reset accumulation when direction changes', () => {
      interactions.direction = 1;
      interactions.lastInteractionType = CollectionViewInteractionType.press;
      interactions.lastTime = 1000 as roLongInteger;

      // Change direction
      interactions.updateForPress(-1, false, 1200 as roLongInteger);
      expect(interactions.accumulatedPresses).toBe(1);
      expect(interactions.direction).toBe(-1);
    });

    it('should reset accumulation when lastInteractionType is not press', () => {
      interactions.direction = 1;
      interactions.lastInteractionType = CollectionViewInteractionType.longPress;
      interactions.lastTime = 1000 as roLongInteger;

      interactions.updateForPress(1, false, 1200 as roLongInteger);
      expect(interactions.accumulatedPresses).toBe(1);
    });
  });

  describe('updateForJump', () => {
    it('should set all jump-related state correctly', () => {
      interactions.updateForJump([10, 5]);
      expect(interactions.initializationType).toBe(CollectionViewInteractionType.jump);
      expect(interactions.startIndex).toEqual([10, 5]);
      expect(interactions.originalTargetIndex).toEqual([10, 5]);
      expect(interactions.isListAnimatingToTargetIndex).toBe(false);
      expect(interactions.lastInteractionType).toBe(CollectionViewInteractionType.jump);
      expect(interactions.accumulatedPresses).toBe(0);
    });
  });

  describe('shouldAccumulatePress', () => {
    it('should return false when not animating', () => {
      interactions.isListAnimatingToTargetIndex = false;
      expect(interactions.shouldAccumulatePress(1, 1000)).toBe(false);
    });

    it('should return false when direction differs', () => {
      interactions.isListAnimatingToTargetIndex = true;
      interactions.direction = 1;
      expect(interactions.shouldAccumulatePress(-1, 1000)).toBe(false);
    });

    it('should return true when rapid press in same direction during animation', () => {
      interactions.isListAnimatingToTargetIndex = true;
      interactions.direction = 1;
      interactions.lastTime = 1000 as roLongInteger;

      // Press within rapid tap window (<300ms)
      expect(interactions.shouldAccumulatePress(1, 1200)).toBe(true);
    });

    it('should return false when press is outside rapid tap window', () => {
      interactions.isListAnimatingToTargetIndex = true;
      interactions.direction = 1;
      interactions.lastTime = 1000 as roLongInteger;

      // Press outside rapid tap window (>300ms)
      expect(interactions.shouldAccumulatePress(1, 1500)).toBe(false);
    });
  });

  describe('getExtendedTargetIndices', () => {
    it('should move at least one row', () => {
      const getNextValidRowIndex = vi.fn((startRowIndex: number, direction: number) => {
        return startRowIndex + direction;
      });
      const getRowTargetItemIndex = vi.fn(() => 0);

      interactions.accumulatedPresses = 0;
      const result = interactions.getExtendedTargetIndices(
        [5, 2],
        1,
        getNextValidRowIndex,
        getRowTargetItemIndex
      );

      expect(result).toEqual([6, 0]);
      expect(getNextValidRowIndex).toHaveBeenCalledWith(5, 1);
    });

    it('should move multiple rows based on accumulated presses', () => {
      const getNextValidRowIndex = vi.fn((startRowIndex: number, direction: number) => {
        return startRowIndex + direction;
      });
      const getRowTargetItemIndex = vi.fn(() => 3);

      interactions.accumulatedPresses = 3;
      const result = interactions.getExtendedTargetIndices(
        [5, 2],
        1,
        getNextValidRowIndex,
        getRowTargetItemIndex
      );

      // Starting at 5, moving 3 rows: 5 -> 6 -> 7 -> 8
      expect(result).toEqual([8, 3]);
      expect(getNextValidRowIndex).toHaveBeenCalledTimes(3); // 3 moves
    });

    it('should stop when cannot move further', () => {
      const getNextValidRowIndex = vi.fn((startRowIndex: number, direction: number) => {
        // Can only move once, then return same index
        if (startRowIndex === 5) return 6;
        return startRowIndex;
      });
      const getRowTargetItemIndex = vi.fn(() => 2);

      interactions.accumulatedPresses = 5;
      const result = interactions.getExtendedTargetIndices(
        [5, 2],
        1,
        getNextValidRowIndex,
        getRowTargetItemIndex
      );

      expect(result).toEqual([6, 2]);
      expect(getNextValidRowIndex).toHaveBeenCalledTimes(2); // Stops when can't move
    });

    it('should handle negative direction correctly', () => {
      const getNextValidRowIndex = vi.fn((startRowIndex: number, direction: number) => {
        return startRowIndex + direction;
      });
      const getRowTargetItemIndex = vi.fn(() => 1);

      interactions.accumulatedPresses = 2;
      const result = interactions.getExtendedTargetIndices(
        [10, 5],
        -1,
        getNextValidRowIndex,
        getRowTargetItemIndex
      );

      // Starting at 10, moving 2 rows: 10 -> 9 -> 8
      expect(result).toEqual([8, 1]);
    });
  });

  describe('integration scenarios', () => {
    it('should handle multiple down presses during animation', () => {
      // First press starts interaction
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.isInteracting).toBe(true);
      expect(interactions.nextActions.length).toBe(0);

      // Subsequent presses are queued
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.nextActions.length).toBe(2);
    });

    it('should handle direction change - right then left', () => {
      // Start with Right
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Right });
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Right });
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Right });
      expect(interactions.nextActions.length).toBe(2);

      // Change to Left - should clear queue
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Left });
      expect(interactions.nextActions.length).toBe(1);
      expect(interactions.nextActions[0].key).toBe(Key.Left);
    });

    it('should handle direction change - down then up', () => {
      // Start with Down
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.nextActions.length).toBe(2);

      // Change to Up - should clear queue
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Up });
      expect(interactions.nextActions.length).toBe(1);
      expect(interactions.nextActions[0].key).toBe(Key.Up);
    });

    it('should handle API-initiated animation interruption', () => {
      // Simulate API-initiated animation
      interactions.isInteracting = true;
      expect(interactions.isInteracting).toBe(true);

      // Keypress interrupts
      interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
      expect(interactions.nextActions.length).toBe(1);
      expect(interactions.nextActions[0].type).toBe(CollectionViewInteractionType.press);
    });
  });
});



