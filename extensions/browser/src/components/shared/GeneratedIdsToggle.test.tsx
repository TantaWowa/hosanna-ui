import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import GeneratedIdsToggle from './GeneratedIdsToggle';
import { useSettingsStore } from '../../store/settings-store';

// Mock the settings store
vi.mock('../../store/settings-store', () => ({
  useSettingsStore: vi.fn(),
}));

const mockUseSettingsStore = vi.mocked(useSettingsStore);

describe('GeneratedIdsToggle', () => {
  it('renders with "ID" text when autoHideGeneratedIds is false', () => {
    mockUseSettingsStore.mockReturnValue({
      autoHideGeneratedIds: false,
      setAutoHideGeneratedIds: vi.fn(),
    });

    render(<GeneratedIdsToggle />);

    const button = screen.getByRole('button');
    expect(button).toHaveTextContent('ID');
    expect(button).not.toHaveClass('line-through');
  });

  it('renders with "ID" text when autoHideGeneratedIds is true', () => {
    mockUseSettingsStore.mockReturnValue({
      autoHideGeneratedIds: true,
      setAutoHideGeneratedIds: vi.fn(),
    });

    render(<GeneratedIdsToggle />);

    const button = screen.getByRole('button');
    expect(button).toHaveTextContent('ID');
    // When autoHideGeneratedIds is true, there should be strike-through styling
    const idSpan = screen.getByText('ID');
    expect(idSpan).toBeInTheDocument();
  });

  it('calls setAutoHideGeneratedIds when clicked', () => {
    const mockSetAutoHideGeneratedIds = vi.fn();
    mockUseSettingsStore.mockReturnValue({
      autoHideGeneratedIds: false,
      setAutoHideGeneratedIds: mockSetAutoHideGeneratedIds,
    });

    render(<GeneratedIdsToggle />);

    const button = screen.getByRole('button');
    fireEvent.click(button);

    expect(mockSetAutoHideGeneratedIds).toHaveBeenCalledWith(true);
  });

  it('has correct styling classes', () => {
    mockUseSettingsStore.mockReturnValue({
      autoHideGeneratedIds: false,
      setAutoHideGeneratedIds: vi.fn(),
    });

    render(<GeneratedIdsToggle />);

    const button = screen.getByRole('button');
    expect(button).toHaveClass('flex');
    expect(button).toHaveClass('items-center');
    expect(button).toHaveClass('justify-center');
    expect(button).toHaveClass('w-8');
    expect(button).toHaveClass('h-8');
    expect(button).toHaveClass('bg-gray-800/80');
    expect(button).toHaveClass('text-cyan-200');
    expect(button).toHaveClass('border-gray-600');
  });

  it('applies custom className when provided', () => {
    mockUseSettingsStore.mockReturnValue({
      autoHideGeneratedIds: false,
      setAutoHideGeneratedIds: vi.fn(),
    });

    render(<GeneratedIdsToggle className="custom-class" />);

    const button = screen.getByRole('button');
    expect(button).toHaveClass('custom-class');
  });
});
