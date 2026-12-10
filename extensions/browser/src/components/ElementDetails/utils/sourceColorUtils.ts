/**
 * Utility functions for source color mapping in debugger components
 */

export type MappedPropertySource = 'data' | 'view' | 'fn';

/**
 * Returns the appropriate Tailwind CSS class for a given mapped property source
 * @param source - The source type ('data', 'view', or 'fn')
 * @returns Tailwind CSS class string for text color
 */
export const getSourceColor = (source: MappedPropertySource): string => {
  switch (source) {
    case 'data':
      return 'text-blue-400';
    case 'view':
      return 'text-green-400';
    case 'fn':
      return 'text-purple-400';
    default:
      return 'text-gray-400';
  }
};
