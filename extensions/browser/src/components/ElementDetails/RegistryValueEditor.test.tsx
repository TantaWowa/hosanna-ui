 
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RegistryValueEditor from './RegistryValueEditor';
import '@testing-library/jest-dom';

describe('RegistryValueEditor', () => {
  const mockOnChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('display mode', () => {
    it('should display formatted JSON value', () => {
      const testValue = { key: 'value', number: 42 };
      render(<RegistryValueEditor value={testValue} field="testField" onChange={mockOnChange} />);

      // Check for key parts of the formatted JSON using regex to handle whitespace
      expect(screen.getByText(/"key":\s*"value"/)).toBeInTheDocument();
      expect(screen.getByText(/"number":\s*42/)).toBeInTheDocument();
    });

    it('should show "Click to edit" hint', () => {
      render(<RegistryValueEditor value="test" field="testField" onChange={mockOnChange} />);

      expect(screen.getByText('Click to edit')).toBeInTheDocument();
    });

    it('should enter edit mode when clicked', () => {
      render(<RegistryValueEditor value="test" field="testField" onChange={mockOnChange} />);

      const displayArea = screen.getByText('"test"');
      fireEvent.click(displayArea);

      // Should show textarea in edit mode
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });
  });

  describe('edit mode', () => {
    it('should initialize textarea with formatted JSON', () => {
      const testValue = { test: 'value' };
      render(<RegistryValueEditor value={testValue} field="testField" onChange={mockOnChange} />);

      // Enter edit mode
      const displayArea = screen.getByText(/"test":\s*"value"/);
      fireEvent.click(displayArea);

      const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
      expect(textarea.value).toBe(JSON.stringify(testValue, null, 2));
    });

    it('should save changes on Enter key', async () => {
      const testValue = "old value";
      const newValue = "new value";
      render(<RegistryValueEditor value={testValue} field="testField" onChange={mockOnChange} />);

      // Enter edit mode
      const displayArea = screen.getByText(JSON.stringify(testValue, null, 2));
      fireEvent.click(displayArea);

      // Change value in textarea
      const textarea = screen.getByRole('textbox');
      fireEvent.change(textarea, { target: { value: JSON.stringify(newValue) } });

      // Press Enter
      fireEvent.keyDown(textarea, { key: 'Enter' });

      // Should call onChange with parsed value
      expect(mockOnChange).toHaveBeenCalledWith('testField', newValue);
    });

    it('should cancel editing on Escape key', () => {
      const testValue = "original value";
      render(<RegistryValueEditor value={testValue} field="testField" onChange={mockOnChange} />);

      // Enter edit mode
      const displayArea = screen.getByText(JSON.stringify(testValue, null, 2));
      fireEvent.click(displayArea);

      // Change value in textarea
      const textarea = screen.getByRole('textbox');
      fireEvent.change(textarea, { target: { value: 'modified value' } });

      // Press Escape
      fireEvent.keyDown(textarea, { key: 'Escape' });

      // Should not call onChange
      expect(mockOnChange).not.toHaveBeenCalled();

      // Should exit edit mode
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });

    it('should show save and cancel buttons', () => {
      render(<RegistryValueEditor value="test" field="testField" onChange={mockOnChange} />);

      // Enter edit mode
      const displayArea = screen.getByText(JSON.stringify("test", null, 2));
      fireEvent.click(displayArea);

      expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    });

    it('should save on Save button click', () => {
      const newValue = "updated value";
      render(<RegistryValueEditor value="old value" field="testField" onChange={mockOnChange} />);

      // Enter edit mode
      const displayArea = screen.getByText(JSON.stringify("old value", null, 2));
      fireEvent.click(displayArea);

      // Change value
      const textarea = screen.getByRole('textbox');
      fireEvent.change(textarea, { target: { value: JSON.stringify(newValue) } });

      // Click Save
      const saveButton = screen.getByRole('button', { name: /save/i });
      fireEvent.click(saveButton);

      expect(mockOnChange).toHaveBeenCalledWith('testField', newValue);
    });

    it('should cancel on Cancel button click', () => {
      render(<RegistryValueEditor value="original" field="testField" onChange={mockOnChange} />);

      // Enter edit mode
      const displayArea = screen.getByText(JSON.stringify("original", null, 2));
      fireEvent.click(displayArea);

      // Click Cancel
      const cancelButton = screen.getByRole('button', { name: /cancel/i });
      fireEvent.click(cancelButton);

      // Should not call onChange
      expect(mockOnChange).not.toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('should show error for invalid JSON', () => {
      render(<RegistryValueEditor value={123} field="testField" onChange={mockOnChange} />);

      // Enter edit mode
      const displayArea = screen.getByText('123');
      fireEvent.click(displayArea);

      // Enter invalid JSON
      const textarea = screen.getByRole('textbox');
      fireEvent.change(textarea, { target: { value: 'invalid json {' } });

      // Try to save
      fireEvent.keyDown(textarea, { key: 'Enter' });

      // Should show error in the error message div
      const errorDiv = screen.getByText(/JSON format or plain text for string values/i);
      expect(errorDiv).toBeInTheDocument();
      expect(mockOnChange).not.toHaveBeenCalled();
    });

    it('should clear error on textarea change', () => {
      render(<RegistryValueEditor value={123} field="testField" onChange={mockOnChange} />);

      // Enter edit mode
      const displayArea = screen.getByText('123');
      fireEvent.click(displayArea);

      // Enter invalid JSON and try to save to trigger error
      const textarea = screen.getByRole('textbox');
      fireEvent.change(textarea, { target: { value: 'invalid json' } });
      fireEvent.keyDown(textarea, { key: 'Enter' });

      // Error should be shown
      expect(screen.getByText(/JSON format or plain text for string values/i)).toBeInTheDocument();

      // Change textarea again
      fireEvent.change(textarea, { target: { value: '456' } });

      // Error should be cleared
      expect(screen.queryByText(/JSON format or plain text for string values/i)).not.toBeInTheDocument();
    });
  });
});
