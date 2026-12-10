import { useEffect, useLayoutEffect, useRef, useState, type FC } from 'react';
import { WebSocketMessageEnum, type CustomEvent } from '../../types';
import { sendMessageToServer } from '../../utils/socketUtils';
import { useNavStore } from '../../store/nav-store';
import { useEventsStore } from '../../store/events-store';
import { NavTab } from '../../types/store';
import { toast } from 'react-hot-toast';
import { useDebuggerHiddenStore } from '../../store/debugger-hidden-store';
import { getDebuggerTreeNodeId } from '../../utils/debuggerHiddenTree';

type ContextMenuProps = {
  x: number;
  y: number;
  elementHid: string | null;
  elementId: string;
  onClose: () => void;
  onSelect: () => void;
};

const ContextMenu: FC<ContextMenuProps> = ({ onClose, x, y, elementHid, elementId, onSelect }) => {
  const addHiddenRoot = useDebuggerHiddenStore((s) => s.addHiddenRoot);
  const removeHiddenRoot = useDebuggerHiddenStore((s) => s.removeHiddenRoot);
  const isHiddenRoot = useDebuggerHiddenStore((s) => s.isHiddenRoot);
  const menuRef = useRef<HTMLDivElement>(null);
  const activeTab = useNavStore((state) => state.activeTab);
  const setPendingGoToFocusedViewPanel = useNavStore((state) => state.setPendingGoToFocusedViewPanel);
  const addEventToHistory = useEventsStore((s) => s.addEventToHistory);
  const [adjustedPos, setAdjustedPos] = useState({ top: y, left: x });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const pad = 4;
    setAdjustedPos({
      top: y + rect.height > viewportH - pad ? Math.max(pad, viewportH - rect.height - pad) : y,
      left: x + rect.width > viewportW - pad ? Math.max(pad, viewportW - rect.width - pad) : x,
    });
  }, [x, y]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [onClose]);

  const handleSetFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();

    // App expects _hid (HS view id). Always send both _hid and id for SG/HS data
    const payload = {
      _hid: elementHid || elementId,
      id: elementId,
    };
    sendMessageToServer(WebSocketMessageEnum.SetFocusedView, payload);
    onSelect();
    onClose();
  };

  const handleHibernate = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();

    const payload = { _hid: elementHid || elementId, id: elementId };
    sendMessageToServer(WebSocketMessageEnum.SetHibernate, payload);
    onClose();
  };

  const handleWakeUp = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();

    const payload = { _hid: elementHid || elementId, id: elementId };
    sendMessageToServer(WebSocketMessageEnum.SetWakeUp, payload);
    onClose();
  };

  const handleGoToFocusedView = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    // Request current focused view from app, then socket handler will refresh tree and set selection/scroll
    const panel = activeTab === NavTab.Hosanna ? 'hs' : activeTab === NavTab.SGNode ? 'sg' : activeTab === NavTab.CollectionView ? 'cv' : null;
    if (panel) {
      setPendingGoToFocusedViewPanel(panel);
      sendMessageToServer(WebSocketMessageEnum.GetFocusedView);
    }
    onClose();
  };

  const rootId = elementHid || elementId;
  const debuggerNodeId = getDebuggerTreeNodeId({ _hid: elementHid ?? undefined, id: elementId });
  const subtreeHiddenInDebugger = debuggerNodeId ? isHiddenRoot(debuggerNodeId) : false;

  const handleToggleHideSubtree = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!debuggerNodeId) {
      onClose();
      return;
    }
    if (subtreeHiddenInDebugger) {
      removeHiddenRoot(debuggerNodeId);
    } else {
      addHiddenRoot(debuggerNodeId);
    }
    onClose();
  };

  const sendPrintCommand = (contentId: string) => {
    const commandEvent: CustomEvent = {
      type: 'roInputEvent',
      data: { mediaType: 'hosannaCommand', contentId, full: true, root_id: rootId },
    };
    sendMessageToServer(WebSocketMessageEnum.SendEvent, commandEvent);
    addEventToHistory(commandEvent);
  };

  const handleLogSGDebugInfo = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    sendPrintCommand('printSGTree');
    toast.success('Log SG debug info');
    onClose();
  };

  const handleLogHSDebugInfo = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    sendPrintCommand('printHSTree');
    toast.success('Log HS debug info');
    onClose();
  };

  const handleLogDebugInfo = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    sendPrintCommand('printFullTree');
    toast.success('Log debug info');
    onClose();
  };

  const Separator = () => <div className="h-px bg-gray-600 my-1" role="separator" />;

  return (
    <div
      ref={menuRef}
      style={{
        position: 'fixed',
        top: adjustedPos.top,
        left: adjustedPos.left,
        zIndex: 1000,
      }}
      className="w-[180px] bg-gray-800 border-2 border-gray-500 rounded-xl shadow-md z-50 overflow-hidden"
    >
      <button onClick={handleSetFocus} className="bg-gray-800 w-full p-1 py-2 hover:bg-gray-700 cursor-pointer">
        Set Focus
      </button>
      <button onClick={handleGoToFocusedView} className="bg-gray-800 w-full p-1 py-2 hover:bg-gray-700 cursor-pointer">
        Go to Focused View
      </button>
      <button
        type="button"
        onClick={handleToggleHideSubtree}
        disabled={!debuggerNodeId}
        className="bg-gray-800 w-full p-1 py-2 hover:bg-gray-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {subtreeHiddenInDebugger ? 'Show subtree in debugger' : 'Hide subtree in debugger'}
      </button>
      <Separator />
      <button onClick={handleLogDebugInfo} className="bg-gray-800 w-full p-1 py-2 hover:bg-gray-700 cursor-pointer">
        Log debug info
      </button>
      <button onClick={handleLogSGDebugInfo} className="bg-gray-800 w-full p-1 py-2 hover:bg-gray-700 cursor-pointer">
        Log SG debug info
      </button>
      <button onClick={handleLogHSDebugInfo} className="bg-gray-800 w-full p-1 py-2 hover:bg-gray-700 cursor-pointer">
        Log HS debug info
      </button>
      <Separator />
      <button onClick={handleHibernate} className="bg-gray-800 w-full p-1 py-2 hover:bg-gray-700 cursor-pointer">
        Hibernate
      </button>
      <button onClick={handleWakeUp} className="bg-gray-800 w-full p-1 py-2 hover:bg-gray-700 cursor-pointer">
        Wake Up
      </button>
    </div>
  );
};

export default ContextMenu;
