import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { getVisibleNavTabs, isVisibleNavTab, useNavStore, type NavTabDefinition, type TabIcon } from '../../store/nav-store';
import { NavTab } from '../../types/store';
import { WebSocketMessageEnum } from '../../types';
import { sendMessageToServer } from '../../utils/socketUtils';
import { navigateToTab } from '../../utils/navHistory';
import Tooltip from '../shared/Tooltip';
import CentralControlStrip from '../shared/CentralControlStrip';
import { cn } from '../../utils';
import { useSettingsStore } from '../../store/settings-store';
import { isHosannaGameApp } from '../../utils/gameAppDetection';

type Layout = 'wide' | 'medium' | 'narrow';
const MIN_SECTION_GAP = 60;

const svgProps = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

const TabIconSvg: FC<{ icon: TabIcon }> = ({ icon }) => {
  switch (icon) {
    case 'hs':
      // Layers / stacked views - Hosanna Views
      return (
        <svg {...svgProps}><polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /></svg>
      );
    case 'sg':
      // Tree / hierarchy - Scene Graph
      return (
        <svg {...svgProps}><path d="M12 3v6" /><path d="M8 9l4 4 4-4" /><path d="M6 13v6" /><path d="M12 13v6" /><path d="M18 13v6" /></svg>
      );
    case 'cv':
      // Grid / table - Collection View
      return (
        <svg {...svgProps}><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></svg>
      );
    case 'fragment':
      // Component / fragment - overlapping pieces
      return (
        <svg {...svgProps}><rect x="3" y="3" width="8" height="8" rx="1" /><rect x="13" y="3" width="8" height="8" rx="1" /><rect x="8" y="13" width="8" height="8" rx="1" /></svg>
      );
    case 'ioc':
      // Box / container
      return (
        <svg {...svgProps}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /></svg>
      );
    case 'pool':
      // Stacked layers — instance pool
      return (
        <svg {...svgProps}><rect x="4" y="5" width="16" height="5" rx="1" /><rect x="4" y="12" width="16" height="5" rx="1" /><rect x="4" y="19" width="16" height="5" rx="1" /></svg>
      );
    case 'registry':
      // Book / list
      return (
        <svg {...svgProps}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /><path d="M8 7h8" /><path d="M8 11h8" /></svg>
      );
    case 'styles':
      // Paintbrush / palette - Styles
      return (
        <svg {...svgProps}><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.5-.75 1.5-1.5 0-.36-.13-.72-.38-1-.24-.27-.37-.56-.37-.87 0-.75.63-1.38 1.38-1.38H16c3.3 0 6-2.7 6-6 0-5.5-4.5-9.5-10-9.5z" /><circle cx="7.5" cy="11.5" r="1.5" /><circle cx="10.5" cy="7.5" r="1.5" /><circle cx="15.5" cy="7.5" r="1.5" /><circle cx="17.5" cy="11.5" r="1.5" /></svg>
      );
    case 'device':
      // Device / display
      return (
        <svg {...svgProps}><rect x="4" y="3" width="16" height="12" rx="2" /><path d="M8 21h8" /><path d="M12 15v6" /><path d="M8 7h8" /><path d="M8 11h5" /></svg>
      );
    case 'game':
      return (
        <svg {...svgProps}><rect x="3" y="7" width="18" height="10" rx="3" /><path d="M8 12h.01" /><path d="M6 12h4" /><path d="M15 11h.01" /><path d="M18 13h.01" /></svg>
      );
    case 'filesystem':
      return (
        <svg {...svgProps}><path d="M3 5a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v3" /><path d="M3 8h18v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z" /><path d="M8 13h8" /><path d="M8 17h5" /></svg>
      );
    case 'diagnostics':
      return (
        <svg {...svgProps}><path d="M4 4h16v5H4z" /><path d="M4 15h7v5H4z" /><path d="M15 15h5v5h-5z" /><path d="M7 9v6" /><path d="M17 9v6" /><path d="M11 17h4" /></svg>
      );
    case 'events':
      // Lightning bolt
      return (
        <svg {...svgProps}><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" /></svg>
      );
    case 'tts':
      // Microphone
      return (
        <svg {...svgProps}><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" /></svg>
      );
    case 'logs':
      // File with lines
      return (
        <svg {...svgProps}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M16 13H8" /><path d="M16 17H8" /><path d="M10 9H8" /></svg>
      );
    case 'recorder':
      // Circle with inner dot -- record / screen capture
      return (
        <svg {...svgProps}><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="4" fill="currentColor" /></svg>
      );
    case 'game-overview':
      return (
        <svg {...svgProps}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9h5" /><path d="M7 13h10" /><path d="M7 17h7" /><circle cx="17" cy="9" r="1.5" /></svg>
      );
    case 'game-sprites':
      return (
        <svg {...svgProps}><rect x="6" y="5" width="12" height="14" rx="2" /><path d="M9 9h.01" /><path d="M15 9h.01" /><path d="M9 15h6" /><path d="M4 8h2" /><path d="M18 8h2" /><path d="M4 16h2" /><path d="M18 16h2" /></svg>
      );
    case 'game-layers':
      return (
        <svg {...svgProps}><polygon points="12 3 3 8 12 13 21 8 12 3" /><polyline points="3 12 12 17 21 12" /><polyline points="3 16 12 21 21 16" /></svg>
      );
    case 'game-controls':
      return (
        <svg {...svgProps}><rect x="3" y="8" width="18" height="10" rx="5" /><path d="M8 13h4" /><path d="M10 11v4" /><circle cx="16" cy="12" r="1" /><circle cx="18" cy="15" r="1" /></svg>
      );
    case 'settings':
      return (
        <svg {...svgProps}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1 1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
      );
    default:
      return null;
  }
};

const PADDING = 32;

const NavTabs: FC = () => {
  const activeTab = useNavStore((state) => state.activeTab);
  const selectedAppId = useSettingsStore((state) => state.selectedAppId);
  const availableApps = useSettingsStore((state) => state.availableApps);
  const selectedApp = availableApps.find((app) => app.appId === selectedAppId);
  const isGameApp = isHosannaGameApp(selectedApp);
  const tabs = getVisibleNavTabs(isGameApp);
  const tabsRef = useRef<HTMLDivElement>(null);
  const centralRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout>('wide');
  const layoutRef = useRef<Layout>('wide');
  const cachedWidths = useRef({ tabs: 0, central: 0 });

  const computeLayout = useCallback(() => {
    const tabsEl = tabsRef.current;
    const centralEl = centralRef.current;
    if (!tabsEl || !centralEl) return;

    const containerW = window.innerWidth - PADDING;

    if (layoutRef.current === 'wide') {
      cachedWidths.current = {
        tabs: tabsEl.scrollWidth,
        central: centralEl.scrollWidth,
      };
    }

    const { tabs: tw } = cachedWidths.current;
    if (tw === 0) {
      cachedWidths.current = {
        tabs: tabsEl.scrollWidth,
        central: centralEl.scrollWidth,
      };
    }
    const { tabs: tw2, central: cw2 } = cachedWidths.current;

    const allFit = tw2 + cw2 + MIN_SECTION_GAP * 2 <= containerW;
    const tabsCentralFit = tw2 + cw2 + MIN_SECTION_GAP <= containerW;

    const next: Layout = allFit ? 'wide' : tabsCentralFit ? 'medium' : 'narrow';
    layoutRef.current = next;
    setLayout(next);
  }, []);

  useEffect(() => {
    computeLayout();
    window.addEventListener('resize', computeLayout);
    return () => window.removeEventListener('resize', computeLayout);
  }, [computeLayout]);

  useEffect(() => {
    computeLayout();
  });

  useEffect(() => {
    if (isVisibleNavTab(activeTab, isGameApp)) return;
    navigateToTab(isGameApp ? NavTab.GameOverview : NavTab.Hosanna);
  }, [activeTab, isGameApp]);

  const handleTabClick = (tab: NavTabDefinition) => {
    if (tab.id === activeTab) return;
    navigateToTab(tab.id);
    // Refresh tree for the selected panel so the view is up to date
    if (tab.id === NavTab.Hosanna) {
      sendMessageToServer(WebSocketMessageEnum.GetHsViews);
    } else if (tab.id === NavTab.SGNode) {
      sendMessageToServer(WebSocketMessageEnum.GetSGViews);
    }
  };

  const tabBase = 'flex items-center justify-center cursor-pointer transition-all duration-200 rounded-t-md px-2 py-1';
  const tabInactive = 'text-gray-400 bg-transparent hover:bg-slate-600 hover:text-gray-200';
  const tabActive = 'bg-slate-700 text-white border-b-2 border-blue-400 shadow-sm';

  const tabButtons = tabs.map((tab) => (
    <Tooltip key={tab.id} content={`${tab.title} (${tab.shortcut})`} className="w-fit" delay={400}>
      <button
        key={tab.id}
        onClick={() => handleTabClick(tab)}
        aria-label={tab.title}
        className={cn(
          tabBase,
          tab.id === 'settings' && 'px-3 py-1.5',
          activeTab === tab.id ? tabActive : tabInactive
        )}
      >
        <TabIconSvg icon={tab.icon} />
      </button>
    </Tooltip>
  ));

  const leftTabs = tabButtons.filter((_, i) => tabs[i].id !== NavTab.Settings);

  return (
    <div className="px-4 pt-1 pb-[5px] bg-transparent border-b border-gray-800 overflow-hidden">
      {layout === 'wide' ? (
        <div className="flex items-center gap-2">
          <div ref={tabsRef} className="flex items-center gap-0.5 flex-shrink-0">{leftTabs}</div>
          <div className="flex-1 min-w-0" />
          <div ref={centralRef} className="flex-shrink-0">
            <CentralControlStrip />
          </div>
        </div>
      ) : layout === 'medium' ? (
        <div className="flex items-center gap-4">
          <div ref={tabsRef} className="flex items-center gap-0.5 flex-shrink-0">
            {leftTabs}
          </div>
          <div ref={centralRef} className="flex-shrink-0 ml-auto">
            <CentralControlStrip />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-y-1">
          <div ref={centralRef} className="flex justify-end">
            <CentralControlStrip />
          </div>
          <div ref={tabsRef} className="flex items-center gap-0.5 flex-wrap">
            {leftTabs}
          </div>
        </div>
      )}
    </div>
  );
};

export default NavTabs;
