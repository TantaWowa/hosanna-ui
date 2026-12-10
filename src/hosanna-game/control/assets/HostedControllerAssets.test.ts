import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function asset(name: string): string {
  return readFileSync(path.join(process.cwd(), 'src/hosanna-game/control/assets', name), 'utf8');
}

describe('hosted paired-controller assets', () => {
  it('contains Dungeon and Outrun touch layouts with live state targets', () => {
    const html = asset('controller.html');

    expect(html).toContain('class="gauntlet-hud themed-hud"');
    expect(html).toContain('data-hs2d-state="heroName"');
    expect(html).toContain('data-hs2d-state="health"');
    expect(html).toContain('data-hs2d-state="speed"');
    expect(html).toContain('data-button="attack"');
    expect(html).toContain('data-button="left"');
    expect(html).toContain('data-button="up"');
  });

  it('applies themes and blocks browser gestures that interfere with play', () => {
    const css = asset('controller.css');
    const script = asset('controller.js');

    expect(css).toContain('.controller-gauntlet .gauntlet-actions');
    expect(css).toContain('.controller-outrun .outrun-actions');
    expect(css).toContain('-webkit-user-select: none');
    expect(script).toContain('applyControllerTheme(presentation.id)');
    expect(script).toContain('resetPresentation()');
    expect(script).toContain('data.clearPresentation');
    expect(script).toContain("button.textContent = defaultButtonLabels[control]");
    expect(script).toContain('data-hs2d-state');
    expect(script).toContain("'dblclick', 'contextmenu', 'dragstart', 'selectstart', 'gesturestart'");
    expect(script).toContain('setPointerCapture');
  });
});
