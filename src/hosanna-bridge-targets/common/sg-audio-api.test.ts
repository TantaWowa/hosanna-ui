import { AudioControl, AudioState, type ISGNAudio } from './sg-api';
import { describe, expect, it } from 'vitest';

describe('ISGNAudio public contract', () => {
  it('uses Roku-compatible audio control and state strings', () => {
    const node = {
      control: AudioControl.Play,
      state: AudioState.Playing,
      contentIsPlaylist: true,
      loop: true,
      position: 4,
      duration: 12,
    } satisfies Pick<ISGNAudio, 'control' | 'state' | 'contentIsPlaylist' | 'loop' | 'position' | 'duration'>;

    expect(node.control).toBe('play');
    expect(node.state).toBe('playing');
  });
});
