import { WebSocketMessageEnum } from '../types';
import { isWebSocketConnected, sendMessageToServer } from './socketUtils';
import { useSettingsStore } from '../store/settings-store';
import { isDeviceCvRecordingActive } from './deviceRecordingGuard';

// Debounce clear so a quick leave doesn't wipe the highlight before it shows; cancel pending clear when a new highlight is scheduled.
const STOP_DELAY_MS = 150;
let pendingHighlightTimeout: ReturnType<typeof setTimeout> | null = null;
let pendingClearTimeout: ReturnType<typeof setTimeout> | null = null;

/**
 * Highlight an element on the device by its ID.
 * @param id - The element's _hid/id to highlight
 * @param typeView - Type of view: 'SG' for SceneGraph, 'HS' for Hosanna view, 'CV' for CollectionView
 * @param delay - Debounce delay in milliseconds
 * @param options - Additional options:
 *   - fragmentId: The parent fragment's _hid (used for CV children to disambiguate duplicate IDs)
 *   - highlightCell: When true, highlight the parent cell bounds instead of the child element
 *   - force: When true, highlight even if the global "highlight on hover" setting is off (e.g. devtools panels)
 */
export const highlightElementById = (
  id: string | undefined,
  typeView: 'SG' | 'HS' | 'CV' = 'SG',
  delay = 100,
  options?: { fragmentId?: string; highlightCell?: boolean; force?: boolean }
) => {
  if (isDeviceCvRecordingActive()) {
    if (pendingHighlightTimeout != null) {
      clearTimeout(pendingHighlightTimeout);
      pendingHighlightTimeout = null;
    }
    return;
  }

  if (!isWebSocketConnected()) {
    return;
  }

  const isHighlightOnHover = useSettingsStore.getState().isHighlightOnHover;
  const allowHighlight = options?.force === true || isHighlightOnHover;

  if (!allowHighlight || !id) {
    return;
  }

  if (pendingClearTimeout != null) {
    clearTimeout(pendingClearTimeout);
    pendingClearTimeout = null;
  }
  if (pendingHighlightTimeout != null) {
    clearTimeout(pendingHighlightTimeout);
    pendingHighlightTimeout = null;
  }

  pendingHighlightTimeout = setTimeout(() => {
    pendingHighlightTimeout = null;
    sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
    // Always send both _hid and id for SG/HS data per plan
    const payload: Record<string, unknown> = {
      _hid: id,
      id,
      type: typeView,
    };
    // Include fragmentId if provided (for CV children disambiguation)
    if (options?.fragmentId) {
      payload.fragmentId = options.fragmentId;
    }
    // Include highlightCell flag if provided (to highlight parent cell bounds instead of child)
    if (options?.highlightCell) {
      payload.highlightCell = true;
    }
    sendMessageToServer(WebSocketMessageEnum.HighlightElementByHid, payload);
  }, delay);
};

export const stopHighlighting = (options?: { force?: boolean }) => {
  if (isDeviceCvRecordingActive()) {
    if (pendingHighlightTimeout != null) {
      clearTimeout(pendingHighlightTimeout);
      pendingHighlightTimeout = null;
    }
    if (pendingClearTimeout != null) {
      clearTimeout(pendingClearTimeout);
      pendingClearTimeout = null;
    }
    return;
  }

  if (!isWebSocketConnected()) return;

  const isHighlightOnHover = useSettingsStore.getState().isHighlightOnHover;
  const allowClear = options?.force === true || isHighlightOnHover;

  if (!allowClear) return;

  if (pendingHighlightTimeout != null) {
    clearTimeout(pendingHighlightTimeout);
    pendingHighlightTimeout = null;
  }
  if (pendingClearTimeout != null) {
    clearTimeout(pendingClearTimeout);
  }
  pendingClearTimeout = setTimeout(() => {
    pendingClearTimeout = null;
    sendMessageToServer(WebSocketMessageEnum.HighlightElementByHid, { id: null });
  }, STOP_DELAY_MS);
};
