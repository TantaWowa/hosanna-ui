import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import SceneOverflowToggle from './SceneOverflowToggle';

// Mock the WebSocket utility
vi.mock('../../utils/socketUtils', () => ({
  sendMessageToServer: vi.fn(),
  getWebSocket: vi.fn(),
  isWebSocketConnected: vi.fn(),
}));

// Mock the settings store
vi.mock('../../store/settings-store', () => ({
  useSettingsStore: vi.fn(),
}));

// Mock the Tooltip component
vi.mock('./Tooltip', () => ({
  default: ({ children, content }: { children: React.ReactNode; content: string }) => (
    <div data-testid="tooltip" title={content}>
      {children}
    </div>
  ),
}));

import { sendMessageToServer } from '../../utils/socketUtils';
import { useSettingsStore } from '../../store/settings-store';

describe('SceneOverflowToggle', () => {
  const mockSendMessageToServer = vi.mocked(sendMessageToServer);
  const mockUseSettingsStore = vi.mocked(useSettingsStore);

  beforeEach(() => {
    vi.clearAllMocks();

    // Mock document.getElementById
    vi.spyOn(document, 'getElementById').mockReturnValue({
      style: { overflow: '' },
    } as HTMLElement);
  });

  it('renders with open eye icon when sceneOverflowVisible is true', () => {
    mockUseSettingsStore.mockReturnValue({
      sceneOverflowVisible: true,
      setSceneOverflowVisible: vi.fn(),
    });

    render(<SceneOverflowToggle />);

    // Should show open eye icon (visible overflow)
    const openEyeIcon = screen.getByTestId('tooltip').querySelector('svg');
    expect(openEyeIcon).toBeInTheDocument();

    // Should have green background
    const button = screen.getByRole('button');
    expect(button).toHaveClass('bg-green-500/20');
  });

  it('renders with closed eye icon when sceneOverflowVisible is false', () => {
    mockUseSettingsStore.mockReturnValue({
      sceneOverflowVisible: false,
      setSceneOverflowVisible: vi.fn(),
    });

    render(<SceneOverflowToggle />);

    // Should show closed eye icon (hidden overflow)
    const closedEyeIcon = screen.getByTestId('tooltip').querySelector('svg');
    expect(closedEyeIcon).toBeInTheDocument();

    // Should have gray background
    const button = screen.getByRole('button');
    expect(button).toHaveClass('bg-gray-500/20');
  });

  it('shows correct tooltip text for visible state', () => {
    mockUseSettingsStore.mockReturnValue({
      sceneOverflowVisible: true,
      setSceneOverflowVisible: vi.fn(),
    });

    render(<SceneOverflowToggle />);

    const tooltip = screen.getByTestId('tooltip');
    expect(tooltip).toHaveAttribute('title', 'Hide scene overflow');
  });

  it('shows correct tooltip text for hidden state', () => {
    mockUseSettingsStore.mockReturnValue({
      sceneOverflowVisible: false,
      setSceneOverflowVisible: vi.fn(),
    });

    render(<SceneOverflowToggle />);

    const tooltip = screen.getByTestId('tooltip');
    expect(tooltip).toHaveAttribute('title', 'Show scene overflow');
  });

  it('sends WebSocket message when clicked', () => {
    const mockSetSceneOverflowVisible = vi.fn();
    mockUseSettingsStore.mockReturnValue({
      sceneOverflowVisible: false, // Initially hidden
      setSceneOverflowVisible: mockSetSceneOverflowVisible,
    });

    render(<SceneOverflowToggle />);

    const button = screen.getByRole('button');

    act(() => {
      fireEvent.click(button);
    });

    // Should call setSceneOverflowVisible with true (toggling from false to true)
    expect(mockSetSceneOverflowVisible).toHaveBeenCalledWith(true);

    // Should send WebSocket message with { value: true }
    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      expect.stringContaining('SetSceneOverflow'),
      { value: true }
    );
  });

  it('applies overflow style to mainScene element when toggling', () => {
    const mockElement = { style: { overflow: '' } } as HTMLElement;
    const getElementByIdSpy = vi.spyOn(document, 'getElementById').mockReturnValue(mockElement);

    mockUseSettingsStore.mockReturnValue({
      sceneOverflowVisible: false, // Initially hidden
      setSceneOverflowVisible: vi.fn(),
    });

    render(<SceneOverflowToggle />);

    const button = screen.getByRole('button');

    act(() => {
      fireEvent.click(button);
    });

    // Should apply overflow: visible (because newValue is true, meaning show elements)
    expect(mockElement.style.overflow).toBe('visible');

    getElementByIdSpy.mockRestore();
  });

  it('handles case when mainScene element is not found', () => {
    const getElementByIdSpy = vi.spyOn(document, 'getElementById').mockReturnValue(null);

    mockUseSettingsStore.mockReturnValue({
      sceneOverflowVisible: false,
      setSceneOverflowVisible: vi.fn(),
    });

    // Should not throw error when element is not found
    expect(() => {
      render(<SceneOverflowToggle />);

      const button = screen.getByRole('button');

      act(() => {
        fireEvent.click(button);
      });
    }).not.toThrow();

    getElementByIdSpy.mockRestore();
  });
});
