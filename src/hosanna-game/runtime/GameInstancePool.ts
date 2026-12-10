export interface GameReusable {
  _hid?: string | number;
  _cacheKey?: string;
  onWillRelease?(): void;
  onWillReuse?(): void;
}

export interface GameInstancePoolCounts {
  [key: string]: {
    free: number;
    total: number;
  };
}

export interface IGameInstancePool {
  getPoolCounts(): GameInstancePoolCounts;
  get<T extends GameReusable>(className: string, clazz?: new () => T): T;
  release(item: GameReusable): void;
  prepopulate<T extends GameReusable>(className: string, clazz: new () => T, count: number): void;
}

export class GameInstancePool implements IGameInstancePool {
  private readonly freeByClassName: Record<string, GameReusable[]> = {};
  private readonly totalByClassName: Record<string, number> = {};
  private readonly constructors: Record<string, new () => GameReusable> = {};

  getPoolCounts(): GameInstancePoolCounts {
    const counts: GameInstancePoolCounts = {};
    for (const className in this.totalByClassName) {
      counts[className] = {
        free: this.freeByClassName[className]?.length ?? 0,
        total: this.totalByClassName[className],
      };
    }
    return counts;
  }

  get<T extends GameReusable>(className: string, clazz?: new () => T): T {
    const ctor = clazz ?? this.constructors[className] as (new () => T) | undefined;
    if (!ctor) {
      throw new Error(`GameInstancePool has no constructor for "${className}"`);
    }
    this.constructors[className] = ctor;
    const free = this.freeByClassName[className] ?? [];
    this.freeByClassName[className] = free;
    const item = (free.pop() ?? this.create(className, ctor)) as T;
    item._cacheKey = className;
    item.onWillReuse?.();
    return item;
  }

  release(item: GameReusable): void {
    const className = item._cacheKey;
    if (!className) {
      return;
    }
    item.onWillRelease?.();
    if (!this.freeByClassName[className]) {
      this.freeByClassName[className] = [];
    }
    this.freeByClassName[className].push(item);
  }

  prepopulate<T extends GameReusable>(className: string, clazz: new () => T, count: number): void {
    this.constructors[className] = clazz;
    if (!this.freeByClassName[className]) {
      this.freeByClassName[className] = [];
    }
    for (let i = 0; i < count; i++) {
      this.freeByClassName[className].push(this.create(className, clazz));
    }
  }

  private create<T extends GameReusable>(className: string, clazz: new () => T): T {
    this.totalByClassName[className] = (this.totalByClassName[className] ?? 0) + 1;
    const item = new clazz();
    item._cacheKey = className;
    return item;
  }
}
