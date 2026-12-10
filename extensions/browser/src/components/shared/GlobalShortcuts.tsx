import { useEffect, type FC } from 'react';
import { useSettingsStore } from '../../store/settings-store';
import { NavTab } from '../../types/store';
import { WebSocketMessageEnum } from '../../types';
import { sendMessageToServer } from '../../utils/socketUtils';
import { navigateToTab } from '../../utils/navHistory';
import Modal from './Modal';
import { getVisibleNavTabs } from '../../store/nav-store';
import { isHosannaGameApp } from '../../utils/gameAppDetection';

const SHORTCUTS = [
  { keys: 'r', desc: 'Toggle remote control' },
  { keys: 's', desc: 'Toggle device simulator' },
  { keys: 'a', desc: 'Focus app switcher' },
  { keys: '0–9', desc: 'Change tab (main tabs)' },
  { keys: 'g', desc: 'Game tab' },
  { keys: 'l', desc: 'Logs tab' },
  { keys: 'd', desc: 'Diagnostics tab' },
  { keys: '?', desc: 'Help (this menu)' },
  { keys: 'h', desc: 'Remote: Home' },
  { keys: '*', desc: 'Remote: Info' },
  { keys: 'Home', desc: 'Remote: Rewind' },
  { keys: 'End', desc: 'Remote: Fast forward' },
  { keys: 't', desc: 'Remote: Focus text entry' },
  { keys: 'Esc', desc: 'Remote text: Clear' },
  { keys: 'Enter', desc: 'Remote text: Send' },
  { keys: '↑↓←→', desc: 'Remote: Navigation' },
  { keys: 'Backspace', desc: 'Remote: Back' },
];

const GlobalShortcuts: FC = () => {
  const helpOpen = useSettingsStore((s) => s.helpModalOpen);
  const setHelpOpen = useSettingsStore((s) => s.setHelpModalOpen);
  const setRemotePanelCollapsed = useSettingsStore((s) => s.setRemotePanelCollapsed);
  const remotePanelCollapsed = useSettingsStore((s) => s.remotePanelCollapsed);
  const setDeviceSimulatorOpen = useSettingsStore((s) => s.setDeviceSimulatorOpen);
  const deviceSimulatorOpen = useSettingsStore((s) => s.deviceSimulatorOpen);

  useEffect(() => {
    const navigateToVisibleShortcut = (shortcut: string, fallbackTab?: NavTab) => {
      const { selectedAppId, availableApps } = useSettingsStore.getState();
      const selectedApp = availableApps.find((app) => app.appId === selectedAppId);
      const visibleTabs = getVisibleNavTabs(isHosannaGameApp(selectedApp));
      const tab = visibleTabs.find((candidate) => candidate.shortcut === shortcut)?.id ?? fallbackTab;
      if (!tab || !visibleTabs.some((candidate) => candidate.id === tab)) return;

      navigateToTab(tab);
      if (tab === NavTab.Hosanna) sendMessageToServer(WebSocketMessageEnum.GetHsViews);
      else if (tab === NavTab.SGNode) sendMessageToServer(WebSocketMessageEnum.GetSGViews);
      else if (tab === NavTab.GameOverview) sendMessageToServer(WebSocketMessageEnum.GetGameDebugState);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.hasAttribute?.('data-remote-text-input')) return;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        target?.getAttribute?.('contenteditable') === 'true' ||
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (target?.isContentEditable ?? false);
      if (isEditable) return;

      switch (e.key) {
        case 'r':
        case 'R':
          if (e.metaKey || e.ctrlKey) break; // Allow Cmd/Ctrl+R for browser reload
          e.preventDefault();
          setRemotePanelCollapsed(!remotePanelCollapsed);
          break;
        case 's':
        case 'S':
          e.preventDefault();
          setDeviceSimulatorOpen(!deviceSimulatorOpen);
          break;
        case 'a':
        case 'A':
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('open-app-selector'));
          break;
        case 'l':
        case 'L':
          e.preventDefault();
          navigateToVisibleShortcut('l', NavTab.GameLogs);
          break;
        case 'd':
        case 'D':
          e.preventDefault();
          navigateToVisibleShortcut('d');
          break;
        case 'g':
        case 'G':
          e.preventDefault();
          navigateToVisibleShortcut('g', NavTab.GameOverview);
          break;
        case '0':
        case '1':
        case '2':
        case '3':
        case '4':
        case '5':
        case '6':
        case '7':
        case '8':
        case '9':
          e.preventDefault();
          navigateToVisibleShortcut(e.key);
          break;
        case '?':
          e.preventDefault();
          setHelpOpen(!helpOpen);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    setRemotePanelCollapsed,
    remotePanelCollapsed,
    setDeviceSimulatorOpen,
    deviceSimulatorOpen,
    setHelpOpen,
    helpOpen,
  ]);

  return (
    <Modal isOpen={helpOpen} onClose={() => setHelpOpen(false)} title="Keyboard Shortcuts">
      <div className="text-sm">
        <table className="w-full border-collapse">
          <tbody>
            {SHORTCUTS.map(({ keys, desc }) => (
              <tr key={keys}>
                <td className="py-0.5 pr-2 align-middle w-[1%]">
                  <kbd className="block w-full min-w-[5.5rem] px-2 py-1 rounded bg-gray-700 text-cyan-300 font-mono text-xs text-center">
                    {keys}
                  </kbd>
                </td>
                <td className="py-0.5 text-gray-300">{desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 pt-3 border-t border-gray-600 text-gray-500 text-xs">
          App shortcuts do not trigger when focus is in an input, textarea, or the remote text entry.
        </p>
      </div>
    </Modal>
  );
};

export default GlobalShortcuts;
