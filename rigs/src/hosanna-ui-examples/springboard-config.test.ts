import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

interface SpringboardButtonStyle {
  backgroundUri?: string;
  titleFontKey: string;
}

interface RigAppConfig {
  controls: {
    Button: {
      springboard: {
        normal: SpringboardButtonStyle;
        focused: SpringboardButtonStyle;
        selected: SpringboardButtonStyle;
      };
    };
  };
}

describe('rig springboard config', () => {
  it('defines its dedicated button style and packages the referenced background', () => {
    const config = JSON.parse(readFileSync(resolve('assets/meta/app.config.json'), 'utf8')) as RigAppConfig;
    const springboard = config.controls.Button.springboard;

    expect(springboard.normal.backgroundUri).toBe('pkg:/assets/images/controls/button-details-fhd.9.png');
    expect(springboard.normal.titleFontKey).toBe('~theme.fonts.text-bold-20');
    expect(springboard.focused.titleFontKey).toBe('~theme.fonts.text-bold-20');
    expect(springboard.selected.titleFontKey).toBe('~theme.fonts.text-bold-20');
    expect(existsSync(resolve('assets/images/controls/button-details-fhd.9.png'))).toBe(true);
  });
});
