import { expect, it } from 'vitest';
import { WebRoRegistry } from '../brs/WebRoRegistry';
import { WebRoRegistrySection } from '../brs/WebRoRegistrySection';
import { WebSessionStore } from './WebSessionStore';

it('accounts for UTF-8 keys and values, rejecting a full batch without partial writes', () => {
  const store = new WebSessionStore();
  const registry = new WebRoRegistry(store);
  const section = new WebRoRegistrySection('demo', store);
  const capacity = registry.GetSpaceAvailable();
  expect(capacity).toBe(32 * 1024);
  expect(section.Write('é', '🔵')).toBe(true);
  expect(registry.GetSpaceAvailable()).toBe(capacity - 10);
  expect(section.Write('é', 'A')).toBe(true);
  expect(registry.GetSpaceAvailable()).toBe(capacity - 7);
  expect(section.WriteMulti({ x: 'a', y: 'x'.repeat(capacity) })).toBe(false);
  expect(section.GetKeyList()).toEqual(['é']);
  expect(section.Write('x', 'x'.repeat(capacity - 8))).toBe(true);
  expect(registry.GetSpaceAvailable()).toBe(0);
  expect(section.Write('é', 'YY')).toBe(false);
  expect(section.Read('é')).toBe('A');
  expect(section.Delete('x')).toBe(true);
  expect(registry.GetSpaceAvailable()).toBe(capacity - 7);
  expect(registry.Delete('demo')).toBe(true);
  expect(registry.GetSpaceAvailable()).toBe(capacity);
});

it('isolates stores and keys with matching concatenated names', () => {
  const store = new WebSessionStore();
  const left = new WebRoRegistrySection('a.b', store);
  const right = new WebRoRegistrySection('a', store);
  expect(left.Write('c', 'left')).toBe(true);
  expect(right.Write('b.c', 'right')).toBe(true);
  expect(left.Read('c')).toBe('left');
  expect(right.Read('b.c')).toBe('right');
  expect(new WebRoRegistrySection('a', new WebSessionStore()).Exists('b.c')).toBe(false);
  expect(left.Delete('c')).toBe(true);
  expect(store.getSectionList()).toEqual(['a']);
  store.clear();
  expect(right.Exists('b.c')).toBe(false);
  expect(store.getSpaceAvailable()).toBe(32 * 1024);
});

it('preserves the existing JS capacity fallback before application services are wired', () => {
  expect(new WebRoRegistry().GetSpaceAvailable()).toBe(99999);
});
