import type { ISGRODateTime } from '@hs-src/hosanna-bridge-core/brs-api';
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

export function hsNow() {
  const clock = CreateObject<ISGRODateTime>('roDateTime');
  return clock.AsSeconds() * 1000.0 + clock.GetMilliseconds();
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

export function hsNumeric(kind: string, value: unknown, radix = 10) {
  if (kind === 'parseInt') {
    return parseInt(value as string, radix) || 0;
  }
  return Number(value) || 0;
}
