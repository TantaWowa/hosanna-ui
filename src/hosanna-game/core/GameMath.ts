export class GameMath {
  static clamp(value: number, min: number, max: number): number {
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }

  static floorToInt(value: number): number {
    const result = Math.trunc(value);
    return value < 0 && value !== result ? result - 1 : result;
  }

  static approach(value: number, target: number, maxDelta: number): number {
    if (value < target) {
      const candidate = value + maxDelta;
      return candidate > target ? target : candidate;
    }
    if (value > target) {
      const candidate = value - maxDelta;
      return candidate < target ? target : candidate;
    }
    return value;
  }

  static positiveMod(value: number, divisor: number): number {
    const result = value % divisor;
    return result < 0 ? result + divisor : result;
  }
}
