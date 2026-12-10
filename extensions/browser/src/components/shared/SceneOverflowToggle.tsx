import { useEffect, type FC } from 'react';
import { useSettingsStore } from '../../store/settings-store';
import { sendMessageToServer, getWebSocket, isWebSocketConnected } from '../../utils/socketUtils';
import { WebSocketMessageEnum } from '../../types';
import Tooltip from './Tooltip';
import { cn } from '../../utils';

const toolbarButtonBase = 'flex items-center justify-center w-8 h-8 p-0.5 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100';
const toolbarButtonActive = 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100';

const SceneOverflowToggle: FC<{ variant?: 'toolbar' }> = ({ variant = undefined }) => {
  const { sceneOverflowVisible, setSceneOverflowVisible } = useSettingsStore();

  const applyOverflowStyle = (visible: boolean) => {
    const mainScene = document.getElementById('mainScene');
    if (mainScene) {
      mainScene.style.overflow = visible ? 'visible' : 'hidden';
    }
  };

  // Reset state on component mount (after extension reload)
  useEffect(() => {
    const ws = getWebSocket();

    const handleOpen = () => {
      if (isWebSocketConnected()) {
        setSceneOverflowVisible(false);
        sendMessageToServer(WebSocketMessageEnum.SetSceneOverflow, { value: false });
        applyOverflowStyle(false);
      }
    };

    if (ws) {
      if (ws.readyState === WebSocket.OPEN) {
        handleOpen();
      } else {
        ws.addEventListener('open', handleOpen);
      }

      return () => {
        ws.removeEventListener('open', handleOpen);
      };
    }
  }, [setSceneOverflowVisible]);

  const handleToggle = () => {
    const newValue = !sceneOverflowVisible;
    setSceneOverflowVisible(newValue);
    sendMessageToServer(WebSocketMessageEnum.SetSceneOverflow, { value: newValue });
    applyOverflowStyle(newValue);
  };

  const isToolbar = variant === 'toolbar';

  return (
    <div className={cn('relative flex items-center', !isToolbar && 'mr-3')}>
      <Tooltip content={sceneOverflowVisible ? "Hide scene overflow" : "Show scene overflow"} className="w-fit" delay={400}>
        <button
          className={cn(
            isToolbar ? toolbarButtonBase : 'relative flex items-center cursor-pointer justify-center w-8 h-8 rounded-lg transition-all duration-200',
            isToolbar && sceneOverflowVisible && toolbarButtonActive,
            !isToolbar && (sceneOverflowVisible
              ? 'bg-green-500/20 hover:bg-green-500/30 border border-green-400/30 hover:border-green-400/50 text-green-300 hover:text-green-200'
              : 'bg-gray-500/20 hover:bg-gray-500/30 border border-gray-400/30 hover:border-gray-400/50 text-gray-300 hover:text-gray-200')
          )}
          onClick={handleToggle}
        >
          {sceneOverflowVisible ? (
            // Overflow visible: 2 overlapping boxes, back one dashed
            <svg className="w-full h-full min-w-5 min-h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="0.75" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="6" width="12" height="12" rx="1.5" strokeDasharray="2 2" />
              <rect x="8" y="4" width="12" height="12" rx="1.5" />
            </svg>
          ) : (
            // Overflow hidden: 2 overlapping boxes, back one dashed
            <svg className="w-full h-full min-w-5 min-h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="0.75" strokeLinecap="round" strokeLinejoin="round">
              <rect x="8" y="4" width="12" height="12" rx="1.5" strokeDasharray="2 2" />
              <rect x="4" y="6" width="12" height="12" rx="1.5" />
            </svg>
          )}
        </button>
      </Tooltip>
    </div>
  );
};

export default SceneOverflowToggle;
