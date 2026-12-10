import { useState, useEffect, useCallback } from 'react';

/**
 * Gets the origin (base URL) of the inspected tab.
 * Only works in a DevTools extension context when DevTools is attached to a page.
 * For web Hosanna apps, this is typically the app URL (e.g. http://localhost:9282).
 * Re-reads when the inspected tab navigates so the origin stays in sync.
 */
export function useInspectedTabUrl(): string | null {
  const [origin, setOrigin] = useState<string | null>(null);

  const readOrigin = useCallback(() => {
    if (typeof chrome === 'undefined') {
      return;
    }
    if (!chrome?.devtools?.inspectedWindow) {
      return;
    }

    chrome.devtools!.inspectedWindow!.eval(
      'window.location.origin',
      (result: unknown, exceptionInfo?: { isException?: boolean }) => {
        if (exceptionInfo?.isException) {
          return;
        }
        if (typeof result === 'string' && result) {
          setOrigin(result);
        } else {
          setOrigin(null);
        }
      }
    );
  }, []);

  useEffect(() => {
    readOrigin();

    const onNavigated = chrome?.devtools?.network?.onNavigated;
    if (onNavigated?.addListener) {
      onNavigated.addListener(readOrigin);
      return () => onNavigated.removeListener(readOrigin);
    }
    return undefined;
  }, [readOrigin]);

  return origin;
}
