import { describe, it, expect, beforeEach } from 'vitest';
import { useRegistryStore } from './registry-store';
import type { RegistryNode } from '../types/store';

describe('registry-store', () => {
  beforeEach(() => {
    // Reset store state before each test
    useRegistryStore.setState({
      registry: null,
      registryTree: null,
      selectedId: null,
      selectedKey: null
    });
  });

  describe('setRegistry', () => {
    it('should set registry and build tree correctly', () => {
      const mockRegistry: RegistryNode[] = [
        { id: '1', key: 'simpleKey', value: 'simple value' },
        { id: '2', key: 'nested.key', value: 'nested value' }
      ];

      useRegistryStore.getState().setRegistry(mockRegistry);

      const state = useRegistryStore.getState();
      expect(state.registry).toEqual(mockRegistry);
      expect(state.registryTree).toBeDefined();
      expect(state.registryTree?.key).toBe('Registry'); // Root node
    });

    it('should handle empty registry', () => {
      useRegistryStore.getState().setRegistry([]);

      const state = useRegistryStore.getState();
      expect(state.registry).toEqual([]);
      expect(state.registryTree).toBeDefined();
    });
  });

  describe('updateRegistryItem', () => {
    it('should update existing registry item', () => {
      const initialRegistry: RegistryNode[] = [
        { id: '1', key: 'testKey', value: 'old value' },
        { id: '2', key: 'otherKey', value: 'other value' }
      ];

      useRegistryStore.getState().setRegistry(initialRegistry);
      useRegistryStore.getState().updateRegistryItem('testKey', 'new value');

      const state = useRegistryStore.getState();
      expect(state.registry).toEqual([
        { id: '1', key: 'testKey', value: 'new value' },
        { id: '2', key: 'otherKey', value: 'other value' }
      ]);
    });

    it('should add new registry item if key does not exist', () => {
      const initialRegistry: RegistryNode[] = [
        { id: '1', key: 'existingKey', value: 'existing value' }
      ];

      useRegistryStore.getState().setRegistry(initialRegistry);
      useRegistryStore.getState().addRegistryItem('newKey', 'new value');

      const state = useRegistryStore.getState();
      expect(state.registry?.length).toBe(2);
      expect(state.registry).toContainEqual(
        expect.objectContaining({ key: 'newKey', value: 'new value' })
      );
    });
  });

  describe('addRegistryItem', () => {
    it('should add new registry item to existing registry', () => {
      const initialRegistry: RegistryNode[] = [
        { id: '1', key: 'existingKey', value: 'existing value' }
      ];

      useRegistryStore.getState().setRegistry(initialRegistry);
      useRegistryStore.getState().addRegistryItem('newKey', 'new value');

      const state = useRegistryStore.getState();
      expect(state.registry?.length).toBe(2);
      expect(state.registry).toContainEqual(
        expect.objectContaining({ key: 'newKey', value: 'new value' })
      );
    });

    it('should handle adding to empty registry', () => {
      useRegistryStore.getState().setRegistry([]);
      useRegistryStore.getState().addRegistryItem('firstKey', 'first value');

      const state = useRegistryStore.getState();
      expect(state.registry?.length).toBe(1);
      expect(state.registry?.[0]).toEqual(
        expect.objectContaining({ key: 'firstKey', value: 'first value' })
      );
    });
  });

  describe('removeRegistryItem', () => {
    it('should remove existing registry item', () => {
      const initialRegistry: RegistryNode[] = [
        { id: '1', key: 'keepKey', value: 'keep value' },
        { id: '2', key: 'removeKey', value: 'remove value' },
        { id: '3', key: 'anotherKey', value: 'another value' }
      ];

      useRegistryStore.getState().setRegistry(initialRegistry);
      useRegistryStore.getState().removeRegistryItem('removeKey');

      const state = useRegistryStore.getState();
      expect(state.registry?.length).toBe(2);
      expect(state.registry).not.toContainEqual(
        expect.objectContaining({ key: 'removeKey' })
      );
    });

    it('should clear selectedId and selectedKey when removing current selection', () => {
      const initialRegistry: RegistryNode[] = [
        { id: '1', key: 'selectedKey', value: 'selected value' }
      ];

      useRegistryStore.getState().setRegistry(initialRegistry);
      useRegistryStore.getState().setSelectedId('1');
      useRegistryStore.getState().setSelectedKey('selectedKey');

      useRegistryStore.getState().removeRegistryItem('selectedKey');

      const state = useRegistryStore.getState();
      expect(state.selectedId).toBeNull();
      expect(state.selectedKey).toBeNull();
    });

    it('should not crash when removing non-existent key', () => {
      const initialRegistry: RegistryNode[] = [
        { id: '1', key: 'existingKey', value: 'existing value' }
      ];

      useRegistryStore.getState().setRegistry(initialRegistry);
      useRegistryStore.getState().removeRegistryItem('nonExistentKey');

      const state = useRegistryStore.getState();
      expect(state.registry?.length).toBe(1);
    });
  });

  describe('clearRegistry', () => {
    it('should clear all registry data and selection', () => {
      const initialRegistry: RegistryNode[] = [
        { id: '1', key: 'testKey', value: 'test value' }
      ];

      useRegistryStore.getState().setRegistry(initialRegistry);
      useRegistryStore.getState().setSelectedId('1');
      useRegistryStore.getState().setSelectedKey('testKey');

      useRegistryStore.getState().clearRegistry();

      const state = useRegistryStore.getState();
      expect(state.registry).toBeNull();
      expect(state.registryTree).toBeNull();
      expect(state.selectedId).toBeNull();
      expect(state.selectedKey).toBeNull();
    });
  });

  describe('selection management', () => {
    it('should set selectedId correctly', () => {
      useRegistryStore.getState().setSelectedId('test-id');

      const state = useRegistryStore.getState();
      expect(state.selectedId).toBe('test-id');
    });

    it('should set selectedKey correctly', () => {
      useRegistryStore.getState().setSelectedKey('test-key');

      const state = useRegistryStore.getState();
      expect(state.selectedKey).toBe('test-key');
    });
  });
});
