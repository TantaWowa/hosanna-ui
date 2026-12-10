import AppTopBar from './components/Nav/AppTopBar';
import NavTabs from './components/Nav/NavTabs';
import GlobalShortcuts from './components/shared/GlobalShortcuts';
import { useWebSocket } from './hooks/useSocket';
import { useNavStore } from './store/nav-store';
import { NavTab } from './types/store';
import HosannaPage from './pages/HosannaPage';
import SGNodePage from './pages/SGNodePage';
import IoCPage from './pages/IoCPage';
import InstancePoolPage from './pages/InstancePoolPage';
import { Toaster } from 'react-hot-toast';
import SendEventPage from './pages/SendEventPage';
import RegistryPage from './pages/RegistryPage';
import TextToSpeechPage from './pages/TextToSpeechPage';
import CollectionViewPanel from './pages/CollectionViewPage';
import FragmentPanel from './pages/FragmentPanel';
import SettingsPage from './pages/SettingsPage';
import LogsPage from './pages/LogsPage';
import StylesPage from './pages/StylesPage';
import DevicePage from './pages/DevicePage';
import FileSystemPage from './pages/FileSystemPage';
import ScreenRecorderPage from './pages/ScreenRecorderPage';
import DiagnosticsPage from './pages/DiagnosticsPage';
import GamePage from './pages/GamePage';
import GameOverviewPage from './pages/game/GameOverviewPage';
import GameSpritesPage from './pages/game/GameSpritesPage';
import GameLayersPage from './pages/game/GameLayersPage';
import GameControlsPage from './pages/game/GameControlsPage';
import GameLogsPage from './pages/game/GameLogsPage';
import { useCallback, useEffect } from 'react';
import { initCVBatchHandler } from './features/CollectionViewPanel/CVRecorder';

function App() {
  console.info('[Hosanna Extension] App: Component mounting');
  console.debug('[Hosanna Extension] App: Initializing useWebSocket hook');
  useWebSocket();
  const { activeTab } = useNavStore();

  useEffect(() => {
    console.debug('[Hosanna Extension] App: useWebSocket hook initialized');
    // Initialize CV batch handler for MCP streaming support
    initCVBatchHandler();
  }, []);

  const renderPage = useCallback(() => {
    switch (activeTab) {
      case NavTab.Hosanna:
        return <HosannaPage />;
      case NavTab.SGNode:
        return <SGNodePage />;
      case NavTab.CollectionView:
        return <CollectionViewPanel />;
      case NavTab.IoC:
        return <IoCPage />;
      case NavTab.InstancePool:
        return <InstancePoolPage />;
      case NavTab.SendEvent:
        return <SendEventPage />;
      case NavTab.Registry:
        return <RegistryPage />;
      case NavTab.Styles:
        return <StylesPage />;
      case NavTab.Game:
        return <GamePage />;
      case NavTab.Device:
        return <DevicePage />;
      case NavTab.FileSystem:
        return <FileSystemPage />;
      case NavTab.Diagnostics:
        return <DiagnosticsPage />;
      case NavTab.TextToSpeech:
        return <TextToSpeechPage />;
      case NavTab.Fragment:
        return <FragmentPanel />;
      case NavTab.Logs:
        return <LogsPage />;
      case NavTab.Settings:
        return <SettingsPage />;
      case NavTab.ScreenRecorder:
        return <ScreenRecorderPage />;
      case NavTab.GameOverview:
        return <GameOverviewPage />;
      case NavTab.GameSprites:
        return <GameSpritesPage />;
      case NavTab.GameLayers:
        return <GameLayersPage />;
      case NavTab.GameControls:
        return <GameControlsPage />;
      case NavTab.GameLogs:
        return <GameLogsPage />;
    }
  }, [activeTab]);

  return (
    <div className="relative flex flex-col w-full h-screen bg-gray-700 text-gray-100 overflow-hidden">
      <GlobalShortcuts />
      <AppTopBar />
      <NavTabs />

      <div className="flex-1 min-h-0 min-w-0 overflow-hidden">{renderPage()}</div>

      <Toaster position="bottom-right" />
    </div>
  );
}

export default App;
