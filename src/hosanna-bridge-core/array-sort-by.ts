// hs:exclude-from-platform roku

type SortByFlags = '' | 'i' | 'r' | 'ir' | 'ri';
type SortByItem<T> = { index: number; value: T };

function compareFieldValues(left: unknown, right: unknown, caseInsensitive: boolean): number {
  if (typeof left === 'string' && typeof right === 'string') {
    const normalizedLeft = caseInsensitive ? left.toLowerCase() : left;
    const normalizedRight = caseInsensitive ? right.toLowerCase() : right;
    return normalizedLeft < normalizedRight ? -1 : normalizedLeft > normalizedRight ? 1 : 0;
  }
  if (typeof left === 'number' && typeof right === 'number') {
    if (Number.isNaN(left) || Number.isNaN(right)) {
      return 0;
    }
    return left < right ? -1 : left > right ? 1 : 0;
  }
  if (typeof left === typeof right) {
    return 0;
  }
  // Roku permits string and numeric values in the same field but does not
  // specify their relative grouping. Keep the JS fallback deterministic.
  return typeof left === 'string' ? -1 : typeof right === 'string' ? 1 : 0;
}

function sortBy<T>(this: T[], fieldName: string, flags: SortByFlags = ''): void {
  if (flags !== '' && flags !== 'i' && flags !== 'r' && flags !== 'ir' && flags !== 'ri') {
    return;
  }
  const caseInsensitive = flags.includes('i');
  const direction = flags.includes('r') ? -1 : 1;
  const indexed: Array<SortByItem<T>> = [];
  for (let index = 0; index < this.length; index++) {
    indexed.push({ index, value: this[index] });
  }

  Array.prototype.sort.call(indexed, (left: SortByItem<T>, right: SortByItem<T>) => {
    const leftValue = (left.value as Record<string, unknown> | undefined)?.[fieldName];
    const rightValue = (right.value as Record<string, unknown> | undefined)?.[fieldName];
    const comparison = compareFieldValues(leftValue, rightValue, caseInsensitive);
    return comparison === 0 ? left.index - right.index : comparison * direction;
  });

  for (let index = 0; index < indexed.length; index++) {
    this[index] = indexed[index].value;
  }
}

/** Installs the JavaScript equivalent of Roku's native stable roArray.SortBy. */
export function installArraySortByPolyfill(): void {
  const prototype = Array.prototype as unknown as { SortBy?: typeof sortBy };
  if (typeof prototype.SortBy === 'function') {
    return;
  }
  Object.defineProperty(prototype, 'SortBy', {
    configurable: true,
    writable: true,
    value: sortBy,
  });
}
