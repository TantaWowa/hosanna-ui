import { describe, it, beforeEach, expect } from 'vitest';
import { CollectionViewFocusEventStateManager } from './CollectionViewFocusEventStateManager';

describe('CollectionViewFocusEventStateManager', () => {
  let stateManager: CollectionViewFocusEventStateManager;

  beforeEach(() => {
    stateManager = new CollectionViewFocusEventStateManager();
  });

  describe('shouldEmitRowBlurForAnimation', () => {
    it('should return true when conditions are met for row blur emission', () => {
      const result = stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false);
      expect(result).toBe(true);
    });

    it('should return false when percentToNextRow is 0', () => {
      const result = stateManager.shouldEmitRowBlurForAnimation(0, 1, false);
      expect(result).toBe(false);
    });

    it('should return false when isSameRow is true', () => {
      const result = stateManager.shouldEmitRowBlurForAnimation(0.5, 1, true);
      expect(result).toBe(false);
    });

    it('should return false when already emitted in this animation', () => {
      // First call should succeed
      stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false);
      stateManager.markRowBlurEmittedForAnimation(1, 0);

      // Second call should fail due to flag
      const result = stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false);
      expect(result).toBe(false);
    });

    it('should return false when same row index was already reported', () => {
      // First call should succeed
      stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false);
      stateManager.markRowBlurEmittedForAnimation(1, 0);

      // Reset animation flags but not reported indices
      stateManager.resetAnimationFlags();

      // Second call with same index should fail
      const result = stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false);
      expect(result).toBe(false);
    });
  });

  describe('shouldEmitRowFocusForAnimation', () => {
    it('should return true when conditions are met for row focus emission', () => {
      const result = stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1);
      expect(result).toBe(true);
    });

    it('should return false when percentToNextRow is less than 1', () => {
      const result = stateManager.shouldEmitRowFocusForAnimation(0.5, 1, 1);
      expect(result).toBe(false);
    });

    it('should return false when focusedRowIndex does not match targetRowIndex', () => {
      const result = stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 2);
      expect(result).toBe(false);
    });

    it('should return false when already emitted in this animation', () => {
      // First call should succeed
      stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1);
      stateManager.markRowFocusEmittedForAnimation(1, 0);

      // Second call should fail due to flag
      const result = stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1);
      expect(result).toBe(false);
    });

    it('should return false when same row index was already reported', () => {
      // First call should succeed
      stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1);
      stateManager.markRowFocusEmittedForAnimation(1, 0);

      // Reset animation flags but not reported indices
      stateManager.resetAnimationFlags();

      // Second call with same index should fail
      const result = stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1);
      expect(result).toBe(false);
    });
  });

  describe('shouldEmitItemBlurForAnimation', () => {
    it('should return true when conditions are met for item blur emission', () => {
      const result = stateManager.shouldEmitItemBlurForAnimation(0.5, 2);
      expect(result).toBe(true);
    });

    it('should return false when percentToNextItem is 0', () => {
      const result = stateManager.shouldEmitItemBlurForAnimation(0, 2);
      expect(result).toBe(false);
    });

    it('should return false when already emitted in this animation', () => {
      // First call should succeed
      stateManager.shouldEmitItemBlurForAnimation(0.5, 2);
      stateManager.markItemBlurEmittedForAnimation(2);

      // Second call should fail due to flag
      const result = stateManager.shouldEmitItemBlurForAnimation(0.5, 2);
      expect(result).toBe(false);
    });

    it('should return false when same item index was already reported', () => {
      // First call should succeed
      stateManager.shouldEmitItemBlurForAnimation(0.5, 2);
      stateManager.markItemBlurEmittedForAnimation(2);

      // Reset animation flags but not reported indices
      stateManager.resetAnimationFlags();

      // Second call with same index should fail
      const result = stateManager.shouldEmitItemBlurForAnimation(0.5, 2);
      expect(result).toBe(false);
    });
  });

  describe('shouldEmitItemFocusForAnimation', () => {
    it('should return true when conditions are met for item focus emission', () => {
      const result = stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2);
      expect(result).toBe(true);
    });

    it('should return false when percentToNextItem is less than 1', () => {
      const result = stateManager.shouldEmitItemFocusForAnimation(0.5, 2, 2);
      expect(result).toBe(false);
    });

    it('should return false when focusedItemIndex does not match targetItemIndex', () => {
      const result = stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 3);
      expect(result).toBe(false);
    });

    it('should return false when already emitted in this animation', () => {
      // First call should succeed
      stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2);
      stateManager.markItemFocusEmittedForAnimation(2);

      // Second call should fail due to flag
      const result = stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2);
      expect(result).toBe(false);
    });

    it('should return false when same item index was already reported', () => {
      // First call should succeed
      stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2);
      stateManager.markItemFocusEmittedForAnimation(2);

      // Reset animation flags but not reported indices
      stateManager.resetAnimationFlags();

      // Second call with same index should fail
      const result = stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2);
      expect(result).toBe(false);
    });
  });

  describe('shouldEmitFocusForDirectChange', () => {
    it('should return true for focus when row index is different', () => {
      const result = stateManager.shouldEmitFocusForDirectChange(true, 1);
      expect(result).toBe(true);
    });

    it('should return false for focus when same row index was already reported', () => {
      // First call should succeed
      stateManager.shouldEmitFocusForDirectChange(true, 1);
      stateManager.markFocusEmittedForDirectChange(true, 1);

      // Second call with same index should fail
      const result = stateManager.shouldEmitFocusForDirectChange(true, 1);
      expect(result).toBe(false);
    });

    it('should return true for blur when row index is different', () => {
      const result = stateManager.shouldEmitFocusForDirectChange(false, 1);
      expect(result).toBe(true);
    });

    it('should return false for blur when same row index was already reported', () => {
      // First call should succeed
      stateManager.shouldEmitFocusForDirectChange(false, 1);
      stateManager.markFocusEmittedForDirectChange(false, 1);

      // Second call with same index should fail
      const result = stateManager.shouldEmitFocusForDirectChange(false, 1);
      expect(result).toBe(false);
    });
  });

  describe('markRowBlurEmittedForAnimation', () => {
    it('should set row blur flags and reset focus flags', () => {
      stateManager.markRowBlurEmittedForAnimation(1, 2);

      // Row blur should be emitted, focus should be reset
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(false); // Already emitted
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1)).toBe(true); // Reset

      // Item blur should be emitted, focus should be reset
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(false); // Already emitted
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2)).toBe(true); // Reset
    });

    it('should update reported indices correctly', () => {
      stateManager.markRowBlurEmittedForAnimation(1, 2);

      // Should not emit again for same indices
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(false);

      // Should be able to emit focus for same row (focused indices are reset to -1)
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1)).toBe(true);

      // Should not emit again for same item indices
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(false);
      // Should be able to emit focus for same item (focused item index is reset to -1)
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2)).toBe(true);
    });

    it('should reset focused indices to -1', () => {
      // Set focused indices first
      stateManager.markRowFocusEmittedForAnimation(5, 6);

      // Then mark blur
      stateManager.markRowBlurEmittedForAnimation(1, 2);

      // Should allow emitting focus for different indices now
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 3, 3)).toBe(true);
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 3, 3)).toBe(true);
    });
  });

  describe('markRowFocusEmittedForAnimation', () => {
    it('should set row focus flags and reset blur flags', () => {
      stateManager.markRowFocusEmittedForAnimation(1, 2);

      // Row focus should be emitted, blur should be reset
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1)).toBe(false); // Already emitted
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(true); // Reset

      // Item focus should be emitted, blur should be reset
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2)).toBe(false); // Already emitted
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(true); // Reset
    });

    it('should update reported indices correctly', () => {
      stateManager.markRowFocusEmittedForAnimation(1, 2);

      // Should not emit again for same indices
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1)).toBe(false);

      // Should be able to emit blur for same row (blurred indices are reset to -1)
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(true);

      // Should not emit again for same item indices
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2)).toBe(false);
      // Should be able to emit blur for same item (blurred item index is reset to -1)
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(true);
    });

    it('should reset blurred indices to -1', () => {
      // Set blurred indices first
      stateManager.markRowBlurEmittedForAnimation(5, 6);

      // Then mark focus
      stateManager.markRowFocusEmittedForAnimation(1, 2);

      // Should allow emitting blur for different indices now
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 3, false)).toBe(true);
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 3)).toBe(true);
    });
  });

  describe('markItemBlurEmittedForAnimation', () => {
    it('should set item blur flags and reset item focus flags', () => {
      stateManager.markItemBlurEmittedForAnimation(2);

      // Item blur should be emitted, focus should be reset
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(false); // Already emitted
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2)).toBe(true); // Reset
    });

    it('should update reported item indices correctly', () => {
      stateManager.markItemBlurEmittedForAnimation(2);

      // Should not emit again for same index
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(false);
      // Should be able to emit focus for same item (focused item index is reset to -1)
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2)).toBe(true);
    });

    it('should reset focused item index to -1', () => {
      // Set focused index first
      stateManager.markItemFocusEmittedForAnimation(5);

      // Then mark blur
      stateManager.markItemBlurEmittedForAnimation(2);

      // Should allow emitting focus for different index now
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 3, 3)).toBe(true);
    });
  });

  describe('markItemFocusEmittedForAnimation', () => {
    it('should set item focus flags and reset item blur flags', () => {
      stateManager.markItemFocusEmittedForAnimation(2);

      // Item focus should be emitted, blur should be reset
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2)).toBe(false); // Already emitted
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(true); // Reset
    });

    it('should update reported item indices correctly', () => {
      stateManager.markItemFocusEmittedForAnimation(2);

      // Should not emit again for same index
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 2, 2)).toBe(false);
      // Should be able to emit blur for same item (blurred item index is reset to -1)
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(true);
    });

    it('should reset blurred item index to -1', () => {
      // Set blurred index first
      stateManager.markItemBlurEmittedForAnimation(5);

      // Then mark focus
      stateManager.markItemFocusEmittedForAnimation(2);

      // Should allow emitting blur for different index now
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 3)).toBe(true);
    });
  });

  describe('markFocusEmittedForDirectChange', () => {
    it('should update focused row index when isFocused is true', () => {
      stateManager.markFocusEmittedForDirectChange(true, 1);

      // Should not emit focus again for same index
      expect(stateManager.shouldEmitFocusForDirectChange(true, 1)).toBe(false);
      // Should still allow blur for same index (blurred index not set)
      expect(stateManager.shouldEmitFocusForDirectChange(false, 1)).toBe(true);
    });

    it('should update blurred row index when isFocused is false', () => {
      stateManager.markFocusEmittedForDirectChange(false, 1);

      // Should not emit blur again for same index
      expect(stateManager.shouldEmitFocusForDirectChange(false, 1)).toBe(false);
      // Should still allow focus for same index (focused index not set)
      expect(stateManager.shouldEmitFocusForDirectChange(true, 1)).toBe(true);
    });

    it('should set animation flags correctly', () => {
      stateManager.markFocusEmittedForDirectChange(true, 1);

      // Row focus should be marked as emitted
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 1, 1)).toBe(false);

      stateManager.resetAnimationFlags();

      stateManager.markFocusEmittedForDirectChange(false, 2);

      // Row blur should be marked as emitted
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 2, false)).toBe(false);
    });
  });

  describe('resetAnimationFlags', () => {
    it('should reset all animation emission flags', () => {
      // Set all flags to true
      stateManager.markRowBlurEmittedForAnimation(1, 2);
      stateManager.markRowFocusEmittedForAnimation(3, 4);
      stateManager.markItemBlurEmittedForAnimation(5);
      stateManager.markItemFocusEmittedForAnimation(6);

      // Reset flags
      stateManager.resetAnimationFlags();

      // All should be resettable now (except for reported indices)
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 7, false)).toBe(true);
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 8, 8)).toBe(true);
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 9)).toBe(true);
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 10, 10)).toBe(true);
    });

    it('should not reset reported indices', () => {
      // Set indices
      stateManager.markRowBlurEmittedForAnimation(1, 2);

      // Reset flags
      stateManager.resetAnimationFlags();

      // Should still prevent emission for same indices
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(false);
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(false);
    });
  });

  describe('resetDirectChangeFlags', () => {
    it('should reset all reported indices to -1', () => {
      // Set some indices
      stateManager.markRowBlurEmittedForAnimation(1, 2);
      stateManager.markRowFocusEmittedForAnimation(3, 4);
      stateManager.markItemBlurEmittedForAnimation(5);
      stateManager.markItemFocusEmittedForAnimation(6);

      // Reset direct change flags
      stateManager.resetDirectChangeFlags();

      // The last markRowFocusEmittedForAnimation reset all blur flags and set all focus flags
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(true); // Row blur flag was reset by focus mark
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 3, 3)).toBe(false); // Row focus flag still set
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(true); // Item blur flag was reset by focus mark
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 4, 4)).toBe(false); // Item focus flag still set
    });

    it('should not reset animation flags', () => {
      // Set flags
      stateManager.markRowBlurEmittedForAnimation(1, 2);

      // Reset direct change flags
      stateManager.resetDirectChangeFlags();

      // Animation flags should still prevent emission
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 7, false)).toBe(false);
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 8)).toBe(false);
    });
  });

  describe('integration scenarios', () => {
    it('should handle complete animation cycle from row blur to row focus', () => {
      // Start with row blur
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(true);
      stateManager.markRowBlurEmittedForAnimation(1, 2);

      // Should not emit row blur again
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(false);

      // Should be able to emit row focus for different row
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 2, 2)).toBe(true);
      stateManager.markRowFocusEmittedForAnimation(2, 3);

      // Should not emit row focus again
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 2, 2)).toBe(false);
    });

    it('should handle complete animation cycle from item blur to item focus', () => {
      // Start with item blur
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(true);
      stateManager.markItemBlurEmittedForAnimation(2);

      // Should not emit item blur again
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(false);

      // Should be able to emit item focus for different item
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 3, 3)).toBe(true);
      stateManager.markItemFocusEmittedForAnimation(3);

      // Should not emit item focus again
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 3, 3)).toBe(false);
    });

    it('should handle mixed row and item events correctly', () => {
      // Start with row blur (includes item blur)
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(true);
      stateManager.markRowBlurEmittedForAnimation(1, 2);

      // Should not emit row or item blur again
      expect(stateManager.shouldEmitRowBlurForAnimation(0.5, 1, false)).toBe(false);
      expect(stateManager.shouldEmitItemBlurForAnimation(0.5, 2)).toBe(false);

      // Should be able to emit item focus separately
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 3, 3)).toBe(true);
      stateManager.markItemFocusEmittedForAnimation(3);

      // Should not emit item focus again
      expect(stateManager.shouldEmitItemFocusForAnimation(1.0, 3, 3)).toBe(false);

      // Row focus should still be allowed
      expect(stateManager.shouldEmitRowFocusForAnimation(1.0, 4, 4)).toBe(true);
    });
  });
});
