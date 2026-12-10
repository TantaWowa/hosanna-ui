import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DiagnosticsPage from './DiagnosticsPage';
import { WebSocketMessageEnum } from '../types';
import { resetDiagnosticsStoreForTests, useDiagnosticsStore } from '../store/diagnostics-store';
import { sendMessageToServer } from '../utils/socketUtils';

vi.mock('../utils/socketUtils', () => ({
  sendMessageToServer: vi.fn(),
}));

describe('DiagnosticsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDiagnosticsStoreForTests();
  });

  it('requests app structure from the diagnostics command button', () => {
    render(<DiagnosticsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'App Structure' }));

    expect(sendMessageToServer).toHaveBeenCalledWith(WebSocketMessageEnum.GetAppStructure, undefined);
  });

  it('requests HS2D controller pairing commands from the game section', () => {
    render(<DiagnosticsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Open Controller' }));
    fireEvent.click(screen.getByRole('button', { name: 'P1 A' }));

    expect(sendMessageToServer).toHaveBeenCalledWith(WebSocketMessageEnum.OpenGameControllerPopup, { count: 1 });
    expect(sendMessageToServer).toHaveBeenCalledWith(WebSocketMessageEnum.SendGameControllerInput, {
      playerIndex: 0,
      control: 'a',
      phase: 'press',
    });
  });

  it('renders framework, CV lifecycle, game, and platform warning diagnostics', () => {
    useDiagnosticsStore.getState().setDiagnosticResponse(WebSocketMessageEnum.GetAppStructure, {
      appType: 'tabController',
      tabs: [{ id: 'home', isSelected: true, navStackDepth: 1 }],
    });
    useDiagnosticsStore.getState().setDiagnosticResponse(WebSocketMessageEnum.GetCVRowLifecycleTrace, {
      enabled: true,
      cvHid: 'cv-1',
      watchedRowIndices: [1],
      events: [{ rowIndex: 1, event: 'onEnterScreen', rowType: 'HeroRow' }],
    });
    useDiagnosticsStore.getState().setDiagnosticResponse(WebSocketMessageEnum.GetGameDebugState, {
      runtime: 'hosanna-game',
      currentGameId: 'level-one',
      hosanna2d: { scene: 'intro' },
    });
    useDiagnosticsStore.getState().recordPlatformWarning('[hsPlatforms] nativeOnly is declared for platforms [web].');

    render(<DiagnosticsPage />);

    expect(screen.getAllByText(/tabController/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/onEnterScreen/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/level-one/).length).toBeGreaterThan(0);
    expect(screen.getByText(/nativeOnly/)).toBeInTheDocument();
  });
});
