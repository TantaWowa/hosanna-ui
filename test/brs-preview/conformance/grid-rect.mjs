import { createHash } from 'node:crypto';

// The two original manifests select different design coordinates. Keep separate
// run IDs and reference folders even when the same Roku has a 1080p display.
export function gridRect(resolution) {
  return {
    catalogId: 'grid-rect-probe',
    resolution,
    manifest: resolution === 'hd' ? 'manifest-hd' : 'manifest',
    components: ['GridRectScene.xml', 'GridRectScene.brs', 'ProbeItem.xml'],
    assets: ['images/poster_grey.png'],
    engineVariant: resolution,
    deviceVariant: resolution,
    timeout: 120_000, // 2 s launch wait + 58 states at 1.2 s, plus rendering and logging
    skipped: ['Motion between settled measurements and visual fidelity'],
  };
}

export function gridInput(plan, zip) {
  return {
    manifest: plan.manifest,
    packageSha256: createHash('sha256').update(zip).digest('hex'),
    bootWaitMs: 2000,
    settleMs: 1200,
  };
}

const number = String.raw`-?\d+(?:\.\d+)?`;
const point = new RegExp('^' + number + ',' + number + '$');
const rect = '\\{' + number + '(?:,' + number + '){3}\\}';
const ancestor = new RegExp('^' + rect + '$');
const spaces = new RegExp('^p=' + rect + ' l=' + rect + ' s=' + rect + '$');

// Require each case/state/node/part in the pinned order. A new measurement
// can change coordinates, never the shape or identity of a measurement.
export function validGridTrace(lines, required, resolution) {
  if (lines.length !== 861 || lines[0] !== 'PROBE|boot|res=' + resolution.toUpperCase()) return false;
  return lines.slice(1, -1).every((line, index) => {
    if (typeof line !== 'string') return false;
    const expected = required[index + 1];
    const prefix = expected.slice(0, expected.lastIndexOf('|') + 1);
    if (!line.startsWith(prefix)) return false;
    const format = prefix.endsWith('|tr|') ? point : prefix.includes('|anc') ? ancestor : spaces;
    return format.test(line.slice(prefix.length));
  });
}
