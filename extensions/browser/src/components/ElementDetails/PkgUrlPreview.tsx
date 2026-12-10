import { useState, useRef, useEffect, useMemo, type FC, type ReactNode } from 'react';
import { pkgToAssetUrl } from '../../utils/pkgUrlUtils';
import Tooltip from '../shared/Tooltip';

type PkgUrlPreviewProps = {
  pkgPath: string;
  baseOrigin: string | null;
  children: ReactNode;
  className?: string;
};

/**
 * Wraps children and shows an image preview on hover when the value is a pkg:/ path.
 * Base origin is the inspected Vite tab, or the configured Hosanna Vite HTTP port (default 5170), not the debugger WebSocket port.
 */
const PkgUrlPreview: FC<PkgUrlPreviewProps> = ({
  pkgPath,
  baseOrigin,
  children,
  className,
}) => {
  const urls = baseOrigin && pkgPath ? pkgToAssetUrl(pkgPath, baseOrigin) : [];
  const canPreview = !!(baseOrigin && urls.length > 0);

  if (!canPreview) {
    return (
      <Tooltip
        className={className}
        maxCh={64}
        content={
          <span className="block text-left">
            <span className="break-all">{pkgPath}</span>
            <span className="block mt-1.5 text-gray-400 text-xs font-normal">
              No base URL for assets. Inspect a tab running the Hosanna Vite app, or set VITE_HOSANNA_VITE_PORT
              if your dev server is not on the default port.
            </span>
          </span>
        }
      >
        <span className="block w-full min-w-0">{children}</span>
      </Tooltip>
    );
  }

  return (
    <PkgUrlPreviewLoaded pkgPath={pkgPath} baseOrigin={baseOrigin} className={className}>
      {children}
    </PkgUrlPreviewLoaded>
  );
};

type PkgUrlPreviewLoadedProps = {
  pkgPath: string;
  baseOrigin: string;
  children: ReactNode;
  className?: string;
};

const PkgUrlPreviewLoaded: FC<PkgUrlPreviewLoadedProps> = ({
  pkgPath,
  baseOrigin,
  children,
  className,
}) => {
  const urls = useMemo(() => pkgToAssetUrl(pkgPath, baseOrigin), [pkgPath, baseOrigin]);
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const triggerRef = useRef<HTMLSpanElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  const show = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setVisible(true);
    }, 400);
  };

  const hide = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    setVisible(false);
    setStatus('idle');
    setResolvedUrl(null);
  };

  useEffect(() => {
    if (!visible || urls.length === 0) return;

    let urlIndex = 0;
    const tryLoad = () => {
      if (urlIndex >= urls.length) {
        if (typeof import.meta !== 'undefined' && import.meta.env?.DEV) {
          console.debug('[PkgUrlPreview] all image candidates failed', { pkgPath, baseOrigin, urls });
        }
        setStatus('error');
        return;
      }
      const url = urls[urlIndex];
      setStatus('loading');
      setResolvedUrl(url);
      const img = new Image();
      img.onload = () => {
        setStatus('loaded');
      };
      img.onerror = () => {
        if (typeof import.meta !== 'undefined' && import.meta.env?.DEV) {
          console.debug('[PkgUrlPreview] image load failed, trying next candidate', {
            url,
            pkgPath,
            baseOrigin,
            candidateIndex: urlIndex,
            totalCandidates: urls.length,
          });
        }
        urlIndex++;
        tryLoad();
      };
      img.src = url;
    };
    tryLoad();
  }, [visible, pkgPath, baseOrigin, urls]);

  useEffect(() => {
    if (!visible || !triggerRef.current || !previewRef.current) return;

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const previewRect = previewRef.current.getBoundingClientRect();
    const gap = 8;

    let top = triggerRect.top - previewRect.height - gap;
    if (top < 0) top = triggerRect.bottom + gap;

    const left = Math.min(
      Math.max(8, triggerRect.left + triggerRect.width / 2 - previewRect.width / 2),
      window.innerWidth - previewRect.width - 8
    );

    setCoords({ top, left });
  }, [visible, status]);

  return (
    <span
      ref={triggerRef}
      className={className}
      onMouseEnter={show}
      onMouseLeave={hide}
    >
      {children}
      {visible && (
        <div
          ref={previewRef}
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            zIndex: 9999,
          }}
          className="px-2 py-2 text-sm text-white bg-gray-800 border border-gray-700 rounded-md shadow-2xl pointer-events-none"
        >
          {status === 'loading' && (
            <div className="w-24 h-24 flex items-center justify-center text-gray-500">Loading…</div>
          )}
          {status === 'loaded' && resolvedUrl && (
            <img
              src={resolvedUrl}
              alt=""
              className="max-w-48 max-h-48 object-contain rounded"
            />
          )}
          {status === 'error' && (
            <div className="text-gray-400 text-xs max-w-[min(90vw,28rem)]">
              <div className="mb-1">Preview unavailable (no image responded at any candidate URL)</div>
              <ul className="mt-1 space-y-1 text-gray-500 list-disc list-inside">
                {urls.map((u) => (
                  <li key={u} className="break-all">
                    {u}
                  </li>
                ))}
              </ul>
              <div className="mt-1.5 text-gray-500 text-[11px]">
                Source: <span className="break-all font-mono">{pkgPath}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </span>
  );
};

export default PkgUrlPreview;
