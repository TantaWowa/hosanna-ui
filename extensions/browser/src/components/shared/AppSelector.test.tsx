import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { AppSelector } from './AppSelector';

// Mock the settings store
const mockRefreshAvailableApps = vi.fn();
const mockSetSelectedApp = vi.fn();
const mockAvailableApps: Array<{
  appId: string;
  port: number;
  appType: 'web' | 'device';
  connected: boolean;
  metadata?: { name?: string; version?: string; expression?: string; platform?: string };
}> = [];

const mockUseSettingsStore = vi.fn(() => ({
  selectedAppId: null,
  userChoseNoApp: false,
  availableApps: mockAvailableApps,
  setSelectedApp: mockSetSelectedApp,
  refreshAvailableApps: mockRefreshAvailableApps,
}));

vi.mock('../../store/settings-store', () => {
  const useSettingsStore = () => mockUseSettingsStore();
  return {
    useSettingsStore: Object.assign(useSettingsStore, {
      getState: () => {
        const s = mockUseSettingsStore();
        return {
          selectedAppId: s.selectedAppId,
          userChoseNoApp: s.userChoseNoApp ?? false,
          availableApps: s.availableApps,
        };
      },
    }),
  };
});

// Mock socket utils (hoisted so mock is available in factory)
const { mockSendTreeRequestWhenOpenOrNow, mockSendGameDebugStateRequestWhenOpenOrNow } = vi.hoisted(() => ({
  mockSendTreeRequestWhenOpenOrNow: vi.fn(),
  mockSendGameDebugStateRequestWhenOpenOrNow: vi.fn(),
}));
vi.mock('../../utils/socketUtils', () => ({
  sendTreeRequestWhenOpenOrNow: mockSendTreeRequestWhenOpenOrNow,
  sendGameDebugStateRequestWhenOpenOrNow: mockSendGameDebugStateRequestWhenOpenOrNow,
}));

const { mockClearDeviceInfo } = vi.hoisted(() => ({
  mockClearDeviceInfo: vi.fn(),
}));
vi.mock('../../store/device-store', () => ({
  useDeviceStore: {
    getState: () => ({ clear: mockClearDeviceInfo }),
  },
}));

describe('AppSelector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAvailableApps.length = 0;
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: null,
      userChoseNoApp: false,
      availableApps: mockAvailableApps,
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should render app selector with No app connected option', () => {
    render(<AppSelector />);
    expect(screen.getByLabelText(/Select App to Debug/i)).toBeInTheDocument();
    expect(screen.getByText(/No app connected/i)).toBeInTheDocument();
  });

  it('should call refreshAvailableApps on mount', () => {
    render(<AppSelector />);
    expect(mockRefreshAvailableApps).toHaveBeenCalledTimes(1);
  });

  it('should display connected apps in dropdown', () => {
    mockAvailableApps.push(
      { appId: 'app-1', port: 59154, appType: 'web', connected: true, metadata: { name: 'Test App' } },
      { appId: 'app-2', port: 59155, appType: 'device', connected: true }
    );
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: null,
      userChoseNoApp: false,
      availableApps: mockAvailableApps,
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });

    render(<AppSelector />);
    expect(screen.getByText(/Test App.*web.*✓/i)).toBeInTheDocument();
    expect(screen.getByText(/app-2.*device.*✓/i)).toBeInTheDocument();
  });

  it('should handle app selection change', () => {
    mockAvailableApps.push(
      { appId: 'app-1', port: 59154, appType: 'web', connected: true }
    );
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: null,
      userChoseNoApp: false,
      availableApps: mockAvailableApps,
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });

    render(<AppSelector />);
    const select = screen.getByLabelText(/Select App to Debug/i);
    
    fireEvent.change(select, { target: { value: 'app-1' } });

    expect(mockSetSelectedApp).toHaveBeenCalledWith('app-1');
    // AppSelector keeps the current tab; it only updates selection and requests tree data.
    expect(mockSendTreeRequestWhenOpenOrNow).toHaveBeenCalled();
  });

  it('clears stale device info before switching apps', () => {
    mockAvailableApps.push(
      { appId: 'app-1', port: 59154, appType: 'web', connected: true },
      { appId: 'app-2', port: 59155, appType: 'device', connected: true }
    );
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: 'app-1',
      userChoseNoApp: false,
      availableApps: mockAvailableApps,
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });

    render(<AppSelector />);
    fireEvent.change(screen.getByLabelText(/Select App to Debug/i), {
      target: { value: 'app-2' },
    });

    expect(mockClearDeviceInfo).toHaveBeenCalledTimes(1);
    expect(mockSetSelectedApp).toHaveBeenCalledWith('app-2');
    expect(mockClearDeviceInfo.mock.invocationCallOrder[0]).toBeLessThan(
      mockSetSelectedApp.mock.invocationCallOrder[0]
    );
  });

  it('should handle No app connected selection (null appId)', () => {
    mockAvailableApps.push(
      { appId: 'app-1', port: 59154, appType: 'web', connected: true }
    );
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: 'app-1',
      userChoseNoApp: false,
      availableApps: mockAvailableApps,
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });

    render(<AppSelector />);
    const select = screen.getByLabelText(/Select App to Debug/i);
    
    fireEvent.change(select, { target: { value: '' } });

    expect(mockSetSelectedApp).toHaveBeenCalledWith(null);
  });

  it('should display selected app details', () => {
    mockAvailableApps.push(
      { appId: 'app-1', port: 59154, appType: 'web', connected: true, metadata: { name: 'Test App' } }
    );
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: 'app-1',
      userChoseNoApp: false,
      availableApps: mockAvailableApps,
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });

    render(<AppSelector />);
    expect(screen.getByText(/App ID: app-1/i)).toBeInTheDocument();
    expect(screen.getByText(/Port: 59154/i)).toBeInTheDocument();
    expect(screen.getByText(/Type: web/i)).toBeInTheDocument();
    expect(screen.getByText(/Status: Connected/i)).toBeInTheDocument();
  });

  it('should show "No apps connected" message when no apps available', () => {
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: null,
      userChoseNoApp: false,
      availableApps: [],
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });

    render(<AppSelector />);
    expect(screen.getByText(/No apps connected/i)).toBeInTheDocument();
  });

  it('should filter out disconnected default apps', () => {
    mockAvailableApps.push(
      { appId: 'default-web', port: 59151, appType: 'web', connected: false },
      { appId: 'app-1', port: 59154, appType: 'web', connected: true }
    );
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: null,
      userChoseNoApp: false,
      availableApps: mockAvailableApps,
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });

    render(<AppSelector />);
    // default-web should not appear in dropdown when disconnected
    const select = screen.getByLabelText(/Select App to Debug/i);
    const options = Array.from(select.querySelectorAll('option'));
    const defaultWebOption = options.find(opt => opt.textContent?.includes('default-web') && opt.value !== '');
    expect(defaultWebOption).toBeUndefined();
    expect(screen.getByText(/app-1/i)).toBeInTheDocument();
  });

  it('should show connected default apps', () => {
    mockAvailableApps.push(
      { appId: 'default-web', port: 59151, appType: 'web', connected: true }
    );
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: null,
      userChoseNoApp: false,
      availableApps: mockAvailableApps,
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });

    render(<AppSelector />);
    // Connected default apps should appear in dropdown
    const select = screen.getByLabelText(/Select App to Debug/i);
    const options = Array.from(select.querySelectorAll('option'));
    const defaultWebOption = options.find(opt => opt.value === 'default-web');
    expect(defaultWebOption).toBeDefined();
  });

  it('marks detected game apps in compact selector and option text', () => {
    mockAvailableApps.push(
      {
        appId: 'default-web',
        port: 59151,
        appType: 'web',
        connected: true,
        metadata: { name: 'Hosanna Game' },
      }
    );
    mockUseSettingsStore.mockReturnValue({
      selectedAppId: 'default-web',
      userChoseNoApp: false,
      availableApps: mockAvailableApps,
      setSelectedApp: mockSetSelectedApp,
      refreshAvailableApps: mockRefreshAvailableApps,
    });

    render(<AppSelector compact />);

    expect(screen.getByText('GAME')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /\[GAME\] Hosanna Game.*web.*✓/i })).toBeInTheDocument();
    expect(mockSendGameDebugStateRequestWhenOpenOrNow).toHaveBeenCalled();
  });

  it('should stop polling when page becomes hidden', async () => {
    // Mock document.hidden
    Object.defineProperty(document, 'hidden', {
      writable: true,
      configurable: true,
      value: false,
    });

    const { unmount } = render(<AppSelector />);
    
    // Initial call + start polling
    await waitFor(() => {
      expect(mockRefreshAvailableApps).toHaveBeenCalled();
    });

    // Simulate page becoming hidden
    Object.defineProperty(document, 'hidden', {
      writable: true,
      configurable: true,
      value: true,
    });
    
    fireEvent(document, new Event('visibilitychange'));

    // Wait a bit to ensure polling stopped
    await new Promise(resolve => setTimeout(resolve, 2500));
    
    const callCountAfterHide = mockRefreshAvailableApps.mock.calls.length;

    // Simulate page becoming visible again
    Object.defineProperty(document, 'hidden', {
      writable: true,
      configurable: true,
      value: false,
    });
    
    fireEvent(document, new Event('visibilitychange'));

    // Should refresh immediately when becoming visible
    await waitFor(() => {
      expect(mockRefreshAvailableApps.mock.calls.length).toBeGreaterThan(callCountAfterHide);
    });

    unmount();
  });
});
