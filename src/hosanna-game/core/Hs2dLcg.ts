/**
 * Seeded Lehmer (Park-Miller) pseudo-random generator. Deterministic and
 * allocation-free — the game logic cores avoid `Math.random`/`Date.now` so
 * replays and headless tests stay reproducible (see the inlined copies in
 * OutrunGame/PoliceChase/HosannaBlaster that this consolidates).
 *
 * The state is kept in the standard 31-bit range `1..2147483646`; a seed of 0
 * (or any multiple of the modulus) would collapse the sequence, so it is
 * remapped to a safe non-zero value on construction/reset.
 */
const LCG_MODULUS = 2147483647; // 2^31 - 1 (Mersenne prime)
const LCG_MULTIPLIER = 48271;

export class Hs2dLcg {
  private state = 1;

  constructor(seed: number) {
    this.reset(seed);
  }

  reset(seed: number): void {
    const normalized = Math.floor(Math.abs(seed)) % LCG_MODULUS;
    this.state = normalized === 0 ? 1 : normalized;
  }

  /** Next value in `[0, 1)`. (`next` alone is a BrightScript reserved word.) */
  nextFloat(): number {
    this.state = (this.state * LCG_MULTIPLIER) % LCG_MODULUS;
    return (this.state - 1) / (LCG_MODULUS - 1);
  }

  /** Next value in `[min, max)`. */
  nextRange(min: number, max: number): number {
    return min + this.nextFloat() * (max - min);
  }

  /** Next integer in `[minInclusive, maxExclusive)`; returns min when the range is empty. */
  nextInt(minInclusive: number, maxExclusive: number): number {
    if (maxExclusive <= minInclusive) {
      return minInclusive;
    }
    return minInclusive + Math.floor(this.nextFloat() * (maxExclusive - minInclusive));
  }
}
