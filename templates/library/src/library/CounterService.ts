/** Shared state with no platform dependencies. Each instance owns its count. */
export class CounterService {
  private count = 0;

  getCount(): number {
    return this.count;
  }

  increment(): number {
    this.count += 1;
    return this.count;
  }

  reset(): void {
    this.count = 0;
  }
}
