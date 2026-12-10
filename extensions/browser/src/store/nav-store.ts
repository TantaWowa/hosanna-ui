import { create } from 'zustand';
import { syncHistoryStateAfterProgrammaticTabChange } from '../utils/navHistoryState';
import { NavTab } from '../types/store';

export type TabIcon =
  | 'hs'
  | 'sg'
  | 'cv'
  | 'fragment'
  | 'ioc'
  | 'pool'
  | 'registry'
  | 'styles'
  | 'game'
  | 'device'
  | 'filesystem'
  | 'diagnostics'
  | 'events'
  | 'tts'
  | 'logs'
  | 'settings'
  | 'recorder'
  | 'game-overview'
  | 'game-sprites'
  | 'game-layers'
  | 'game-controls';

export type NavTabDefinition = { id: NavTab; icon: TabIcon; title: string; shortcut: string };

const appTabs: NavTabDefinition[] = [
  { id: NavTab.Hosanna, icon: 'hs', title: 'Hosanna Views', shortcut: '1' },
  { id: NavTab.SGNode, icon: 'sg', title: 'Scene Graph Views', shortcut: '2' },
  { id: NavTab.CollectionView, icon: 'cv', title: 'Collection View', shortcut: '3' },
  { id: NavTab.Fragment, icon: 'fragment', title: 'Fragment', shortcut: '4' },
  { id: NavTab.IoC, icon: 'ioc', title: 'IoC Container', shortcut: '5' },
  { id: NavTab.InstancePool, icon: 'pool', title: 'Instance Pool', shortcut: '6' },
  { id: NavTab.Registry, icon: 'registry', title: 'Registry', shortcut: '7' },
  { id: NavTab.Styles, icon: 'styles', title: 'Styles', shortcut: '' },
  { id: NavTab.Game, icon: 'game', title: 'Game', shortcut: 'g' },
  { id: NavTab.Device, icon: 'device', title: 'Device', shortcut: '' },
  { id: NavTab.FileSystem, icon: 'filesystem', title: 'File System', shortcut: '' },
  { id: NavTab.Diagnostics, icon: 'diagnostics', title: 'Diagnostics', shortcut: 'd' },
  { id: NavTab.SendEvent, icon: 'events', title: 'Events', shortcut: '8' },
  { id: NavTab.TextToSpeech, icon: 'tts', title: 'Text to Speech', shortcut: '9' },
  { id: NavTab.Logs, icon: 'logs', title: 'Logs', shortcut: 'l' },
  { id: NavTab.ScreenRecorder, icon: 'recorder', title: 'Screen Recorder', shortcut: 'r' },
  { id: NavTab.Settings, icon: 'settings', title: 'Settings', shortcut: '0' },
];

const gameTabs: NavTabDefinition[] = [
  { id: NavTab.GameOverview, icon: 'game-overview', title: 'Game Overview', shortcut: '1' },
  { id: NavTab.GameSprites, icon: 'game-sprites', title: 'Game Sprites', shortcut: '2' },
  { id: NavTab.GameLayers, icon: 'game-layers', title: 'Game Layers', shortcut: '3' },
  { id: NavTab.GameControls, icon: 'game-controls', title: 'Game Controls', shortcut: '4' },
  { id: NavTab.GameLogs, icon: 'logs', title: 'Game Logs', shortcut: '5' },
];

export function getVisibleNavTabs(isGameApp: boolean): NavTabDefinition[] {
  return isGameApp ? gameTabs : appTabs;
}

export function isVisibleNavTab(tab: NavTab, isGameApp: boolean): boolean {
  return getVisibleNavTabs(isGameApp).some((candidate) => candidate.id === tab);
}

/** Panel id for "scroll to selection" requests (e.g. from Go to Focused View). */
export type ScrollRequestPanel = 'sg' | 'cv' | 'hs';

/**
 * After refreshing the tree, selection and scroll will be applied for this panel.
 * _hid: The real Hosanna view _hid (nullable; may not exist for all nodes)
 * id: The node id (may be SG id or HS id; used for selection when _hid is missing)
 */
export type PendingGoToFocusedView = { panel: ScrollRequestPanel; _hid: string | null; id?: string };

interface NavState {
  tabs: typeof appTabs;
  gameTabs: typeof gameTabs;
  activeTab: NavTab;
  setActiveTab: (activeTab: NavTab) => void;
  /** When set, the tree for this panel should scroll to selection on next run (e.g. after clicking Focused View link). */
  requestScrollToSelection: ScrollRequestPanel | null;
  setRequestScrollToSelection: (panel: ScrollRequestPanel | null) => void;
  /** Set before refreshing tree so that when GetHsViews/GetSGViews/GetCollectionView response arrives we set selection and scroll. */
  pendingGoToFocusedView: PendingGoToFocusedView | null;
  setPendingGoToFocusedView: (v: PendingGoToFocusedView | null) => void;
  /** When set, next GetFocusedView response will set pendingGoToFocusedView and trigger tree refresh for this panel. */
  pendingGoToFocusedViewPanel: ScrollRequestPanel | null;
  setPendingGoToFocusedViewPanel: (v: ScrollRequestPanel | null) => void;
}

export const useNavStore = create<NavState>((set) => ({
  tabs: appTabs,
  gameTabs,
  activeTab: NavTab.Hosanna,
  setActiveTab: (activeTab) => {
    set({ activeTab });
    syncHistoryStateAfterProgrammaticTabChange(activeTab);
  },
  requestScrollToSelection: null,
  setRequestScrollToSelection: (panel) => set({ requestScrollToSelection: panel }),
  pendingGoToFocusedView: null,
  setPendingGoToFocusedView: (v) => set({ pendingGoToFocusedView: v }),
  pendingGoToFocusedViewPanel: null,
  setPendingGoToFocusedViewPanel: (v) => set({ pendingGoToFocusedViewPanel: v }),
}));
