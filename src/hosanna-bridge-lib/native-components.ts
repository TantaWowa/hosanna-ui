import type { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export type NativeComponentScalar = boolean | number | string;

export interface NativeComponentRegistration {
  roku?: { componentName: string };
}

export interface NativeComponentOptions {
  fields?: Record<string, NativeComponentScalar>;
}

const registrations: Record<string, NativeComponentRegistration> = {};

export function hs_registerNativeComponent(name: string, registration: NativeComponentRegistration): void {
  if (!name) throw new Error('A native component needs a registration name.');
  if (name === '__proto__' || name === 'hasOwnProperty') throw new Error('Reserved native component registration name.');
  if (registrations.hasOwnProperty(name)) throw new Error(`Native component already registered: ${name}`);
  registrations[name] = JSON.parse(JSON.stringify(registration));
}

export function hs_hasNativeComponent(name: string): boolean {
  const registration = registrations.hasOwnProperty(name) ? registrations[name] : undefined;
  if (!registration) return false;
  if (__ROKU__) {
    return registration.roku !== undefined;
  }
  return false;
}

export function hs_createNativeComponent(name: string, options?: NativeComponentOptions): ISGNGroup | undefined {
  const registration = registrations.hasOwnProperty(name) ? registrations[name] : undefined;
  if (!registration) return undefined;
  if (__ROKU__) {
    if (!registration.roku) return undefined;
    const node = CreateObject<ISGNGroup>('roSGNode', registration.roku.componentName);
    if (!node) throw new Error(`Native component initialization failed: ${registration.roku.componentName}`);
    if (options?.fields) node.update(options.fields);
    return node;
  }
  return undefined;
}

export function hs_disposeNativeComponent(node: ISGNGroup): void {
  if (__ROKU__) {
    node.getParent()?.removeChild(node);
  }
}
