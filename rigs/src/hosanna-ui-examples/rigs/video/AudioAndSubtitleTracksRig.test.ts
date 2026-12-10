import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('AudioAndSubtitleTracksRig caption proof', () => {
  const source = readFileSync(
    resolve('src/hosanna-ui-examples/rigs/video/AudioAndSubtitleTracksRig.ts'),
    'utf8',
  );

  it('starts on a captioned HLS stream in System caption mode', () => {
    expect(source).toContain('@state globalCaptionMode = VideoCaptionMode.System;');
    expect(source).toContain('@state useDashStream = false;');
    expect(source).toContain('img_bipbop_adv_example_fmp4/master.m3u8');
  });
});
