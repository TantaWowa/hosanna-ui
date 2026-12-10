import { describe, expect, it } from 'vitest';
import { parseWebVtt, parseWebVttTimestamp, WebVttTimeline } from './WebVtt';

describe('WebVTT sidecar parser', () => {
  it('parses identifiers, multiline cues, hours, and cue settings', () => {
    const cues = parseWebVtt(`WEBVTT\n\nintro\n00:00:01.000 --> 00:00:03.500 align:center\nHello\nworld\n\n01:02:03.004 --> 01:02:04.000\nLater`);
    expect(cues).toEqual([
      { id: 'intro', start: 1, end: 3.5, settings: 'align:center', text: 'Hello\nworld' },
      { id: undefined, start: 3723.004, end: 3724, settings: undefined, text: 'Later' },
    ]);
  });

  it('uses inclusive starts, exclusive ends, and returns overlapping cues', () => {
    const timeline = new WebVttTimeline(parseWebVtt(`WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nA\n\n00:00:02.000 --> 00:00:04.000\nB`));
    expect(timeline.getActiveCues(1).map((cue) => cue.text)).toEqual(['A']);
    expect(timeline.getActiveCues(2.5).map((cue) => cue.text)).toEqual(['A', 'B']);
    expect(timeline.getActiveCues(3).map((cue) => cue.text)).toEqual(['B']);
  });

  it('rejects malformed timestamps and non-positive cue ranges', () => {
    expect(parseWebVttTimestamp('00:60:00.000')).toBeUndefined();
    expect(parseWebVtt('WEBVTT\n\n00:00:03.000 --> 00:00:02.000\ninvalid')).toEqual([]);
  });
});
