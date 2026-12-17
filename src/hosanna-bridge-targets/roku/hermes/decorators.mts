export * from '../../../hosanna-bridge-lib/decorators';

// The JS implementation of the shared decorator normally obtains a browser
// emulator Node. Roku supplies one persistent global per application session.
export function platformAppGlobal(target: object, key: string) {
  Object.defineProperty(target, key, {
    get: () => GetGlobalAA().global,
    configurable: true,
    enumerable: true,
  });
}
