export function formatPlaybackTime(seconds: number): string {
  let total = 0;
  if (Number.isFinite(seconds)) total = Math.max(0, Math.floor(seconds));
  const remainder = total % 60;
  let padding = '';
  if (remainder < 10) padding = '0';
  return `${Math.floor(total / 60)}:${padding}${remainder}`;
}

export function getSeekPosition(position: number, duration: number, offset: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  let current = 0;
  if (Number.isFinite(position)) current = position;
  return Math.max(0, Math.min(duration, current + offset));
}

export function getPlaybackAction(state: string): 'pause' | 'resume' | 'replay' {
  if (state === 'playing' || state === 'buffering') return 'pause';
  if (state === 'paused') return 'resume';
  return 'replay';
}

export function getPlaybackLabel(state: string): string {
  if (state === 'error') return 'Playback unavailable — choose Replay to try again';
  if (state === 'finished') return 'Preview finished';
  if (state === 'paused') return 'Paused';
  if (state === 'playing') return 'Playing';
  return 'Loading preview';
}
