import { useSettingsStore } from '../store/settings-store';
import { useConnectionStore } from '../store/connection-store';
import type { WebSocketMessage } from '../types';
import { WebSocketMessageEnum } from '../types';
import type { WebSocketConnection } from '../types/store';
import { toast } from 'react-hot-toast';
import type { WebSocketPayloadMap } from '../types/websocketPayloads';
import { validateOutboundMessage } from './websocketValidation';
import { validateInboundMessage } from './websocketValidation';
import { useDebuggerHiddenStore } from '../store/debugger-hidden-store';
import { shouldSuppressDuringDeviceCvRecording } from './deviceRecordingGuard';

/** Payload sent to the debug proxy (command + optional appId for multi-app routing) */
type OutboundMessagePayload = {
  command: WebSocketMessageEnum;
  message: string | Record<string, unknown>;
  type: WebSocketConnection;
  appId?: string;
};
import { isVersionCompatible, getNormalizedPackageVersion } from './versionUtils';
import { DEBUGGER_HOST, DEBUGGER_EXTENSION_PORT } from './debuggerConfig';
import { isHosannaGameApp } from './gameAppDetection';


/**
 * Gets the message type (web/device) based on the selected app.
 * Falls back to wsType from settings if no app is selected.
 */
function getMessageType(): WebSocketConnection {
  const { selectedAppId, availableApps, wsType } = useSettingsStore.getState();

  if (selectedAppId) {
    const selectedApp = availableApps.find(app => app.appId === selectedAppId);
    if (selectedApp) {
      // Use the app's type (web or device)
      return selectedApp.appType as WebSocketConnection;
    }
  }

  // Fallback to global wsType setting
  return wsType;
}

/**
 * Gets the WebSocket URL for the extension. Always uses the extension port for routing by appId.
 */
function getWebSocketUrl(): string {
  // Extension always connects to the extension port for routing by appId
  return `ws://${DEBUGGER_HOST}:${DEBUGGER_EXTENSION_PORT}`;
}

// Singleton WebSocket instance
let wsInstance: WebSocket | null = null;

/** Callbacks to run when the WebSocket opens (e.g. app selected before connection was ready) */
const pendingOnOpenCallbacks: Array<() => void> = [];

/**
 * Clears the WebSocket singleton instance.
 * Primarily for testing purposes to reset state between tests.
 */
export function clearWebSocketInstance(): void {
  if (wsInstance) {
    wsInstance.close();
    wsInstance = null;
  }
  pendingOnOpenCallbacks.length = 0;
}

// Re-export discoverApps from appDiscovery module
export { discoverApps, type AppInfo } from './appDiscovery';

export const subscribers: Set<(data: WebSocketMessage) => void> = new Set();

export function getWebSocket() {
  const wsType = useSettingsStore.getState().wsType;
  const wsUrl = getWebSocketUrl();

  // Reuse existing connection if it's connecting or open
  if (wsInstance) {
    const state = wsInstance.readyState;
    if (state === WebSocket.CONNECTING || state === WebSocket.OPEN) {
      // Already have a valid connection, reuse it
      console.debug('[Hosanna Extension] Connection: Reusing existing WebSocket', {
        readyState: state,
        readyStateName: state === WebSocket.CONNECTING ? 'CONNECTING (0)' : 'OPEN (1)',
      });
      return wsInstance;
    }
    // Socket is CLOSING or CLOSED, need a new one
    wsInstance = null;
  }

  console.info('[Hosanna Extension] Connection: Creating new WebSocket instance');
  console.debug('[Hosanna Extension] Connection: Configuration', {
    url: wsUrl,
    host: DEBUGGER_HOST,
    wsType,
  });

  wsInstance = new WebSocket(wsUrl);
  console.debug('[Hosanna Extension] Connection: WebSocket instance created, readyState:', {
    readyState: wsInstance.readyState,
    readyStateName: wsInstance.readyState === WebSocket.CONNECTING ? 'CONNECTING (0)' :
      wsInstance.readyState === WebSocket.OPEN ? 'OPEN (1)' :
        wsInstance.readyState === WebSocket.CLOSING ? 'CLOSING (2)' :
          wsInstance.readyState === WebSocket.CLOSED ? 'CLOSED (3)' : 'UNKNOWN',
  });

  wsInstance.onopen = () => {
    const messageRouteType = getMessageType();
    console.info('[Hosanna Extension] Connection: WebSocket connection opened', {
      url: wsUrl,
      messageRouteType,
      readyState: wsInstance?.readyState,
    });
    useConnectionStore.getState().setProxyConnected(true);

    // Ensure WebSocket is truly open before sending messages
    if (wsInstance?.readyState !== WebSocket.OPEN) {
      console.warn('[Hosanna Extension] Connection: WebSocket not ready for sending messages', {
        readyState: wsInstance?.readyState,
      });
      return;
    }

    // Get selected app for multi-app routing
    const { selectedAppId, availableApps } = useSettingsStore.getState();
    const selectedApp = availableApps.find((app) => app.appId === selectedAppId);
    const selectedAppIsGame = isHosannaGameApp(selectedApp);

    console.debug('[Hosanna Extension] Connection: Sending initial messages', {
      messages: selectedAppIsGame
        ? ['GetGameDebugState', 'SetHighlightingEnabled']
        : ['GetHsViews', 'GetSGViews', 'SetHighlightingEnabled'],
      messageRouteType,
      appId: selectedAppId || '(none - legacy routing)',
    });

    // Include appId in initial messages for multi-app routing
    if (selectedAppIsGame) {
      sendMessageToServer(WebSocketMessageEnum.GetGameDebugState);
    } else {
      sendMessageToServer(WebSocketMessageEnum.GetHsViews);
      sendMessageToServer(WebSocketMessageEnum.GetSGViews);
    }

    const isHighlightingEnabled = useSettingsStore.getState().isHighlightingEnabled;
    sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: isHighlightingEnabled });

    sendDebuggerHiddenSubtreesSync();

    console.debug('[Hosanna Extension] Connection: Initial messages sent', {
      highlightingEnabled: isHighlightingEnabled,
      appId: selectedAppId,
    });

    // Run any callbacks queued while the socket was connecting (e.g. app selected in Settings)
    while (pendingOnOpenCallbacks.length > 0) {
      const cb = pendingOnOpenCallbacks.shift();
      if (cb) {
        try {
          cb();
        } catch (err) {
          console.warn('[Hosanna Extension] Connection: pendingOnOpen callback error', err);
        }
      }
    }
  };

  wsInstance.onmessage = (event) => {
    if (!event.data) {
      console.debug('[Hosanna Extension] Connection: Received empty message');
      return;
    }

    let parsedData: WebSocketMessage | null = null;
    try {
      parsedData = JSON.parse(event.data);
      console.debug('[Hosanna Extension] Connection: Message received', {
        command: parsedData?.command,
        message: parsedData?.message,
        messageSize: event.data.length,
      });
    } catch (error) {
      console.error('[Hosanna Extension] Connection: Error parsing WebSocket message', {
        error,
        rawData: event.data,
      });
      toast.error('Error parsing WebSocket message:' + error);
      return;
    }

    if (!parsedData) {
      console.debug('[Hosanna Extension] Connection: Parsed data is null');
      return;
    }

    // The debugger proxy broadcasts every app response to every extension client.
    // Ignore responses from apps other than the one this panel is inspecting so a
    // busy web app cannot overwrite (or clear) a Roku snapshot, and vice versa.
    const selectedAppId = useSettingsStore.getState().selectedAppId;
    if (selectedAppId && parsedData.appId && parsedData.appId !== selectedAppId) {
      console.debug('[Hosanna Extension] Connection: Ignoring message from unselected app', {
        command: parsedData.command,
        messageAppId: parsedData.appId,
        selectedAppId,
      });
      return;
    }

    // Check version compatibility if minExtensionVersion is provided
    if (parsedData.minExtensionVersion) {
      const currentVersion = getNormalizedPackageVersion();
      const isCompatible = isVersionCompatible(parsedData.minExtensionVersion);

      if (!isCompatible) {
        console.error('[Hosanna Extension] Connection: Version incompatibility detected', {
          currentVersion,
          requiredVersion: parsedData.minExtensionVersion,
        });
        toast.error(`Client requires newer version ${parsedData.minExtensionVersion}`);
        return;
      }

      console.debug('[Hosanna Extension] Connection: Version check passed', {
        currentVersion,
        requiredVersion: parsedData.minExtensionVersion,
      });
    }

    // Validate inbound message
    let parsedMessage: unknown = null;
    try {
      parsedMessage = parsedData.message ? JSON.parse(parsedData.message) : null;
    } catch {
      parsedMessage = null;
    }
    const validationResult = validateInboundMessage(parsedData.command, parsedMessage);
    const dataToNotify: WebSocketMessage = {
      ...parsedData,
      validationFailed: !validationResult.valid,
    };

    // Notify all subscribers (isolated: one throwing handler must not block others, e.g. Hosanna tree update)
    subscribers.forEach((callback) => {
      try {
        callback(dataToNotify);
      } catch (err) {
        console.error('[Hosanna Extension] Connection: WebSocket subscriber threw', {
          command: parsedData.command,
          err,
        });
      }
    });
  };

  wsInstance.onerror = (err: Event) => {
    const errorMessage = err instanceof ErrorEvent ? err.message : 'Unknown error';
    console.error('[Hosanna Extension] Connection: WebSocket error', {
      error: errorMessage,
      url: getWebSocketUrl(),
      wsType,
      readyState: wsInstance?.readyState,
    });
    toast.error('WebSocket error:' + errorMessage);
  };

  wsInstance.onclose = (event) => {
    console.info('[Hosanna Extension] Connection: WebSocket connection closed', {
      code: event.code,
      reason: event.reason || 'No reason provided',
      wasClean: event.wasClean,
      url: getWebSocketUrl(),
    });
    console.debug('[Hosanna Extension] Connection: WebSocket closed; instance cleared (subscribers kept)', {
      subscriberCount: subscribers.size,
    });
    useConnectionStore.getState().setProxyConnected(false);
    wsInstance = null;
    // Do not subscribers.clear(): useWebSocket registers handlers once per app lifetime. Clearing here
    // leaves zero subscribers after reconnect, so GetHsViews never updates the Hosanna tree until full reload.
    // Handlers are removed in useWebSocket's cleanup when the root unmounts.
  };

  return wsInstance;
}

export function isWebSocketConnected() {
  const ws = getWebSocket();
  const isConnected = ws && ws.readyState === WebSocket.OPEN;
  console.debug('[Hosanna Extension] Connection: Checking connection status', {
    isConnected,
    readyState: ws?.readyState,
    readyStateName: ws?.readyState === WebSocket.CONNECTING ? 'CONNECTING (0)' :
      ws?.readyState === WebSocket.OPEN ? 'OPEN (1)' :
        ws?.readyState === WebSocket.CLOSING ? 'CLOSING (2)' :
          ws?.readyState === WebSocket.CLOSED ? 'CLOSED (3)' : 'UNKNOWN',
  });
  return isConnected;
}

export const handleParseSocketMessage = (message: string): unknown | null => {
  if (!message || typeof message !== 'string') {
    console.error('[Hosanna Extension] Connection: Invalid message input', { message });
    toast.error('Error parsing WebSocket message: Invalid input');
    return null;
  }

  try {
    const parsedMessage = JSON.parse(message);
    console.debug('[Hosanna Extension] Connection: Message parsed successfully', {
      messageSize: message.length,
    });
    return parsedMessage;
  } catch (error) {
    console.error('[Hosanna Extension] Connection: Error parsing socket message', {
      error,
      messagePreview: message.substring(0, 100),
    });
    toast.error('Error parsing WebSocket message:' + error);
  }
  return null;
};

/**
 * Sends GetHsViews and GetSGViews now if the WebSocket is open, or queues them to run when it opens.
 * Use this when the user selects an app so the view updates even on first load (before the socket was ready).
 */
export function sendTreeRequestWhenOpenOrNow(): void {
  const ws = getWebSocket();
  if (ws && ws.readyState === WebSocket.OPEN) {
    sendMessageToServer(WebSocketMessageEnum.GetHsViews);
    sendMessageToServer(WebSocketMessageEnum.GetSGViews);
    return;
  }
  pendingOnOpenCallbacks.push(() => {
    sendMessageToServer(WebSocketMessageEnum.GetHsViews);
    sendMessageToServer(WebSocketMessageEnum.GetSGViews);
  });
}

/**
 * Sends GetGameDebugState now if the WebSocket is open, or queues it to run when it opens.
 * Use this for game app selection so first-load game diagnostics are not dropped while connecting.
 */
export function sendGameDebugStateRequestWhenOpenOrNow(): void {
  const ws = getWebSocket();
  if (ws && ws.readyState === WebSocket.OPEN) {
    sendMessageToServer(WebSocketMessageEnum.GetGameDebugState);
    return;
  }
  pendingOnOpenCallbacks.push(() => {
    sendMessageToServer(WebSocketMessageEnum.GetGameDebugState);
  });
}

/**
 * Sends GetRegistry now if the WebSocket is open, or queues it for when the socket opens.
 * Use for the Registry panel so it loads when the proxy connects (same pattern as tree refresh).
 */
export function sendRegistryRequestWhenOpenOrNow(): void {
  const ws = getWebSocket();
  if (ws && ws.readyState === WebSocket.OPEN) {
    sendMessageToServer(WebSocketMessageEnum.GetRegistry);
    return;
  }
  pendingOnOpenCallbacks.push(() => {
    sendMessageToServer(WebSocketMessageEnum.GetRegistry);
  });
}

export function sendDeviceInfoRequestWhenOpenOrNow(): void {
  const ws = getWebSocket();
  if (ws && ws.readyState === WebSocket.OPEN) {
    sendMessageToServer(WebSocketMessageEnum.GetDeviceInfo);
    return;
  }
  pendingOnOpenCallbacks.push(() => {
    sendMessageToServer(WebSocketMessageEnum.GetDeviceInfo);
  });
}

/** Sends current debugger hidden-subtree ids to the app (simulator hit-test filtering). */
export function sendDebuggerHiddenSubtreesSync(): void {
  const ids = useDebuggerHiddenStore.getState().hiddenRootIds;
  sendMessageToServer(WebSocketMessageEnum.SetDebuggerHiddenSubtrees, {
    hiddenRootHids: [...ids],
  });
}

export function sendMessageToServer<T extends WebSocketMessageEnum>(
  messageType: T,
  ...args: WebSocketPayloadMap[T] extends void ? [] : [payload: WebSocketPayloadMap[T]]
): void {
  const ws = getWebSocket();
  const messageRouteType = getMessageType();
  const { selectedAppId } = useSettingsStore.getState();
  const payload = args[0];

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    console.error('[Hosanna Extension] Connection: Cannot send message - WebSocket not connected', {
      messageType,
      readyState: ws?.readyState,
      readyStateName: ws?.readyState === WebSocket.CONNECTING ? 'CONNECTING (0)' :
        ws?.readyState === WebSocket.OPEN ? 'OPEN (1)' :
          ws?.readyState === WebSocket.CLOSING ? 'CLOSING (2)' :
            ws?.readyState === WebSocket.CLOSED ? 'CLOSED (3)' : 'UNKNOWN',
      messageRouteType,
    });
    return;
  }

  const validationResult = validateOutboundMessage(messageType, payload);
  if (!validationResult.valid) {
    // Log already done in validateOutboundMessage; still send per plan for backward compatibility
  }

  if (shouldSuppressDuringDeviceCvRecording(messageType)) {
    console.debug('[Hosanna Extension] Connection: Suppressed heavy inspector message during device CV recording', {
      messageType,
      messageRouteType,
      appId: selectedAppId || '(none - legacy routing)',
    });
    return;
  }

  const message = payload !== undefined ? JSON.stringify(payload) : '';

  try {
    const messagePayload: OutboundMessagePayload = {
      command: messageType,
      message,
      type: messageRouteType,
      ...(selectedAppId ? { appId: selectedAppId } : {}),
    };

    const messageString = JSON.stringify(messagePayload);
    console.debug('[Hosanna Extension] Connection: Sending message to server', {
      messageType,
      messageSize: messageString.length,
      messageRouteType,
    });
    ws.send(messageString);
  } catch (error) {
    console.error('[Hosanna Extension] Connection: Error sending message', {
      error,
      messageType,
      messageRouteType,
    });
    toast.error('Error sending message' + error);
  }
}

export const sendEventToServer = (eventType: string, eventData: unknown) => {
  const ws = getWebSocket();
  const messageRouteType = getMessageType();
  const { selectedAppId } = useSettingsStore.getState();

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    console.error('[Hosanna Extension] Connection: Cannot send event - WebSocket not connected', {
      eventType,
      readyState: ws?.readyState,
      readyStateName: ws?.readyState === WebSocket.CONNECTING ? 'CONNECTING (0)' :
        ws?.readyState === WebSocket.OPEN ? 'OPEN (1)' :
          ws?.readyState === WebSocket.CLOSING ? 'CLOSING (2)' :
            ws?.readyState === WebSocket.CLOSED ? 'CLOSED (3)' : 'UNKNOWN',
      messageRouteType,
    });
    return false;
  }

  try {
    const messagePayload: OutboundMessagePayload = {
      command: WebSocketMessageEnum.SendEvent,
      message: {
        eventType,
        eventData,
      },
      type: messageRouteType,
      ...(selectedAppId ? { appId: selectedAppId } : {}),
    };

    const messageString = JSON.stringify(messagePayload);

    console.debug('[Hosanna Extension] Connection: Sending event to server', {
      eventType,
      eventDataPreview: typeof eventData === 'object' ? Object.keys(eventData as Record<string, unknown>) : typeof eventData,
      messageSize: messageString.length,
      messageRouteType,
    });

    ws.send(messageString);
    return true;
  } catch (error) {
    console.error('[Hosanna Extension] Connection: Error sending event', {
      error,
      eventType,
      messageRouteType,
    });
    toast.error('Error sending event: ' + error);
    return false;
  }
};
