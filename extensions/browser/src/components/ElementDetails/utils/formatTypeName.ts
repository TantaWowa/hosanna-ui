/**
 * Converts camelCase type names to human-readable format with spaces
 * @param typeName - The camelCase type name to format
 * @returns Formatted type name with spaces between words
 * @example
 * formatTypeName('LabelView') // => 'Label View'
 * formatTypeName('TextEditBoxView') // => 'Text Edit Box View'
 * formatTypeName('ButtonView') // => 'Button View'
 */
export const formatTypeName = (typeName: string): string => {
  if (!typeName || typeof typeName !== 'string') {
    return 'Unknown';
  }

  // Add space between lowercase and uppercase letters (camelCase -> camel Case)
  // Then handle consecutive uppercase letters (XMLHttp -> XML Http)
  return typeName
    .replace(/([a-z])([A-Z])/g, '$1 $2') // camelCase -> camel Case
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2') // XMLHttpRequest -> XML Http Request
    .trim();
};
    