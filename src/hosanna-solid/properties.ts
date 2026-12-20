import type { ISGIAssociativeArray, ISGRODateTime, roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

const mountScope: { app?: ISGNNode } = {};

export function hsAppScope() {
  return mountScope.app;
}

export function hsSetAppScope(app: ISGNNode): void {
  mountScope.app = app;
}

/** XML anchors have distinct m scopes. A shared SceneGraph node holds an exported module scalar. */
export function hsSharedCell<T>(id: string, fieldType: string, initial: T): ISGNNode & { value: T } {
  const app = mountScope.app;
  if (!app) throw new Error('No Solid app scope');
  if (!app.hasField(id)) {
    const cell = CreateObject<ISGNNode>('roSGNode', 'Node');
    cell.addField('value', fieldType, false);
    cell.setField('value', initial);
    app.addField(id, 'node', false);
    app.setField(id, cell);
  }
  return app.getField<ISGNNode & { value: T }>(id);
}

export type Child = ISGNNode | Child[] | undefined;
export type Component = (props: Props) => Child;
export type Read<T = unknown> = () => T;
export type Props = Record<string, unknown> & { hsBindings?: Record<string, Read> };

/** Component props and cross-module callback values are HSC closures. */
export function hsInvoke<T = unknown>(callback: unknown, args: unknown[]): T {
  if (callback === undefined) return undefined as T;
  const invoke = callback as (...values: unknown[]) => T;
  // eslint-disable-next-line prefer-spread -- HSC emits hs_closure_apply directly here. Spreading re-packs every argument array.
  return invoke.apply(undefined, args);
}

export function hsLog(value: unknown, detail?: unknown): void {
  if (typeof value === 'function') {
    const read = value as Read;
    console.info(read());
  } else console.info(value, detail);
}

export function hsRead<T = unknown>(props: Props, key: string): T {
  const getters = props.hsBindings;
  if (getters) {
    const reader: Read = getters[key];
    if (reader) return reader() as T;
  }
  return props[key] as T;
}

const globals: Props = {};
export function hsGlobals(): Props {
  return globals;
}

export function hsExcept(source: Props, omitted: string[]): Props {
  const keys = Object.keys(source);
  const copy: Props = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (omitted.indexOf(key) < 0) copy[key] = source[key];
  }
  return copy;
}

// The allocation-only subset has no JS views, detaching or binary reinterpretation.
export function hsBuffer(kind: string, length: number): number[] {
  const buffer: number[] = [];
  const zero = kind === 'Float64Array' ? 0.0 : 0;
  for (let i = 0; i < length; i++) buffer.push(zero);
  return buffer;
}

export function hsSlice(value: string | unknown[], start = 0, until?: number) {
  if (typeof value === 'string') return value.slice(start, until ?? value.length);
  const list: unknown[] = value;
  return list.slice(start, until ?? list.length);
}

export function hsAppend<T>(array: T[], value: T) {
  array.push(value);
  return array.length;
}

export function hsLast<T>(_first: unknown, last: T) {
  return last;
}

export function hsEpochMillis(seconds: number) {
  return seconds * (1000 as roLongInteger);
}

export function hsNow() {
  const clock = CreateObject<ISGRODateTime>('roDateTime');
  return hsEpochMillis(clock.AsSeconds()) + clock.GetMilliseconds();
}

export function hsIncrement(cell: { value: number }, amount: number, prefix: boolean) {
  const before = cell.value;
  cell.value = before + amount;
  if (prefix) return cell.value;
  return before;
}

export function hsHas(item: Props, key: string | number) {
  return Object.keys(item).indexOf(key.toString()) >= 0;
}

export function hsInstance(value: unknown, kind: string): boolean {
  if (!value || typeof value !== 'object') return false;
  if (kind === 'Error') return (value as Props).message !== undefined;
  if (kind === 'TypeError') return (value as Props).name === 'TypeError';
  return false;
}

export function hsIncludes(input: string | unknown[], search: unknown, offset = 0) {
  if (typeof input === 'string') return input.includes(search as string, offset);
  const array: unknown[] = input;
  return array.indexOf(search, offset) >= 0;
}

// After SDK types are stripped, HSC cannot choose Len vs Count or the two
// lastIndexOf implementations for a dynamic receiver. Narrow at the boundary.
export function hsLength(value: string | unknown[]): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') return value.length;
  return (value as unknown[]).length;
}

export function hsLastIndexOf(value: string | unknown[], search: unknown, position?: number): number {
  if (typeof value === 'string') {
    // A negative string position clamps to zero. An empty match may sit
    // after the last character, beyond the range of HSC's reverse scan.
    const start = Math.max(0, Math.min(value.length, position ?? value.length));
    const needle = String(search);
    if (needle.length === 0) return start;
    return value.lastIndexOf(needle, start);
  }
  const list = value as unknown[];
  const last = list.length - 1;
  if (last < 0) return -1;
  const index = Math.min(position ?? last, last);
  if (index < -list.length) return -1;
  return list.lastIndexOf(search, index);
}

export function hsCharacters(text: string): string[] {
  const chars: string[] = [];
  for (let i = 0; i < text.length; i++) chars.push(text.charAt(i));
  return chars;
}

// Literal input handlers can differ only in letter case. Limit this mode to
// user dictionaries. Native SceneGraph fields retain their normal lookup rules.
export function hsDictionary(): Props {
  const result: Props = {};
  if (__ROKU__) (result as unknown as ISGIAssociativeArray).SetModeCaseSensitive();
  return result;
}

export function hsMergeEntries(parts: Props[]): Props {
  const result = hsDictionary();
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    const keys = Object.keys(part);
    for (let j = 0; j < keys.length; j++) result[keys[j]] = part[keys[j]];
  }
  return result;
}

export function hsFromEntries(pairs: unknown[][]): Props {
  const values = hsDictionary();
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    values[String(pair[0])] = pair[1];
  }
  return values;
}

export function hsNumeric(kind: string, value: unknown, radix = 10) {
  if (kind === 'parseInt') {
    return parseInt(value as string, radix) || 0;
  }
  if (__ROKU__) {
    // HSC 1.58 uses ToInt for digit strings, which truncates epoch milliseconds.
    if (typeof value === 'string' && value.length >= 10 && /^-?[1-9]\d{9,15}$/.test(value)) {
      return JSON.parse(value) as number;
    }
  }
  return Number(value) || 0;
}
