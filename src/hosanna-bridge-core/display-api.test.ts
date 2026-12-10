import { describe, expect, it } from 'vitest';
import { copyDisplayEnvironment, equalDisplayLayouts, type HosannaDisplayEnvironment } from './display-api';

function display(): HosannaDisplayEnvironment {
  return {
    displayId: 'inner', horizontalSizeClass: 'regular', verticalSizeClass: 'compact',
    reservedRegions: [{ id: 'fold', kind: 'division', active: true,
      frame: { x: 433, y: 0, width: 24, height: 626 } }],
    hinge: { status: 'partially-open', angle: 90 },
  };
}

describe('display setup equality', () => {
  it('ignores host region ordering while checking every region property', () => {
    const first = display();
    first.reservedRegions.push({ id: 'camera', kind: 'occlusion', active: true,
      frame: { x: 800, y: 0, width: 30, height: 30 } });
    const second = copyDisplayEnvironment(first)!;
    second.reservedRegions.reverse();
    expect(equalDisplayLayouts(first, second)).toBe(true);
    second.reservedRegions[0].active = false;
    expect(equalDisplayLayouts(first, second)).toBe(false);
    second.reservedRegions[0].active = true;
    second.reservedRegions[0].id = 'different-camera';
    expect(equalDisplayLayouts(first, second)).toBe(false);
  });

  it('detects geometry changes while display and reserved-region IDs stay the same', () => {
    const first = display();
    const second = copyDisplayEnvironment(first)!;
    expect(equalDisplayLayouts(first, second)).toBe(true);
    second.reservedRegions[0].frame.x = 400;
    expect(equalDisplayLayouts(first, second)).toBe(false);
  });

  it('handles missing observations and keeps hinge-only changes out of setup equality', () => {
    const first = display();
    expect(equalDisplayLayouts(undefined, undefined)).toBe(true);
    expect(equalDisplayLayouts(first, undefined)).toBe(false);
    expect(equalDisplayLayouts(undefined, first)).toBe(false);
    const second = copyDisplayEnvironment(first)!;
    second.hinge!.angle = 120;
    expect(equalDisplayLayouts(first, second)).toBe(true);
  });
});
