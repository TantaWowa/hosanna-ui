interface GridFlowFieldBaseOptions {
  width: number;
  height: number;
}

interface GridFlowFieldBlockingOptions {
  /**
   * Cell walkability sampler; queried during rebuilds only, never in
   * stepToward. Existing callers may keep using this callback.
   */
  isBlocked?: (cellX: number, cellY: number) => boolean;
  /**
   * Allocation-free Roku fast path: row-major mask with exactly width*height
   * entries. Zero is walkable; any non-zero value is blocked. Retained by
   * reference; callers that mutate it must call `invalidate()` before rebuild.
   */
  blockedCells?: number[];
}

/**
 * Requires at least one walkability source at compile time. Supplying both is
 * retained for backwards compatibility; the blocked-cell mask takes priority
 * as the allocation-free hot path.
 */
export type GridFlowFieldOptions = GridFlowFieldBaseOptions & (
  | (GridFlowFieldBlockingOptions & { blockedCells: number[] })
  | (GridFlowFieldBlockingOptions & { isBlocked: (cellX: number, cellY: number) => boolean })
);

export interface GridFlowFieldStep {
  x: number;
  y: number;
}

/**
 * Breadth-first distance field over a tile grid, built for underpowered
 * targets (Performance Covenant): plain number arrays sized once in the
 * constructor, generation stamps instead of per-rebuild clears, and an
 * optional per-call cell budget so a rebuild can be spread across sim steps.
 * Followers descend the gradient with stepToward — many agents share one
 * field, so the per-target cost is paid once no matter how many chase it.
 */
export class GridFlowField {
  private readonly width: number;
  private readonly height: number;
  private readonly isBlocked?: (cellX: number, cellY: number) => boolean;
  private readonly blockedCells: number[];
  private readonly usesBlockedCellMask: boolean;
  private readonly distances: number[] = [];
  private readonly stamps: number[] = [];
  private readonly queue: number[] = [];
  private queueHead = 0;
  private queueTail = 0;
  private generation = 0;
  private targetX = -1;
  private targetY = -1;
  private isComplete = false;

  constructor(options: GridFlowFieldOptions) {
    this.width = Math.max(1, Math.floor(options.width));
    this.height = Math.max(1, Math.floor(options.height));
    this.isBlocked = options.isBlocked;
    const cells = this.width * this.height;
    const blockedCells = options.blockedCells;
    if (blockedCells) {
      if (blockedCells.length !== cells) {
        throw new Error(
          'GridFlowField blockedCells length ' + String(blockedCells.length)
          + ' does not match the ' + String(this.width) + 'x' + String(this.height)
          + ' grid (' + String(cells) + ' cells).'
        );
      }
      this.blockedCells = blockedCells;
      this.usesBlockedCellMask = true;
    } else {
      if (!this.isBlocked) {
        throw new Error('GridFlowField requires either blockedCells or isBlocked.');
      }
      this.blockedCells = [];
      this.usesBlockedCellMask = false;
    }
    for (let i = 0; i < cells; i++) {
      this.distances.push(-1);
      this.stamps.push(0);
      this.queue.push(0);
    }
  }

  /** Invalidates distances after retained blocked-cell data changes. */
  invalidate(): void {
    this.generation++;
    this.targetX = -1;
    this.targetY = -1;
    this.queueHead = 0;
    this.queueTail = 0;
    this.isComplete = false;
  }

  /**
   * (Re)build the field toward a target cell. A new target restarts the BFS;
   * the same target continues an unfinished one. maxCells caps how many cells
   * are expanded this call — pass nothing to finish in one go.
   * Returns true when the field is complete for the current target.
   */
  rebuild(targetCellX: number, targetCellY: number, maxCells = this.width * this.height): boolean {
    const targetX = Math.floor(targetCellX);
    const targetY = Math.floor(targetCellY);
    if (targetX < 0) return this.isComplete;
    if (targetY < 0) return this.isComplete;
    if (targetX >= this.width) return this.isComplete;
    if (targetY >= this.height) return this.isComplete;
    let targetChanged = targetX !== this.targetX;
    if (targetY !== this.targetY) targetChanged = true;
    if (targetChanged) {
      this.targetX = targetX;
      this.targetY = targetY;
      this.generation++;
      this.queueHead = 0;
      this.queueTail = 0;
      this.isComplete = false;
      const targetIndex = targetY * this.width + targetX;
      this.distances[targetIndex] = 0;
      this.stamps[targetIndex] = this.generation;
      this.queue[this.queueTail] = targetIndex;
      this.queueTail++;
    }
    let budget = Math.floor(maxCells);
    if (budget < 1) {
      budget = 1;
    }
    while (this.queueHead < this.queueTail) {
      if (budget <= 0) break;
      const index = this.queue[this.queueHead];
      this.queueHead++;
      budget--;
      const distance = this.distances[index];
      const x = index % this.width;
      const y = (index - x) / this.width;
      this.visit(x - 1, y, distance + 1);
      this.visit(x + 1, y, distance + 1);
      this.visit(x, y - 1, distance + 1);
      this.visit(x, y + 1, distance + 1);
    }
    if (this.queueHead >= this.queueTail) {
      this.isComplete = true;
    }
    return this.isComplete;
  }

  /** Steps from the current target, or -1 when unreached (or still queued). */
  distanceAt(cellX: number, cellY: number): number {
    if (cellX < 0) return -1;
    if (cellY < 0) return -1;
    if (cellX >= this.width) return -1;
    if (cellY >= this.height) return -1;
    const index = cellY * this.width + cellX;
    if (this.stamps[index] !== this.generation) {
      return -1;
    }
    return this.distances[index];
  }

  /**
   * Write the unit cell step (-1/0/1 per axis, one axis only) that descends
   * the gradient from a cell into `out`. Returns false when the cell has no
   * downhill neighbor yet — unreachable, not yet expanded, or already at the
   * target — so callers can fall back to direct steering.
   */
  stepToward(cellX: number, cellY: number, out: GridFlowFieldStep): boolean {
    const own = this.distanceAt(cellX, cellY);
    let best = -1;
    if (own >= 0) best = own;
    out.x = 0;
    out.y = 0;
    let found = false;
    const left = this.distanceAt(cellX - 1, cellY);
    if (left >= 0) {
      if (isBetterDistance(left, best)) {
        best = left;
        out.x = -1;
        out.y = 0;
        found = true;
      }
    }
    const right = this.distanceAt(cellX + 1, cellY);
    if (right >= 0) {
      if (isBetterDistance(right, best)) {
        best = right;
        out.x = 1;
        out.y = 0;
        found = true;
      }
    }
    const up = this.distanceAt(cellX, cellY - 1);
    if (up >= 0) {
      if (isBetterDistance(up, best)) {
        best = up;
        out.x = 0;
        out.y = -1;
        found = true;
      }
    }
    const down = this.distanceAt(cellX, cellY + 1);
    if (down >= 0) {
      if (isBetterDistance(down, best)) {
        out.x = 0;
        out.y = 1;
        found = true;
      }
    }
    return found;
  }

  private visit(x: number, y: number, distance: number): void {
    if (x < 0) return;
    if (y < 0) return;
    if (x >= this.width) return;
    if (y >= this.height) return;
    const index = y * this.width + x;
    if (this.stamps[index] === this.generation) {
      return;
    }
    this.stamps[index] = this.generation;
    // Mask-backed fields stay entirely on indexed number-array access here.
    // Calling a function value lowers to callback.call(args) on Roku, which
    // allocates in this four-times-per-expanded-cell BFS hot path.
    if (this.usesBlockedCellMask) {
      if (this.blockedCells[index] !== 0) {
        this.distances[index] = -1;
        return;
      }
    } else {
      const isBlocked = this.isBlocked;
      if (isBlocked) {
        if (isBlocked(x, y)) {
          this.distances[index] = -1;
          return;
        }
      }
    }
    this.distances[index] = distance;
    this.queue[this.queueTail] = index;
    this.queueTail++;
  }
}

function isBetterDistance(candidate: number, best: number): boolean {
  if (best < 0) return true;
  return candidate < best;
}
