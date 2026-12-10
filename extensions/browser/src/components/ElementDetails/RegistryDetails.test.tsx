import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import RegistryDetails from './RegistryDetails';
import type { RegistryTreeNode } from '../../types/store';
import '@testing-library/jest-dom';

describe('RegistryDetails', () => {
  const mockOnChange = vi.fn();
  const mockOnRemove = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('root registry display', () => {
    it('should display registry root information', () => {
      const rootNode: RegistryTreeNode = {
        id: 'registry-root',
        key: 'Registry',
        label: 'Registry',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryDetails
          selectedId="registry-root"
          selectedKey="Registry"
          registryTree={rootNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      // Check that the header shows "Registry"
      expect(screen.getByRole('heading', { level: 3, name: 'Registry' })).toBeInTheDocument();
      expect(screen.getByText('null')).toBeInTheDocument();
    });

    it('should not show Value field for root registry', () => {
      const rootNode: RegistryTreeNode = {
        id: 'registry-root',
        key: 'Registry',
        label: 'Registry',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryDetails
          selectedId="registry-root"
          selectedKey="Registry"
          registryTree={rootNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.queryByText('Value')).not.toBeInTheDocument();
    });
  });

  describe('section display', () => {
    it('should display section information', () => {
      const sectionNode: RegistryTreeNode = {
        id: 'section-1',
        key: 'springboardscreen',
        label: 'springboardscreen',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryDetails
          selectedId="section-1"
          selectedKey="springboardscreen"
          registryTree={sectionNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getByText('springboardscreen')).toBeInTheDocument();
      expect(screen.getByText('null')).toBeInTheDocument();
    });

    it('should not show Value field for sections', () => {
      const sectionNode: RegistryTreeNode = {
        id: 'section-1',
        key: 'springboardscreen',
        label: 'springboardscreen',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryDetails
          selectedId="section-1"
          selectedKey="springboardscreen"
          registryTree={sectionNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.queryByText('Value')).not.toBeInTheDocument();
    });
  });

  describe('regular item display', () => {
    it('should display regular registry item with value', () => {
      const itemNode: RegistryTreeNode = {
        id: 'item-1',
        key: 'parent.simpleKey',
        label: 'simpleKey',
        value: 'simple value',
        children: [],
        isLeaf: true
      };

      render(
        <RegistryDetails
          selectedId="item-1"
          selectedKey="parent.simpleKey"
          registryTree={itemNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getByText('parent.simpleKey')).toBeInTheDocument();
      expect(screen.getByText('"simple value"')).toBeInTheDocument();
      expect(screen.getByText('string')).toBeInTheDocument();
    });

    it('should show Value field for regular items', () => {
      const itemNode: RegistryTreeNode = {
        id: 'item-1',
        key: 'parent.simpleKey',
        label: 'simpleKey',
        value: 'simple value',
        children: [],
        isLeaf: true
      };

      render(
        <RegistryDetails
          selectedId="item-1"
          selectedKey="parent.simpleKey"
          registryTree={itemNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getByText('Value')).toBeInTheDocument();
    });
  });

  describe('array element display', () => {
    it('should display array element correctly', () => {
      const arrayElementNode: RegistryTreeNode = {
        id: 'array-1',
        key: 'parentArray[0]',
        label: '0',
        value: 'array item value',
        children: [],
        isLeaf: true
      };

      render(
        <RegistryDetails
          selectedId="array-1"
          selectedKey="parentArray[0]"
          registryTree={arrayElementNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getByText('parentArray[0]')).toBeInTheDocument();
      expect(screen.getByText('string')).toBeInTheDocument();
    });
  });

  describe('type detection', () => {
    it('should detect string type', () => {
      const stringNode: RegistryTreeNode = {
        id: 'item-1',
        key: 'stringKey',
        label: 'stringKey',
        value: 'string value',
        children: [],
        isLeaf: true
      };

      render(
        <RegistryDetails
          selectedId="item-1"
          selectedKey="stringKey"
          registryTree={stringNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getByText('string')).toBeInTheDocument();
    });

    it('should detect array type', () => {
      const arrayNode: RegistryTreeNode = {
        id: 'item-1',
        key: 'arrayKey',
        label: 'arrayKey',
        value: ['item1', 'item2'],
        children: [],
        isLeaf: false
      };

      render(
        <RegistryDetails
          selectedId="item-1"
          selectedKey="arrayKey"
          registryTree={arrayNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getByText('Array')).toBeInTheDocument();
    });

    it('should detect null type', () => {
      const nullNode: RegistryTreeNode = {
        id: 'item-1',
        key: 'nullKey',
        label: 'nullKey',
        value: null,
        children: [],
        isLeaf: true
      };

      render(
        <RegistryDetails
          selectedId="item-1"
          selectedKey="nullKey"
          registryTree={nullNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      // Check that null appears (could be in value display and type)
      const nullElements = screen.getAllByText('null');
      expect(nullElements.length).toBeGreaterThan(0);
    });

    it('should detect object type', () => {
      const objectNode: RegistryTreeNode = {
        id: 'item-1',
        key: 'objectKey',
        label: 'objectKey',
        value: { nested: 'value' },
        children: [],
        isLeaf: false
      };

      render(
        <RegistryDetails
          selectedId="item-1"
          selectedKey="objectKey"
          registryTree={objectNode}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getByText('object')).toBeInTheDocument();
    });
  });

  describe('no selection', () => {
    it('should show no selection message when selectedId is null', () => {
      render(
        <RegistryDetails
          selectedId={null}
          selectedKey={null}
          registryTree={null}
          onChange={mockOnChange}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getByText('Registry Properties')).toBeInTheDocument();
      expect(screen.getByText('Select a registry item to view properties')).toBeInTheDocument();
    });
  });
});
