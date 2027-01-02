// A missing comparison is never an advantage. Count only transitions
// between measured results, for both method and build comparisons.
export function imageChange(strict, selected) {
  if (![strict, selected].every(status => status === 'pass' || status === 'mismatch')) return 'unavailable';
  if (strict === selected) return 'tie';
  return selected === 'pass' ? 'gain' : 'loss';
}

// The controls use different URL substitutions across captures. Pair their
// rows by the original sample name in a separate series, never by ZIP alone.
export function compareRuns(before, after, method, target, category) {
  const field = method === 'strict' ? 'scores' : method;
  const status = row => row?.[field][target][category];
  const earlier = new Map(before.map(row => [row.id, status(row)]));
  const counts = { gain: 0, loss: 0, tie: 0, unavailable: 0 };
  let from = 0;
  let to = 0;
  for (const row of after) {
    const a = earlier.get(row.id);
    const b = status(row);
    if (a === 'pass') from++;
    if (b === 'pass') to++;
    counts[imageChange(a, b)]++;
  }
  return { from, to, ...counts };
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

// Keep a value on the same side of the test boundary after rounding.
export function formatReading(value, limit, digits) {
  const shown = value.toFixed(digits);
  if (value === limit || Number(shown) !== limit) return shown;
  const exact = value.toFixed(digits + 2);
  if (Number(exact) !== limit) return exact;
  return (value < limit ? '<' : '>') + shown;
}
