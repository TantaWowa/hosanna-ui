import { remote } from './logging';
import type { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';

let scrollJankTimer: ISGROTimespan | undefined;

export function scrollJankNow(): number {
  return getScrollJankTimeMs();
}

export function scrollJankDuration(startMs: number): number {
  return getScrollJankTimeMs() - startMs;
}

export function scrollJankLog(event: string, details = ''): void {
  console.info(`[SCROLL-JANK] ${event}${details ? ` ${details}` : ''}`);
  try {
    remote.log({
      level: 'debug',
      message: `[SCROLL-JANK] ${event}`,
      data: {
        source: 'scroll-jank',
        event,
        details,
      },
    });
  } catch (_e) {
    // Console telemetry must not break rendering if the remote logger rejects a payload.
  }
}

export function scrollJankChildCount(node: { getChildCount?: () => number } | undefined | null): number {
  try {
    return node?.getChildCount?.() ?? -1;
  } catch (_e) {
    return -1;
  }
}

export function scrollJankNodeId(node: { id?: string } | undefined | null): string {
  return node?.id ?? '';
}

function getScrollJankTimeMs(): number {
  if (__ROKU__) {
    if (!scrollJankTimer) {
      scrollJankTimer = CreateObject<ISGROTimespan>('roTimespan');
      scrollJankTimer.Mark();
    }
    return scrollJankTimer.TotalMilliseconds();
  }
  return Date.now();
}
