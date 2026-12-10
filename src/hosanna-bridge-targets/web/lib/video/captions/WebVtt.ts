export interface WebVttCue {
  id?: string;
  start: number;
  end: number;
  text: string;
  settings?: string;
}

export function parseWebVtt(source: string): WebVttCue[] {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: WebVttCue[] = [];
  for (const rawBlock of blocks) {
    const lines = rawBlock.split('\n').map((line) => line.trimEnd());
    if (lines.length === 0 || /^WEBVTT(?:\s|$)/.test(lines[0]) || /^(NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])) continue;
    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex < 0) continue;
    const timing = /^\s*(\S+)\s+-->\s+(\S+)(?:\s+(.*))?$/.exec(lines[timingIndex]);
    if (!timing) continue;
    const start = parseWebVttTimestamp(timing[1]);
    const end = parseWebVttTimestamp(timing[2]);
    if (start === undefined || end === undefined || end <= start) continue;
    cues.push({
      id: timingIndex > 0 ? lines.slice(0, timingIndex).join('\n').trim() || undefined : undefined,
      start,
      end,
      settings: timing[3]?.trim() || undefined,
      text: lines.slice(timingIndex + 1).join('\n').trim(),
    });
  }
  return cues.sort((left, right) => left.start - right.start || left.end - right.end);
}

export function parseWebVttTimestamp(value: string): number | undefined {
  const match = /^(?:(\d{1,}):)?(\d{2}):(\d{2})[.,](\d{3})$/.exec(value.trim());
  if (!match) return undefined;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const milliseconds = Number(match[4]);
  if (minutes > 59 || seconds > 59) return undefined;
  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

export class WebVttTimeline {
  private readonly active: WebVttCue[] = [];
  private readonly prefixMaxEnd: number[];

  constructor(readonly cues: readonly WebVttCue[]) {
    let maximum = -Infinity;
    this.prefixMaxEnd = cues.map((cue) => {
      maximum = Math.max(maximum, cue.end);
      return maximum;
    });
  }

  getActiveCues(position: number): readonly WebVttCue[] {
    this.active.length = 0;
    let low = 0;
    let high = this.cues.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (this.cues[middle].start <= position) low = middle + 1;
      else high = middle;
    }
    const upperBound = low;
    low = 0;
    high = upperBound;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (this.prefixMaxEnd[middle] <= position) low = middle + 1;
      else high = middle;
    }
    for (let index = low; index < upperBound; index++) {
      const cue = this.cues[index];
      if (position >= cue.start && position < cue.end) this.active.push(cue);
    }
    return this.active;
  }
}
