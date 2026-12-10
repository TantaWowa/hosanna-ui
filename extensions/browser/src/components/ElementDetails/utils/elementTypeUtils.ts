/**
 * Utility functions for determining element types in the UI
 */

/**
 * Determines the appropriate type for an element, with special handling for fragment children
 * @param element - The element to analyze
 * @returns The element type string
 */
export const getElementType = (element: Record<string, unknown> | null | undefined): string => {
  if (!element) return '';

  // If element has explicit type, use it
  if (element.type) return String(element.type);

  // Check if this is a fragment child using the isFragmentChild property
  if ((element as unknown as { isFragmentChild?: boolean }).isFragmentChild) {
    return 'fragment-view';
  }

  return '';
};


