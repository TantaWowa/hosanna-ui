import { describe, expect, it } from 'vitest';
import { formatPlaybackTime, getPlaybackAction, getSeekPosition } from './playback';

describe('playback controls', () => {
  it('bounds remote seeking to the available duration', () => {
    expect(getSeekPosition(20, 52, 10)).toBe(30);
    expect(getSeekPosition(3, 52, -10)).toBe(0);
    expect(getSeekPosition(50, 52, 10)).toBe(52);
    expect(getSeekPosition(20, 0, 10)).toBe(0);
  });

  it('offers pause, resume and retry for the actual playback state', () => {
    expect(getPlaybackAction('playing')).toBe('pause');
    expect(getPlaybackAction('paused')).toBe('resume');
    expect(getPlaybackAction('finished')).toBe('replay');
    expect(getPlaybackAction('error')).toBe('replay');
  });

  it('formats elapsed time including loading and invalid metadata', () => {
    expect(formatPlaybackTime(72.9)).toBe('1:12');
    expect(formatPlaybackTime(-1)).toBe('0:00');
    expect(formatPlaybackTime(Number.NaN)).toBe('0:00');
  });
});
