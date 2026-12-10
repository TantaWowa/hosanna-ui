import type { RegistryNode } from '../../../types/store';

const arrayWithIndexRegex = /^(.+)\[(\d+)\]$/;

/**
 * Utility function to find parent array item for array element operations
 * @param key - The key that may contain array index (e.g., "lastvisitedscreens[0]")
 * @param registry - Current registry data
 * @returns Object with parentKey, index, and parentItem, or null if not an array element or parent not found
 */
export const findParentArrayItem = (
  key: string,
  registry: RegistryNode[] | null
) => {
  const arrayMatch = key.match(arrayWithIndexRegex);
  if (!arrayMatch) return null;

  const [, parentKey, indexStr] = arrayMatch;
  const index = parseInt(indexStr, 10);

  if (!registry) return null;

  const parentItem = registry.find(item => item.key === parentKey);
  if (!parentItem || !Array.isArray(parentItem.value)) return null;

  return { parentKey, index, parentItem };
};

/**
 * Check if a key represents an array element (contains [index])
 * @param key - The key to check
 * @returns true if the key contains array index notation
 */
export const isArrayElementKey = (key: string): boolean => {
  return arrayWithIndexRegex.test(key);
};
