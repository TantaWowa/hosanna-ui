// hs:exclude-from-platform roku

/**
 * Decorator for marking a class or property as a Hosanna struct.
 * Used to annotate view models or data structures for the Hosanna UI framework.
 * @param viewName - The name of the view or struct.
 * @param isGroup - Whether this struct represents a group (default: false).
 * @returns A decorator function for the target class or property.
 */
export function hs_struct(viewName: string, isGroup = false) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function (target: any, key?: string): void {
    // Decorator logic for struct metadata (currently a no-op).
  }
}