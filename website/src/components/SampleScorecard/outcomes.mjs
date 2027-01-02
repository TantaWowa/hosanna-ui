// A missing comparison is never an advantage. Count only transitions
// between two measured results when comparing an image test with strict.
export function imageChange(strict, selected) {
  if (![strict, selected].every(status => status === 'pass' || status === 'mismatch')) return 'unavailable';
  if (strict === selected) return 'tie';
  return selected === 'pass' ? 'gain' : 'loss';
}

// A region describes one native crop. The combined verdict also depends on
// the rest of the frame, the other checkpoints and the manual inspections.
export function regionStatus(region, method, rules) {
  if (!region) return 'unmeasured';
  const [, , width, height] = region.rect;
  const limit = rules.tolerances.maxChangedFractionPerRegion * (width * height);
  if (method === 'strict') return region.changed > limit ? 'mismatch' : 'pass';
  if (method === 'calibrated' && region.calibrated) {
    const { changed, tile } = region.calibrated;
    return changed > limit || tile > rules.calibration.maxTileMean ? 'mismatch' : 'pass';
  }
  if (method === 'perceptual' && region.perceptual) {
    const { mean, worst } = region.perceptual;
    return mean < rules.perceptual.minMean || worst < rules.perceptual.minWindow ? 'mismatch' : 'pass';
  }
  return 'unmeasured';
}

export function firstDifference(frames, method, rules) {
  for (const [step, regions] of frames.entries()) {
    const index = regions.findIndex(region => regionStatus(region, method, rules) === 'mismatch');
    if (index >= 0) return { step, region: index + 1 };
  }
}
