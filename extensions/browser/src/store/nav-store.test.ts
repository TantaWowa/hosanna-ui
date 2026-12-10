import { describe, expect, it } from 'vitest';
import { getVisibleNavTabs, useNavStore } from './nav-store';
import { NavTab } from '../types/store';

describe('nav-store diagnostics tab', () => {
  it('registers Diagnostics as a top-level tab', () => {
    const tab = useNavStore.getState().tabs.find((candidate) => candidate.id === NavTab.Diagnostics);

    expect(tab).toMatchObject({
      id: NavTab.Diagnostics,
      title: 'Diagnostics',
      shortcut: 'd',
    });
  });
});

describe('nav-store game tabs', () => {
  it('shows only game debugger tabs in game mode', () => {
    const visibleTabs = getVisibleNavTabs(true);

    expect(visibleTabs.map((tab) => tab.id)).toEqual([
      NavTab.GameOverview,
      NavTab.GameSprites,
      NavTab.GameLayers,
      NavTab.GameControls,
      NavTab.GameLogs,
    ]);
    expect(visibleTabs.some((tab) => tab.id === NavTab.Hosanna)).toBe(false);
    expect(visibleTabs.some((tab) => tab.id === NavTab.SGNode)).toBe(false);
    expect(visibleTabs.some((tab) => tab.id === NavTab.CollectionView)).toBe(false);
    expect(visibleTabs.some((tab) => tab.id === NavTab.TextToSpeech)).toBe(false);
    expect(visibleTabs.some((tab) => tab.id === NavTab.Styles)).toBe(false);
  });

  it('keeps game-only tabs out of normal app mode', () => {
    const visibleTabs = getVisibleNavTabs(false);

    expect(visibleTabs.some((tab) => tab.id === NavTab.Hosanna)).toBe(true);
    expect(visibleTabs.some((tab) => tab.id === NavTab.GameOverview)).toBe(false);
  });
});
