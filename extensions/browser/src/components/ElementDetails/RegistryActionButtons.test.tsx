import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import RegistryActionButtons from './RegistryActionButtons';
import '@testing-library/jest-dom';

// Mock Tooltip component
vi.mock('../shared/Tooltip', () => ({
  default: ({ children, content }: { children: React.ReactNode; content: string }) => (
    <div data-testid="tooltip" title={content}>
      {children}
    </div>
  ),
}));

describe('RegistryActionButtons', () => {
  const mockOnExport = vi.fn();
  const mockOnImport = vi.fn();
  const mockOnAddItem = vi.fn();
  const mockOnDelete = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('export/import buttons', () => {
    it('should show export and import buttons only for registry root', () => {
      const rootNode = {
        id: 'registry-root',
        key: 'Registry',
        label: 'Registry',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryActionButtons
          selectedNode={rootNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onAddItem={mockOnAddItem}
          onDeleteClick={mockOnDelete}
          hasRegistryData={true}
        />
      );

      const tooltips = screen.getAllByTestId('tooltip');
      expect(tooltips).toHaveLength(4); // Add, Export, Import, and Delete buttons
      expect(tooltips.some(t => t.getAttribute('title') === 'Add Registry Item')).toBe(true);
      expect(tooltips.some(t => t.getAttribute('title') === 'Export Registry')).toBe(true);
      expect(tooltips.some(t => t.getAttribute('title') === 'Import Registry')).toBe(true);
      expect(tooltips.some(t => t.getAttribute('title') === 'Clear Registry')).toBe(true);
    });

    it('should not show export and import buttons for non-root nodes', () => {
      const regularNode = {
        id: 'some-id',
        key: 'someKey',
        label: 'someKey',
        value: 'some value',
        children: [],
        isLeaf: true
      };

      render(
        <RegistryActionButtons
          selectedNode={regularNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onDeleteClick={mockOnDelete}
        />
      );

      expect(screen.queryByTitle('Export Registry')).not.toBeInTheDocument();
      expect(screen.queryByTitle('Import Registry')).not.toBeInTheDocument();
    });
  });

  describe('delete button', () => {
    it('should always show delete button, but disabled for section nodes', () => {
      const sectionNode = {
        id: 'section-id',
        key: 'app',
        label: 'app',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryActionButtons
          selectedNode={sectionNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onDeleteClick={mockOnDelete}
        />
      );

      // Delete button should always be present
      expect(screen.getByTestId('tooltip')).toBeInTheDocument();
    });

    it('should show delete button for registry root', () => {
      const rootNode = {
        id: 'registry-root',
        key: 'Registry',
        label: 'Registry',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryActionButtons
          selectedNode={rootNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onAddItem={mockOnAddItem}
          onDeleteClick={mockOnDelete}
          hasRegistryData={true}
        />
      );

      const tooltips = screen.getAllByTestId('tooltip');
      const clearTooltip = tooltips.find(t => t.getAttribute('title') === 'Clear Registry');
      expect(clearTooltip).toBeInTheDocument();
    });

    it('should show delete button for nodes with values', () => {
      const valueNode = {
        id: 'some-id',
        key: 'someKey',
        label: 'someKey',
        value: 'some value',
        children: [],
        isLeaf: true
      };

      render(
        <RegistryActionButtons
          selectedNode={valueNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onDeleteClick={mockOnDelete}
        />
      );

      const tooltip = screen.getByTestId('tooltip');
      expect(tooltip).toHaveAttribute('title', 'Remove item');
    });

    it('should show delete button for array elements', () => {
      const arrayElementNode = {
        id: 'array-element-id',
        key: 'parent[0]',
        label: '0',
        value: 'array item',
        children: [],
        isLeaf: true
      };

      render(
        <RegistryActionButtons
          selectedNode={arrayElementNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onDeleteClick={mockOnDelete}
        />
      );

      const tooltip = screen.getByTestId('tooltip');
      expect(tooltip).toHaveAttribute('title', 'Remove item');
    });

    it('should show enabled delete button for array elements with null values', () => {
      const arrayElementNode = {
        id: 'array-element-id',
        key: 'lastvisitedscreens[4]',
        label: '4: null',
        value: null,
        children: [],
        isLeaf: true
      };

      render(
        <RegistryActionButtons
          selectedNode={arrayElementNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onDeleteClick={mockOnDelete}
        />
      );

      // Should show enabled delete button for array elements even with null values
      const tooltip = screen.getByTestId('tooltip');
      expect(tooltip).toHaveAttribute('title', 'Remove item');

      const deleteButton = tooltip.querySelector('button');
      expect(deleteButton).not.toBeDisabled();
      expect(deleteButton).toHaveClass('cursor-pointer');
    });

    it('should show enabled delete button for registry items with null values', () => {
      const nullValueNode = {
        id: 'null-value-id',
        key: 'springboardscreen.autoopenlastscreen',
        label: 'autoopenlastscreen: null',
        value: null,
        children: [],
        isLeaf: true
      };

      render(
        <RegistryActionButtons
          selectedNode={nullValueNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onDeleteClick={mockOnDelete}
        />
      );

      // Should show enabled delete button for registry items even with null values
      const tooltip = screen.getByTestId('tooltip');
      expect(tooltip).toHaveAttribute('title', 'Remove item');

      const deleteButton = tooltip.querySelector('button');
      expect(deleteButton).not.toBeDisabled();
      expect(deleteButton).toHaveClass('cursor-pointer');
    });

    it('should show disabled delete button for section nodes (value: null)', () => {
      const sectionNode = {
        id: 'section-id',
        key: 'springboardscreen', // No dots - this is a top-level section
        label: 'springboardscreen',
        value: null, // Section nodes have null value
        children: [],
        isLeaf: false
      };

      render(
        <RegistryActionButtons
          selectedNode={sectionNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onDeleteClick={mockOnDelete}
        />
      );

      // Should show disabled delete button for sections with explanatory tooltip
      const tooltip = screen.getByTestId('tooltip');
      expect(tooltip).toHaveAttribute('title', 'A grouping only section node, cannot be deleted');

      const deleteButton = tooltip.querySelector('button');
      expect(deleteButton).toBeDisabled();
      expect(deleteButton).toHaveClass('cursor-not-allowed', 'opacity-50');
    });
  });

  describe('button interactions', () => {
    it('should call onExportRegistry when export button is clicked', () => {
      const rootNode = {
        id: 'registry-root',
        key: 'Registry',
        label: 'Registry',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryActionButtons
          selectedNode={rootNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onAddItem={mockOnAddItem}
          onDeleteClick={mockOnDelete}
          hasRegistryData={true}
        />
      );

      const tooltips = screen.getAllByTestId('tooltip');
      const exportTooltip = tooltips.find(t => t.getAttribute('title') === 'Export Registry');
      const exportButton = exportTooltip?.querySelector('button');
      exportButton?.click();

      expect(mockOnExport).toHaveBeenCalledTimes(1);
    });

    it('should call onImportRegistry when import button is clicked', () => {
      const rootNode = {
        id: 'registry-root',
        key: 'Registry',
        label: 'Registry',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryActionButtons
          selectedNode={rootNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onAddItem={mockOnAddItem}
          onDeleteClick={mockOnDelete}
          hasRegistryData={true}
        />
      );

      const tooltips = screen.getAllByTestId('tooltip');
      const importTooltip = tooltips.find(t => t.getAttribute('title') === 'Import Registry');
      const importButton = importTooltip?.querySelector('button');
      importButton?.click();

      expect(mockOnImport).toHaveBeenCalledTimes(1);
    });

    it('should call onDeleteClick when delete button is clicked', () => {
      const valueNode = {
        id: 'some-id',
        key: 'someKey',
        label: 'someKey',
        value: 'some value',
        children: [],
        isLeaf: true
      };

      render(
        <RegistryActionButtons
          selectedNode={valueNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onDeleteClick={mockOnDelete}
        />
      );

      const tooltip = screen.getByTestId('tooltip');
      const deleteButton = tooltip.querySelector('button');
      deleteButton?.click();

      expect(mockOnDelete).toHaveBeenCalledTimes(1);
    });

    it('should disable export button when registry is empty', () => {
      const rootNode = {
        id: 'registry-root',
        key: 'Registry',
        label: 'Registry',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryActionButtons
          selectedNode={rootNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onAddItem={mockOnAddItem}
          onDeleteClick={mockOnDelete}
          hasRegistryData={false}
        />
      );

      const tooltips = screen.getAllByTestId('tooltip');
      const exportTooltip = tooltips.find(t => t.getAttribute('title') === 'Registry is empty - nothing to export');
      expect(exportTooltip).toBeInTheDocument();

      const exportButton = exportTooltip?.querySelector('button');
      expect(exportButton).toBeDisabled();
      expect(exportButton).toHaveClass('cursor-not-allowed', 'opacity-50');
    });

    it('should call onAddItem when add button is clicked', () => {
      const rootNode = {
        id: 'registry-root',
        key: 'Registry',
        label: 'Registry',
        value: null,
        children: [],
        isLeaf: false
      };

      render(
        <RegistryActionButtons
          selectedNode={rootNode}
          onExportRegistry={mockOnExport}
          onImportRegistry={mockOnImport}
          onAddItem={mockOnAddItem}
          onDeleteClick={mockOnDelete}
          hasRegistryData={true}
        />
      );

      const tooltips = screen.getAllByTestId('tooltip');
      const addTooltip = tooltips.find(t => t.getAttribute('title') === 'Add Registry Item');
      const addButton = addTooltip?.querySelector('button');
      addButton?.click();

      expect(mockOnAddItem).toHaveBeenCalledTimes(1);
    });
  });
});
