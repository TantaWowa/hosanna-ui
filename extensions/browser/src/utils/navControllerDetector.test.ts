import { describe, it, expect, beforeEach, vi } from 'vitest';
import { navControllerTracker, getExpandedKeysForNavController, getKeysToCollapseForNavController } from './navControllerDetector';
import type { ShortTreeNodeType } from '../types';

/** Helper to create a ShortTreeNodeType with required fields */
function node(_hid: string, label: string, children: ShortTreeNodeType[] = []): ShortTreeNodeType {
  return { id: _hid, _hid, label, children, isCompositeView: false };
}

describe('NavControllerDetector', () => {
  beforeEach(() => {
    navControllerTracker.reset();
    vi.clearAllMocks();
  });

  describe('detectNavControllerChanges', () => {
    it('should detect when a NavController pushes a new screen', () => {
      const initialTree = node('root', 'Root', [
        node('navController1', 'NavControllerView', [
          node('screen1', 'Screen1'),
        ]),
      ]);

      // First call - should not detect changes (initial state)
      let changes = navControllerTracker.detectNavControllerChanges(initialTree);
      expect(changes).toHaveLength(0);

      // Second call with same tree - should not detect changes
      changes = navControllerTracker.detectNavControllerChanges(initialTree);
      expect(changes).toHaveLength(0);

      // Third call with new screen added - should detect change
      const updatedTree = node('root', 'Root', [
        node('navController1', 'NavControllerView', [
          node('screen1', 'Screen1'),
          node('screen2', 'Screen2'),
        ]),
      ]);

      changes = navControllerTracker.detectNavControllerChanges(updatedTree);
      expect(changes).toHaveLength(1);
      expect(changes[0]._hid).toBe('navController1');
    });

    it('should handle multiple NavControllers independently', () => {
      const tree1 = node('root', 'Root', [
        node('navController1', 'NavControllerView', [node('screen1', 'Screen1')]),
        node('navController2', 'NavControllerView', [node('screenA', 'ScreenA')]),
      ]);

      navControllerTracker.detectNavControllerChanges(tree1);

      // Update only navController2 by adding a new screen
      const tree2 = node('root', 'Root', [
        node('navController1', 'NavControllerView', [node('screen1', 'Screen1')]),
        node('navController2', 'NavControllerView', [
          node('screenA', 'ScreenA'),
          node('screenB', 'ScreenB'),
        ]),
      ]);

      const changes = navControllerTracker.detectNavControllerChanges(tree2);
      expect(changes).toHaveLength(1);
      expect(changes[0]._hid).toBe('navController2');
    });

    it('should handle null tree gracefully', () => {
      const changes = navControllerTracker.detectNavControllerChanges(null);
      expect(changes).toHaveLength(0);
    });

    it('should reset tracking state', () => {
      const tree = node('root', 'Root', [
        node('navController1', 'NavControllerView', [node('screen1', 'Screen1')]),
      ]);

      navControllerTracker.detectNavControllerChanges(tree);
      navControllerTracker.reset();

      // After reset, same tree should not trigger change detection
      const changes = navControllerTracker.detectNavControllerChanges(tree);
      expect(changes).toHaveLength(0);
    });
  });

  describe('getExpandedKeysForNavController', () => {
    it('should return NavController and last child keys', () => {
      const navController = node('navController1', 'NavControllerView', [
        node('screen1', 'Screen1'),
        node('screen2', 'Screen2'),
      ]);

      const keys = getExpandedKeysForNavController(navController);
      expect(keys.size).toBe(2);
      expect(keys.has('navController1')).toBe(true);
      expect(keys.has('screen2')).toBe(true); // Last child
      expect(keys.has('screen1')).toBe(false); // Not the last child
    });

    it('should handle NavController with no children', () => {
      const navController = node('navController1', 'NavControllerView', []);

      const keys = getExpandedKeysForNavController(navController);
      expect(keys.size).toBe(1);
      expect(keys.has('navController1')).toBe(true);
    });
  });

  describe('getKeysToCollapseForNavController', () => {
    it('should return all children except the last one', () => {
      const navController = node('navController1', 'NavControllerView', [
        node('screen1', 'Screen1'),
        node('screen2', 'Screen2'),
        node('screen3', 'Screen3'),
      ]);

      const keys = getKeysToCollapseForNavController(navController);
      expect(keys.size).toBe(2);
      expect(keys.has('screen1')).toBe(true);
      expect(keys.has('screen2')).toBe(true);
      expect(keys.has('screen3')).toBe(false); // Last child should not be collapsed
    });

    it('should return empty set when only one child', () => {
      const navController = node('navController1', 'NavControllerView', [
        node('screen1', 'Screen1'),
      ]);

      const keys = getKeysToCollapseForNavController(navController);
      expect(keys.size).toBe(0);
    });

    it('should return empty set when no children', () => {
      const navController = node('navController1', 'NavControllerView', []);

      const keys = getKeysToCollapseForNavController(navController);
      expect(keys.size).toBe(0);
    });
  });
});
