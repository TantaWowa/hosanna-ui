import { useEffect, useState, type FC } from 'react';
import { AppSelector } from '../shared/AppSelector';
import Tooltip from '../shared/Tooltip';
import {
  getNavHistorySnapshot,
  handleNavPopState,
  initNavHistory,
  navigateToTab,
  subscribeNavHistory,
} from '../../utils/navHistory';
import { useNavStore } from '../../store/nav-store';
import { useSettingsStore } from '../../store/settings-store';
import { NavTab } from '../../types/store';
import { cn } from '../../utils';

const svgProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

const btnBase =
  'flex items-center justify-center rounded-md p-1.5 text-gray-400 hover:bg-slate-600 hover:text-gray-200 disabled:opacity-40 disabled:pointer-events-none disabled:hover:bg-transparent';

const tabBase =
  'flex items-center justify-center cursor-pointer transition-all duration-200 rounded-t-md px-2 py-1';
const tabInactive = 'text-gray-400 bg-transparent hover:bg-slate-600 hover:text-gray-200';
const tabActive = 'bg-slate-700 text-white border-b-2 border-blue-400 shadow-sm';

const AppTopBar: FC = () => {
  const [navSnap, setNavSnap] = useState(getNavHistorySnapshot);
  const activeTab = useNavStore((s) => s.activeTab);
  const setHelpModalOpen = useSettingsStore((s) => s.setHelpModalOpen);

  useEffect(() => {
    initNavHistory();
    setNavSnap(getNavHistorySnapshot());
    const unsub = subscribeNavHistory(() => setNavSnap(getNavHistorySnapshot()));
    const onPop = (e: PopStateEvent) => handleNavPopState(e);
    window.addEventListener('popstate', onPop);
    return () => {
      unsub();
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  return (
    <div className="flex flex-row items-center gap-2 min-w-0 px-4 pt-2 pb-1 border-b border-gray-800">
      <div className="flex flex-row items-center gap-0.5 flex-shrink-0">
        <Tooltip content="Back" className="w-fit" delay={200}>
          <button
            type="button"
            aria-label="Back"
            disabled={!navSnap.canGoBack}
            className={cn(btnBase)}
            onClick={() => window.history.back()}
          >
            <svg {...svgProps}>
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
        </Tooltip>
        <Tooltip content="Forward" className="w-fit" delay={200}>
          <button
            type="button"
            aria-label="Forward"
            disabled={!navSnap.canGoForward}
            className={cn(btnBase)}
            onClick={() => window.history.forward()}
          >
            <svg {...svgProps}>
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>
        </Tooltip>
      </div>
      <div className="flex flex-row items-center gap-1 flex-shrink-0 min-w-0">
        <div className="w-[267px] max-w-full min-w-0 flex-shrink-0">
          <AppSelector compact />
        </div>
        <Tooltip
          content="Reload extension, update connection with server and reload all panels"
          className="w-fit flex-shrink-0"
          delay={200}
        >
          <button
            type="button"
            onClick={() => window.location.reload()}
            aria-label="Reload extension"
            className={cn(tabBase, tabInactive)}
          >
            <svg {...svgProps}>
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
        </Tooltip>
      </div>
      <div className="flex-1 min-w-0" />
      <div className="flex flex-row items-center gap-1 flex-shrink-0">
        <Tooltip content="Help (?)" className="w-fit" delay={200}>
          <button
            type="button"
            onClick={() => setHelpModalOpen(true)}
            aria-label="Help"
            className={cn(tabBase, tabInactive)}
          >
            <svg {...svgProps}>
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <path d="M12 17h.01" />
            </svg>
          </button>
        </Tooltip>
        <Tooltip content="Settings (0)" className="w-fit" delay={400}>
          <button
            type="button"
            onClick={() => navigateToTab(NavTab.Settings)}
            aria-label="Settings"
            className={cn(
              tabBase,
              'px-3 py-1.5',
              activeTab === NavTab.Settings ? tabActive : tabInactive
            )}
          >
            <svg {...svgProps}>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1 1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </Tooltip>
      </div>
    </div>
  );
};

export default AppTopBar;
