import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { WebSocketMessageEnum } from '../../types';
import { resetDiagnosticsStoreForTests, useDiagnosticsStore } from '../../store/diagnostics-store';
import GameOverviewPage from './GameOverviewPage';
import GameSpritesPage from './GameSpritesPage';
import GameLayersPage from './GameLayersPage';
import GameControlsPage from './GameControlsPage';

const { mockSendMessageToServer } = vi.hoisted(() => ({
  mockSendMessageToServer: vi.fn(),
}));

vi.mock('../../utils/socketUtils', () => ({
  sendMessageToServer: mockSendMessageToServer,
}));

describe('game debug pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDiagnosticsStoreForTests();
  });

  it('overview requests and renders game debug state', () => {
    useDiagnosticsStore.getState().setDiagnosticResponse(WebSocketMessageEnum.GetGameDebugState, {
      runtime: 'hosanna-game',
      route: 'game',
      currentGameId: 'space-runner',
      currentGameLabel: 'Space Runner',
      screen: { width: 1280, height: 720 },
      assetBundles: [{ id: 'core' }],
      performance: { fps: 59.8 },
      availableGames: [{ id: 'space-runner', label: 'Space Runner' }],
      focusedNode: { id: 'hero' },
    });

    render(<GameOverviewPage />);

    expect(mockSendMessageToServer).toHaveBeenCalledWith(WebSocketMessageEnum.GetGameDebugState, undefined);
    expect(screen.getByRole('heading', { name: /game overview/i })).toBeInTheDocument();
    expect(screen.getByText('hosanna-game')).toBeInTheDocument();
    expect(screen.getByText('Space Runner')).toBeInTheDocument();
    expect(screen.getByText('1280 x 720')).toBeInTheDocument();
  });

  it('sprites renders sprite summaries and an empty state', () => {
    const { rerender } = render(<GameSpritesPage />);
    expect(screen.getByText(/no sprite snapshot/i)).toBeInTheDocument();

    act(() => {
      useDiagnosticsStore.getState().setDiagnosticResponse(WebSocketMessageEnum.GetGameDebugState, {
        hosanna2d: {
          sprites: [
            { id: 'hero-pool', layerId: 'actors', type: 'pool', activeSprites: 2, poolSize: 8 },
          ],
        },
      });
    });

    rerender(<GameSpritesPage />);

    expect(screen.getByText('hero-pool')).toBeInTheDocument();
    expect(screen.getByText('actors')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
  });

  it('layers renders layer summaries and an empty state', () => {
    const { rerender } = render(<GameLayersPage />);
    expect(screen.getByText(/no layer snapshot/i)).toBeInTheDocument();

    act(() => {
      useDiagnosticsStore.getState().setDiagnosticResponse(WebSocketMessageEnum.GetGameDebugState, {
        hosanna2d: {
          layers: [
            { id: 'background', type: 'tile', order: 0, width: 40, height: 20 },
          ],
        },
      });
    });

    rerender(<GameLayersPage />);

    expect(screen.getByText('background')).toBeInTheDocument();
    expect(screen.getByText('tile')).toBeInTheDocument();
    expect(screen.getByText('40 x 20')).toBeInTheDocument();
  });

  it('controls sends existing game debugger commands', () => {
    render(<GameControlsPage />);

    fireEvent.click(screen.getByRole('button', { name: /game state/i }));
    fireEvent.click(screen.getByRole('button', { name: /p1 a/i }));

    expect(mockSendMessageToServer).toHaveBeenCalledWith(WebSocketMessageEnum.GetGameDebugState, undefined);
    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      WebSocketMessageEnum.SendGameControllerInput,
      { playerIndex: 0, control: 'a', phase: 'press' }
    );
  });
});
