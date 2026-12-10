import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { useDraggable } from './hooks/useDragable';
import Tooltip from '../../components/shared/Tooltip';
import {
  ecpClearText,
  ecpKeypress,
  ecpSendText,
  isDebuggerRemoteTarget,
  webEcClearText,
  webEcKeydown,
  webEcKeypress,
  webEcKeyup,
  webEcSendText,
  type RokuKey,
} from './ecp';
import { useSettingsStore } from '../../store/settings-store';
import { cn } from '../../utils';

// Consistent color scheme: cyan/gray to match toolbar
const row = 'flex justify-center gap-1.5';
const btn =
  'bg-gray-800/90 text-cyan-200 border border-gray-600 rounded-lg py-1.5 px-2.5 min-w-10 disabled:opacity-50 transition cursor-pointer active:scale-95 hover:bg-gray-700 hover:border-cyan-400/50';
const textInput =
  'bg-gray-800/90 text-cyan-200 border border-gray-600 rounded-md py-1 px-1.5 w-full focus:border-cyan-400/50 focus:outline-none';
const comboInput =
  'bg-gray-800/90 text-cyan-200 border border-gray-600 rounded-md py-1 px-1.5 flex-1 min-w-0 focus:border-cyan-400/50 focus:outline-none text-sm';

const toolbarButtonBase =
  'flex items-center justify-center w-8 h-8 p-0.5 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100';
const toolbarButtonActive = 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100';

// Icons - consistent stroke-based style
const HomeIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <polyline points="9 22 9 12 15 12 15 22" />
  </svg>
);

const BackIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </svg>
);

const AsteriskIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="4" x2="12" y2="20" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <line x1="6.34" y1="6.34" x2="17.66" y2="17.66" />
    <line x1="6.34" y1="17.66" x2="17.66" y2="6.34" />
  </svg>
);

const RewindIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <polygon points="11 19 2 12 11 5 11 19" />
    <polygon points="22 19 13 12 22 5 22 19" />
  </svg>
);

const FastForwardIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <polygon points="13 19 22 12 13 5 13 19" />
    <polygon points="2 19 11 12 2 5 2 19" />
  </svg>
);

const PlayIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <polygon points="5 3 19 12 5 21 5 3" />
  </svg>
);

const TrashIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    <line x1="10" y1="11" x2="10" y2="17" />
    <line x1="14" y1="11" x2="14" y2="17" />
  </svg>
);

/** Clear text: backspace - left arrow with line (erase character before cursor) */
const ClearTextIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 4H8l-8 8 8 8h13" />
    <line x1="10" y1="12" x2="21" y2="12" />
  </svg>
);

/** Send text: paper plane - universal send icon */
const SendTextIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 2L11 13" />
    <path d="M22 2L15 22L11 13L2 9L22 2Z" />
  </svg>
);

const RemoteIcon = () => (
  <svg className="w-full h-full min-w-5 min-h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round">
    <rect x="5" y="2" width="14" height="20" rx="2" />
    <path d="M12 6v4M10 10h4M12 10v4" />
    <circle cx="12" cy="14" r="2" />
  </svg>
);

/** Maps browser `KeyboardEvent.key` to Roku / debugger key name. */
function browserKeyToRokuKey(key: string): string | undefined {
  switch (key) {
    case 'Enter':
      return 'Select';
    case 'ArrowUp':
      return 'Up';
    case 'ArrowDown':
      return 'Down';
    case 'ArrowLeft':
      return 'Left';
    case 'ArrowRight':
      return 'Right';
    case 'Backspace':
      return 'Back';
    case 'h':
    case 'H':
      return 'Home';
    case '*':
      return 'Info';
    case 'Home':
      return 'Rev';
    case 'End':
      return 'Fwd';
    default:
      return undefined;
  }
}

const RemoteControl: FC<{ variant?: 'toolbar' }> = ({ variant = undefined }) => {
  const rokuIp = useSettingsStore((s) => s.rokuIp);
  const remoteTarget = useSettingsStore((s) => s.remoteTarget);
  const setRokuIp = useSettingsStore((s) => s.setRokuIp);
  const setRemoteTarget = useSettingsStore((s) => s.setRemoteTarget);
  const deviceList = useSettingsStore((s) => s.deviceList);
  const addDevice = useSettingsStore((s) => s.addDevice);
  const removeDevice = useSettingsStore((s) => s.removeDevice);
  const availableApps = useSettingsStore((s) => s.availableApps);
  const refreshAvailableApps = useSettingsStore((s) => s.refreshAvailableApps);
  const remotePanelPosition = useSettingsStore((s) => s.remotePanelPosition);
  const setRemotePanelPosition = useSettingsStore((s) => s.setRemotePanelPosition);
  const isCollapsed = useSettingsStore((s) => s.remotePanelCollapsed);
  const setRemotePanelCollapsed = useSettingsStore((s) => s.setRemotePanelCollapsed);
  const remoteTextHistory = useSettingsStore((s) => s.remoteTextHistory);
  const addRemoteTextToHistory = useSettingsStore((s) => s.addRemoteTextToHistory);

  const effectiveTarget = useMemo(
    () =>
      remoteTarget ?? (rokuIp && rokuIp !== 'localhost' ? { type: 'device' as const, ip: rokuIp } : null),
    [remoteTarget, rokuIp],
  );
  const disabled = !effectiveTarget;
  const [text, setText] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [newDeviceInput, setNewDeviceInput] = useState('');
  const [activeKeys, setActiveKeys] = useState<Set<string>>(new Set());
  /** Roku key names we sent `keydown` for (debugger targets only) — paired with `keyup` / blur release. */
  const keysHeldRef = useRef<Set<string>>(new Set());
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);

  const { ref: panelRef, handleRef } = useDraggable<HTMLDivElement>({
    anchorRef: buttonRef,
    savedPosition: remotePanelPosition,
    onPositionChange: (left, top) => setRemotePanelPosition({ left, top }),
    deps: [isCollapsed],
  });

  const handleSelectDevice = useCallback(
    (value: string) => {
      const trimmed = value.trim();
      if (trimmed) {
        if (deviceList.includes(trimmed)) {
          setRokuIp(trimmed);
        } else {
          addDevice(trimmed);
        }
        setDropdownOpen(false);
      }
    },
    [setRokuIp, deviceList, addDevice]
  );

  const handleAddDevice = useCallback(() => {
    const trimmed = newDeviceInput.trim();
    if (trimmed) {
      addDevice(trimmed);
      setNewDeviceInput('');
      setDropdownOpen(false);
    }
  }, [newDeviceInput, addDevice]);

  const handleRemoveDevice = useCallback(
    (deviceIp: string, e: React.MouseEvent) => {
      e.stopPropagation();
      removeDevice(deviceIp);
    },
    [removeDevice]
  );

  const handleSelectWebApp = useCallback(
    (appId: string) => {
      setRemoteTarget({ type: 'web', appId });
      setDropdownOpen(false);
    },
    [setRemoteTarget]
  );

  const handleSelectDebugApp = useCallback(
    (appId: string) => {
      setRemoteTarget({ type: 'debugApp', appId });
      setDropdownOpen(false);
    },
    [setRemoteTarget]
  );

  const releaseAllHeldKeys = useCallback(() => {
    if (isDebuggerRemoteTarget(effectiveTarget) && keysHeldRef.current.size > 0) {
      const { appId } = effectiveTarget;
      for (const k of keysHeldRef.current) {
        void webEcKeyup(appId, k);
      }
    }
    keysHeldRef.current.clear();
    setActiveKeys(new Set());
  }, [effectiveTarget]);

  const effectiveTargetRef = useRef(effectiveTarget);
  useEffect(() => {
    const prev = effectiveTargetRef.current;
    effectiveTargetRef.current = effectiveTarget;
    if (!isDebuggerRemoteTarget(prev) || keysHeldRef.current.size === 0) {
      return;
    }
    const switchedAway =
      !isDebuggerRemoteTarget(effectiveTarget) ||
      effectiveTarget.appId !== prev.appId;
    if (switchedAway) {
      for (const k of keysHeldRef.current) {
        void webEcKeyup(prev.appId, k);
      }
      keysHeldRef.current.clear();
      setActiveKeys(new Set());
    }
  }, [effectiveTarget]);

  useEffect(() => {
    if (dropdownOpen) {
      void refreshAvailableApps();
    }
  }, [dropdownOpen, refreshAvailableApps]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onClick = (e: MouseEvent) => {
      if (
        dropdownRef.current?.contains(e.target as Node) ||
        (e.target as HTMLElement).closest('[data-device-trigger]')
      ) {
        return;
      }
      setDropdownOpen(false);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [dropdownOpen]);

  const clearText = useCallback(async () => {
    if (disabled) return alert('Select a device or web app');
    const res = isDebuggerRemoteTarget(effectiveTarget)
      ? await webEcClearText(effectiveTarget.appId)
      : effectiveTarget?.type === 'device'
        ? await ecpClearText(effectiveTarget.ip)
        : { ok: false };
    if (!res.ok) console.warn('ECP clear text error', res.status);
    setText('');
  }, [disabled, effectiveTarget]);

  const flashKey = useCallback((key: string, ms = 160) => {
    setActiveKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setTimeout(() => {
      setActiveKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }, ms);
  }, []);

  const notifyKeyActive = useCallback((key: string, active: boolean) => {
    setActiveKeys((prev) => {
      const next = new Set(prev);
      if (active) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const sendText = useCallback(async () => {
    if (disabled) return alert('Select a device or web app');
    if (!text) return alert('Provide text to send');
    const res = isDebuggerRemoteTarget(effectiveTarget)
      ? await webEcSendText(effectiveTarget.appId, text)
      : effectiveTarget?.type === 'device'
        ? await ecpSendText(effectiveTarget.ip, text)
        : { ok: false };
    if (!res.ok) console.warn('ECP text error', res.status);
    else addRemoteTextToHistory(text);
  }, [disabled, effectiveTarget, text, addRemoteTextToHistory]);

  useEffect(() => {
    if (isCollapsed || disabled) {
      releaseAllHeldKeys();
    }
  }, [isCollapsed, disabled, releaseAllHeldKeys]);

  useEffect(() => {
    const onWinBlur = () => releaseAllHeldKeys();
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        releaseAllHeldKeys();
      }
    };
    window.addEventListener('blur', onWinBlur);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', onWinBlur);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [releaseAllHeldKeys]);

  useEffect(() => {
    if (isCollapsed || disabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        target?.getAttribute('contenteditable') === 'true' ||
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (target?.isContentEditable ?? false);

      // Text input: Escape = clear (or unfocus if empty), Enter = send
      if (target === textInputRef.current) {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (!text.trim()) {
            textInputRef.current?.blur();
          } else {
            clearText();
          }
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          void sendText();
          return;
        }
        return; // other keys: normal typing
      }

      if (isEditable) return;

      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        textInputRef.current?.focus();
        return;
      }

      const rokuKey = browserKeyToRokuKey(e.key);
      if (!rokuKey) {
        return;
      }

      e.preventDefault();

      if (isDebuggerRemoteTarget(effectiveTarget)) {
        if (e.repeat) {
          return;
        }
        if (keysHeldRef.current.has(rokuKey)) {
          return;
        }
        keysHeldRef.current.add(rokuKey);
        void webEcKeydown(effectiveTarget.appId, rokuKey);
        flashKey(rokuKey);
        return;
      }

      if (effectiveTarget?.type === 'device') {
        void ecpKeypress(effectiveTarget.ip, rokuKey);
        flashKey(rokuKey);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        target?.getAttribute('contenteditable') === 'true' ||
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (target?.isContentEditable ?? false);
      if (isEditable && target !== textInputRef.current) return;
      if (target === textInputRef.current) return;

      const rokuKey = browserKeyToRokuKey(e.key);
      if (!rokuKey || !isDebuggerRemoteTarget(effectiveTarget)) {
        return;
      }
      if (!keysHeldRef.current.has(rokuKey)) {
        return;
      }
      keysHeldRef.current.delete(rokuKey);
      void webEcKeyup(effectiveTarget.appId, rokuKey);
      setActiveKeys((prev) => {
        const next = new Set(prev);
        next.delete(rokuKey);
        return next;
      });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [effectiveTarget, isCollapsed, disabled, flashKey, clearText, sendText, text]);

  const isToolbar = variant === 'toolbar';

  return (
    <div className="relative flex items-center">
      <Tooltip content={isCollapsed ? 'Open Device Remote (r)' : 'Close Device Remote (r)'} className="w-fit" delay={400}>
        <button
          ref={buttonRef}
          onClick={() => setRemotePanelCollapsed(!isCollapsed)}
          aria-label="Device Remote"
          className={cn(
            isToolbar ? toolbarButtonBase : 'flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/50 text-cyan-200 border border-cyan-400/50 hover:bg-cyan-500/15 hover:border-cyan-400/70 hover:text-cyan-100',
            isToolbar && !isCollapsed && toolbarButtonActive
          )}
        >
          <RemoteIcon />
        </button>
      </Tooltip>

      {!isCollapsed && (
        <div
          ref={(el) => {
            (panelRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
            (handleRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
          }}
          className="w-[230px] bg-gray-800/95 text-cyan-200 border border-gray-600 rounded-lg shadow-[0_6px_18px_rgba(0,0,0,0.4)] p-2 fixed z-[9999] cursor-grab active:cursor-grabbing select-none touch-none [&_button]:cursor-pointer [&_input]:cursor-text"
        >
          <div className="flex items-center gap-2 py-1 px-1.5 border-b border-gray-600">
            <div className="relative flex-1 min-w-0" ref={dropdownRef}>
              <Tooltip content="Select device or web app" className="w-fit" delay={400}>
                <button
                  data-device-trigger
                  type="button"
                  onClick={() => setDropdownOpen((v) => !v)}
                  className={cn(
                    'w-full flex items-center justify-between gap-2 rounded-md py-1 px-2 text-left text-sm text-cyan-200 border border-gray-600 bg-gray-800/90 hover:bg-gray-700/80 hover:border-cyan-400/50 focus:outline-none focus:border-cyan-400/50',
                    dropdownOpen && 'border-cyan-400/50 bg-gray-700/80'
                  )}
                >
                  <span className="truncate">
                    {effectiveTarget?.type === 'device'
                      ? effectiveTarget.ip
                      : effectiveTarget?.type === 'web'
                        ? `[WEB] ${availableApps.find((a) => a.appId === effectiveTarget.appId)?.metadata?.name ?? effectiveTarget.appId}`
                        : effectiveTarget?.type === 'debugApp'
                          ? `[ROKU DBG] ${availableApps.find((a) => a.appId === effectiveTarget.appId)?.metadata?.name ?? effectiveTarget.appId}`
                          : 'Select device or app...'}
                  </span>
                  <svg
                    width={12}
                    height={12}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={0.75}
                    className={cn('shrink-0 transition-transform', dropdownOpen && 'rotate-180')}
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
              </Tooltip>

              {dropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 z-10 rounded-md border border-gray-600 bg-gray-800 shadow-lg overflow-hidden">
                  <div className="max-h-48 overflow-y-auto py-1">
                    {deviceList.length > 0 && (
                      <>
                        <div className="px-3 py-1 text-xs text-gray-500 font-medium">Devices</div>
                        {deviceList.map((d) => (
                          <div
                            key={`device-${d}`}
                            className={cn(
                              'flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-gray-700/80 text-sm',
                              effectiveTarget?.type === 'device' && effectiveTarget.ip === d && 'bg-cyan-500/20 text-cyan-100'
                            )}
                            onClick={() => handleSelectDevice(d)}
                          >
                            <span className="flex-1 truncate">{d}</span>
                            <Tooltip content={`Remove ${d}`} className="w-fit" delay={400}>
                              <button
                                type="button"
                                onClick={(e) => handleRemoveDevice(d, e)}
                                className="p-1 rounded hover:bg-gray-600/80 text-gray-400 hover:text-cyan-200"
                              >
                                <TrashIcon />
                              </button>
                            </Tooltip>
                          </div>
                        ))}
                      </>
                    )}
                    {(availableApps.filter((a) => a.appType === 'web' && a.connected)).length > 0 && (
                      <>
                        <div className="px-3 py-1 text-xs text-gray-500 font-medium">Web Apps</div>
                        {availableApps
                          .filter((a) => a.appType === 'web' && a.connected)
                          .map((app) => (
                            <div
                              key={`web-${app.appId}`}
                              className={cn(
                                'flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-gray-700/80 text-sm',
                                effectiveTarget?.type === 'web' && effectiveTarget.appId === app.appId && 'bg-cyan-500/20 text-cyan-100'
                              )}
                              onClick={() => handleSelectWebApp(app.appId)}
                            >
                              <span className="flex-1 truncate">[WEB] {app.metadata?.name ?? app.appId}</span>
                            </div>
                          ))}
                      </>
                    )}
                    {(availableApps.filter((a) => a.appType === 'device' && a.connected)).length > 0 && (
                      <>
                        <div className="px-3 py-1 text-xs text-gray-500 font-medium">Roku (debugger)</div>
                        {availableApps
                          .filter((a) => a.appType === 'device' && a.connected)
                          .map((app) => (
                            <div
                              key={`dbg-${app.appId}`}
                              className={cn(
                                'flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-gray-700/80 text-sm',
                                effectiveTarget?.type === 'debugApp' && effectiveTarget.appId === app.appId && 'bg-cyan-500/20 text-cyan-100'
                              )}
                              onClick={() => handleSelectDebugApp(app.appId)}
                            >
                              <span className="flex-1 truncate">[ROKU DBG] {app.metadata?.name ?? app.appId}</span>
                            </div>
                          ))}
                      </>
                    )}
                    {deviceList.length === 0 &&
                      (availableApps.filter((a) => a.appType === 'web' && a.connected)).length === 0 &&
                      (availableApps.filter((a) => a.appType === 'device' && a.connected)).length === 0 && (
                        <div className="px-3 py-2 text-xs text-gray-400">No devices or web apps</div>
                      )}
                  </div>
                  <div className="border-t border-gray-600 p-2 flex gap-1.5">
                    <input
                      value={newDeviceInput}
                      onChange={(e) => setNewDeviceInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddDevice()}
                      placeholder="Roku IP address"
                      className={cn(comboInput, 'flex-1')}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <Tooltip content="Add device to list" className="w-fit" delay={400}>
                      <button
                        type="button"
                        onClick={handleAddDevice}
                        disabled={!newDeviceInput.trim()}
                        className="px-2 py-1 rounded bg-cyan-600/80 hover:bg-cyan-500/80 disabled:opacity-50 text-sm"
                      >
                        Add
                      </button>
                    </Tooltip>
                  </div>
                </div>
              )}
            </div>
            <Tooltip content="Minimize" className="w-fit" delay={400}>
              <button onClick={() => setRemotePanelCollapsed(true)} className="p-1 rounded hover:bg-gray-700/80 text-cyan-200/80 hover:text-cyan-200 shrink-0">
                —
              </button>
            </Tooltip>
          </div>

          {disabled && (
            <div className="text-amber-300 text-xs mt-1.5 opacity-90">
              Remote disabled: Select a device or web app above.
            </div>
          )}

          <div className={cn('grid gap-1.5 mt-2', disabled && 'opacity-60')}>
            <div className={row}>
              <RemoteButton
                tapKey="Home"
                disabled={disabled}
                isActive={activeKeys.has('Home')}
                tooltip="Home (h)"
                notifyKeyActive={notifyKeyActive}
              >
                <HomeIcon />
              </RemoteButton>
              <RemoteButton
                tapKey="Back"
                disabled={disabled}
                isActive={activeKeys.has('Back')}
                tooltip="Back (Backspace)"
                notifyKeyActive={notifyKeyActive}
              >
                <BackIcon />
              </RemoteButton>
              <RemoteButton
                tapKey="Info"
                disabled={disabled}
                isActive={activeKeys.has('Info')}
                tooltip="Info (*)"
                notifyKeyActive={notifyKeyActive}
              >
                <AsteriskIcon />
              </RemoteButton>
            </div>

            <div className="flex justify-center">
              <RemoteButton tapKey="Up" disabled={disabled} isActive={activeKeys.has('Up')} tooltip="Up (↑)" notifyKeyActive={notifyKeyActive}>
                ▲
              </RemoteButton>
            </div>
            <div className={row}>
              <RemoteButton tapKey="Left" disabled={disabled} isActive={activeKeys.has('Left')} tooltip="Left (←)" notifyKeyActive={notifyKeyActive}>
                ◀
              </RemoteButton>
              <RemoteButton
                tapKey="Select"
                disabled={disabled}
                isActive={activeKeys.has('Select')}
                tooltip="Select / OK (Enter)"
                notifyKeyActive={notifyKeyActive}
              >
                OK
              </RemoteButton>
              <RemoteButton tapKey="Right" disabled={disabled} isActive={activeKeys.has('Right')} tooltip="Right (→)" notifyKeyActive={notifyKeyActive}>
                ▶
              </RemoteButton>
            </div>
            <div className="flex justify-center">
              <RemoteButton tapKey="Down" disabled={disabled} isActive={activeKeys.has('Down')} tooltip="Down (↓)" notifyKeyActive={notifyKeyActive}>
                ▼
              </RemoteButton>
            </div>

            <div className={row}>
              <RemoteButton tapKey="Rev" disabled={disabled} isActive={activeKeys.has('Rev')} tooltip="Rewind (Home)" notifyKeyActive={notifyKeyActive}>
                <RewindIcon />
              </RemoteButton>
              <RemoteButton tapKey="Play" disabled={disabled} isActive={activeKeys.has('Play')} tooltip="Play / Pause" notifyKeyActive={notifyKeyActive}>
                <PlayIcon />
              </RemoteButton>
              <RemoteButton tapKey="Fwd" disabled={disabled} isActive={activeKeys.has('Fwd')} tooltip="Fast forward (End)" notifyKeyActive={notifyKeyActive}>
                <FastForwardIcon />
              </RemoteButton>
            </div>

            <div className="grid [grid-template-columns:1fr_auto_auto] gap-1.5">
              <div className="relative min-w-0">
                <input
                  ref={textInputRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="text (t to focus, Esc clear, Enter send)"
                  data-remote-text-input
                  list="remote-text-history"
                  className={textInput}
                  disabled={disabled}
                />
                <datalist id="remote-text-history">
                  {remoteTextHistory.map((v, i) => (
                    <option key={`${i}-${v}`} value={v} />
                  ))}
                </datalist>
              </div>
              <Tooltip content="Clear text (Esc)" className="w-fit" delay={400}>
                <button className={cn(btn, 'flex items-center justify-center')} onClick={clearText} disabled={disabled}>
                  <ClearTextIcon />
                </button>
              </Tooltip>
              <Tooltip content="Send text (Enter)" className="w-fit" delay={400}>
                <button className={cn(btn, 'flex items-center justify-center')} onClick={sendText} disabled={disabled}>
                  <SendTextIcon />
                </button>
              </Tooltip>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};

function RemoteButton({
  children,
  tapKey,
  disabled,
  isActive,
  tooltip,
  notifyKeyActive,
}: {
  children: React.ReactNode;
  tapKey: RokuKey | string;
  disabled?: boolean;
  isActive?: boolean;
  tooltip?: string;
  notifyKeyActive: (key: string, active: boolean) => void;
}) {
  const remoteTarget = useSettingsStore((s) => s.remoteTarget);
  const rokuIp = useSettingsStore((s) => s.rokuIp);
  const effectiveTarget = useMemo(
    () => remoteTarget ?? (rokuIp && rokuIp !== 'localhost' ? { type: 'device' as const, ip: rokuIp } : null),
    [remoteTarget, rokuIp]
  );

  const pointerUsedRef = useRef(false);
  const holdActiveRef = useRef(false);

  const canHold = isDebuggerRemoteTarget(effectiveTarget);

  const sendDiscreteTap = useCallback(async () => {
    if (disabled) return alert('Select a device or web app');
    const res = isDebuggerRemoteTarget(effectiveTarget)
      ? await webEcKeypress(effectiveTarget.appId, tapKey)
      : effectiveTarget?.type === 'device'
        ? await ecpKeypress(effectiveTarget.ip, tapKey)
        : { ok: false };
    if (!res.ok) console.warn('Remote key error', tapKey, res.status);
  }, [disabled, effectiveTarget, tapKey]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (disabled || !canHold || !isDebuggerRemoteTarget(effectiveTarget)) return;
      e.preventDefault();
      pointerUsedRef.current = true;
      holdActiveRef.current = true;
      notifyKeyActive(tapKey, true);
      void webEcKeydown(effectiveTarget.appId, tapKey);
    },
    [disabled, canHold, effectiveTarget, tapKey, notifyKeyActive]
  );

  const releaseHold = useCallback(() => {
    if (!holdActiveRef.current || !isDebuggerRemoteTarget(effectiveTarget)) {
      holdActiveRef.current = false;
      return;
    }
    holdActiveRef.current = false;
    notifyKeyActive(tapKey, false);
    void webEcKeyup(effectiveTarget.appId, tapKey);
  }, [effectiveTarget, tapKey, notifyKeyActive]);

  const onPointerUp = useCallback(() => {
    releaseHold();
  }, [releaseHold]);

  const onPointerCancel = useCallback(() => {
    releaseHold();
  }, [releaseHold]);

  const onPointerLeave = useCallback(() => {
    if (holdActiveRef.current) {
      releaseHold();
    }
  }, [releaseHold]);

  const onClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      if (pointerUsedRef.current) {
        pointerUsedRef.current = false;
        e.preventDefault();
        return;
      }
      void sendDiscreteTap();
    },
    [sendDiscreteTap]
  );

  const button = (
    <button
      type="button"
      aria-label={tooltip ?? String(tapKey)}
      className={cn(
        btn,
        'flex items-center justify-center touch-manipulation',
        isActive && 'bg-cyan-500/20 ring-1 ring-cyan-400/60 scale-[0.98]'
      )}
      disabled={disabled}
      onClick={canHold ? onClick : () => void sendDiscreteTap()}
      onPointerDown={canHold ? onPointerDown : undefined}
      onPointerUp={canHold ? onPointerUp : undefined}
      onPointerCancel={canHold ? onPointerCancel : undefined}
      onPointerLeave={canHold ? onPointerLeave : undefined}
    >
      {children}
    </button>
  );

  return tooltip ? (
    <Tooltip content={tooltip} className="w-fit" delay={400}>
      {button}
    </Tooltip>
  ) : (
    button
  );
}

export default RemoteControl;
