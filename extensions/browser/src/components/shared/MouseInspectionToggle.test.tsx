// Mock WebSocket globally for testing
const mockWebSocketGlobal = {
  OPEN: 1,
  CONNECTING: 0,
  CLOSING: 2,
  CLOSED: 3,
};

// @ts-expect-error - Mocking global WebSocket for tests
global.WebSocket = mockWebSocketGlobal;

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';

const {
  mockInspectionGetState,
  mockInspectionSetState,
  mockGetState,
  mockSetIsHighlightingEnabled,
} = vi.hoisted(() => ({
  mockInspectionGetState: vi.fn(() => ({
    currentMode: 'none' as const,
    isMouseHighlightingEnabled: false,
    isSimulatorHighlightingEnabled: false,
  })),
  mockInspectionSetState: vi.fn(),
  mockGetState: vi.fn(() => ({
    wsType: 'test',
    isHighlightingEnabled: false,
  })),
  mockSetIsHighlightingEnabled: vi.fn(),
}));

// Mock the inspection manager (store must expose getState/setState for connect sync)
vi.mock('../../store/inspection-manager', () => {
  const useInspectionManager = vi.fn();
  Object.assign(useInspectionManager, {
    getState: mockInspectionGetState,
    setState: mockInspectionSetState,
  });
  return { useInspectionManager };
});

// Mock socket utils
const mockWebSocket = {
  readyState: 1, // WebSocket.OPEN
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};

vi.mock('../../utils/socketUtils', () => ({
  isWebSocketConnected: vi.fn(() => true),
  getWebSocket: vi.fn(() => mockWebSocket),
  sendMessageToServer: vi.fn(),
}));

// Mock the settings store
vi.mock('../../store/settings-store', () => {
  const useSettingsStore = vi.fn(() => ({
    setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    highlightSelectedElement: true,
  }));
  useSettingsStore.getState = mockGetState;
  return { useSettingsStore };
});

// Mock other stores
vi.mock('../../store/hosanna-store', () => ({
  useHosannaStore: vi.fn(() => ({
    selectedHid: null,
  })),
}));

vi.mock('../../store/sgnode-store', () => ({
  useSGNodeStore: vi.fn(() => ({
    selectedId: null,
    selectedHid: null,
  })),
}));

vi.mock('../../store/nav-store', () => ({
  useNavStore: vi.fn(() => ({
    activeTab: 'Hosanna',
  })),
}));

// Mock the Tooltip component
vi.mock('./Tooltip', () => ({
  default: ({ children, content }: { children: React.ReactNode; content: string }) => (
    <div data-testid="tooltip" title={content}>
      {children}
    </div>
  ),
}));

import MouseInspectionToggle from './MouseInspectionToggle';
import { useInspectionManager } from '../../store/inspection-manager';
import { useSettingsStore } from '../../store/settings-store';

describe('MouseInspectionToggle', () => {
  const mockUseInspectionManager = vi.mocked(useInspectionManager);
  const mockUseSettingsStore = vi.mocked(useSettingsStore);

  beforeEach(() => {
    vi.clearAllMocks();
    mockInspectionGetState.mockReturnValue({
      currentMode: 'none',
      isMouseHighlightingEnabled: false,
      isSimulatorHighlightingEnabled: false,
    });
    mockGetState.mockReturnValue({
      wsType: 'test',
      isHighlightingEnabled: false,
    });
  });

  it('renders with crosshair icon', () => {
    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: false,
      enableMouseInspection: vi.fn(),
      disableAllInspection: vi.fn(),
      currentMode: 'none',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    // Should show crosshair icon
    const crosshairIcon = screen.getByTestId('tooltip').querySelector('svg');
    expect(crosshairIcon).toBeInTheDocument();

    // Should have gray background when disabled
    const button = screen.getByRole('button');
    expect(button).toHaveClass('bg-gray-500/20');
  });

  it('renders with blue background when mouse inspection is enabled', () => {
    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: true,
      enableMouseInspection: vi.fn(),
      disableAllInspection: vi.fn(),
      currentMode: 'mouse',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    const button = screen.getByRole('button');
    expect(button).toHaveClass('bg-blue-500/20');
  });

  it('shows correct tooltip text for enabled state', () => {
    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: true,
      enableMouseInspection: vi.fn(),
      disableAllInspection: vi.fn(),
      currentMode: 'mouse',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    const tooltip = screen.getByTestId('tooltip');
    expect(tooltip).toHaveAttribute('title', 'Disable mouse highlighting');
  });

  it('shows correct tooltip text for disabled state', () => {
    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: false,
      enableMouseInspection: vi.fn(),
      disableAllInspection: vi.fn(),
      currentMode: 'none',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    const tooltip = screen.getByTestId('tooltip');
    expect(tooltip).toHaveAttribute('title', 'Enable mouse highlighting');
  });

  it('enables mouse inspection when clicked in disabled state', () => {
    const mockEnableMouseInspection = vi.fn();
    const mockSetIsHighlightingEnabled = vi.fn();

    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: false,
      enableMouseInspection: mockEnableMouseInspection,
      disableAllInspection: vi.fn(),
      currentMode: 'none',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    const button = screen.getByRole('button');

    act(() => {
      fireEvent.click(button);
    });

    expect(mockEnableMouseInspection).toHaveBeenCalled();
    expect(mockSetIsHighlightingEnabled).toHaveBeenCalledWith(true);
  });

  it('disables all inspection when clicked in enabled state', () => {
    const mockDisableAllInspection = vi.fn();
    const mockSetIsHighlightingEnabled = vi.fn();

    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: true,
      enableMouseInspection: vi.fn(),
      disableAllInspection: mockDisableAllInspection,
      currentMode: 'mouse',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    const button = screen.getByRole('button');

    act(() => {
      fireEvent.click(button);
    });

    expect(mockDisableAllInspection).toHaveBeenCalled();
    expect(mockSetIsHighlightingEnabled).toHaveBeenCalledWith(false);
  });

  it('prevents enabling when simulator inspection is active', () => {
    const mockEnableMouseInspection = vi.fn();

    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: false,
      enableMouseInspection: mockEnableMouseInspection,
      disableAllInspection: vi.fn(),
      currentMode: 'simulator',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    const button = screen.getByRole('button');

    // Button should be disabled when simulator inspection is active
    expect(button).toBeDisabled();

    // Even if somehow clicked, it should not enable mouse inspection
    act(() => {
      fireEvent.click(button);
    });

    expect(mockEnableMouseInspection).not.toHaveBeenCalled();
  });

  it('is disabled when simulator inspection is active', () => {
    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: false,
      enableMouseInspection: vi.fn(),
      disableAllInspection: vi.fn(),
      currentMode: 'simulator',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
  });

  it('is not disabled when no inspection mode is active', () => {
    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: false,
      enableMouseInspection: vi.fn(),
      disableAllInspection: vi.fn(),
      currentMode: 'none',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    const button = screen.getByRole('button');
    expect(button).not.toBeDisabled();
  });

  it('is not disabled when mouse inspection is active', () => {
    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: true,
      enableMouseInspection: vi.fn(),
      disableAllInspection: vi.fn(),
      currentMode: 'mouse',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    const button = screen.getByRole('button');
    expect(button).not.toBeDisabled();
  });

  it('syncs inspection from settings when websocket is already open', () => {
    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: false,
      enableMouseInspection: vi.fn(),
      disableAllInspection: vi.fn(),
      currentMode: 'none',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    expect(mockInspectionSetState).toHaveBeenCalledWith({
      currentMode: 'none',
      isMouseHighlightingEnabled: false,
      isSimulatorHighlightingEnabled: false,
    });
  });

  it('does not sync over simulator mode on connect', () => {
    mockInspectionGetState.mockReturnValue({
      currentMode: 'simulator',
      isMouseHighlightingEnabled: false,
      isSimulatorHighlightingEnabled: true,
    });

    mockUseInspectionManager.mockReturnValue({
      isMouseHighlightingEnabled: false,
      enableMouseInspection: vi.fn(),
      disableAllInspection: vi.fn(),
      currentMode: 'simulator',
    });

    mockUseSettingsStore.mockReturnValue({
      setIsHighlightingEnabled: mockSetIsHighlightingEnabled,
    });

    render(<MouseInspectionToggle />);

    expect(mockInspectionSetState).not.toHaveBeenCalled();
  });
});
