 
import { describe, it, expect } from 'vitest';
import { getEffectiveWatchHidsForTracing, buildTracingWatchHids } from './ScreenRecorder';

describe('getEffectiveWatchHidsForTracing', () => {
  it('returns trimmed unique hids when user provides watch list', () => {
    expect(getEffectiveWatchHidsForTracing([' 506 ', '506', '42'], '')).toEqual(['506', '42']);
  });

  it('uses focused view hid when watch list is empty', () => {
    expect(getEffectiveWatchHidsForTracing([], '999')).toEqual(['999']);
  });

  it('returns empty when no explicit hids and no focus hid', () => {
    expect(getEffectiveWatchHidsForTracing([], '')).toEqual([]);
  });
});

describe('buildTracingWatchHids', () => {
  it('accumulates focus hids across steps when watch list is empty', () => {
    const a = buildTracingWatchHids([], '10', []);
    expect(a.hids).toEqual(['10']);
    const b = buildTracingWatchHids([], '20', a.nextSession);
    expect(b.hids).toEqual(['10', '20']);
    const c = buildTracingWatchHids([], '10', b.nextSession);
    expect(c.hids).toEqual(['10', '20']);
  });

  it('does not mutate session when explicit watch list is set', () => {
    const first = buildTracingWatchHids(['1', '2'], '99', ['10', '20']);
    expect(first.hids).toEqual(['1', '2']);
    expect(first.nextSession).toEqual(['10', '20']);
  });
});
