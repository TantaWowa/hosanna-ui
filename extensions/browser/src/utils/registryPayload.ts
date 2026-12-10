import type { RegistryNode } from '../types/store';

/**
 * Coerces remote GetRegistry wire payloads to a RegistryNode[].
 * The debugger client sends a JSON array; some paths may wrap or mangle shape.
 */
export function normalizeRegistryNodesFromWire(raw: unknown): RegistryNode[] {
  if (Array.isArray(raw)) {
    return raw as RegistryNode[];
  }
  if (raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown }).data)) {
    return (raw as { data: RegistryNode[] }).data;
  }
  return [];
}
