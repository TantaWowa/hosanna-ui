import * as fs from 'fs';
import * as path from 'path';
import { ViewIR } from './struct-generator';

interface FieldInfo {
  dataType: string; // JS runtime type
  defaultValue: unknown; // Default value or undefined
}

interface ViewStateInfo {
  fields: Map<string, FieldInfo>; // fieldName -> FieldInfo
  parentViewName?: string;
}

/**
 * ViewState field definitions with their TypeScript types.
 * This is the root state that all other states extend.
 */
const VIEW_STATE_FIELDS: Array<{ name: string; type: string }> = [
  { name: 'nextFocusMap', type: 'ViewFocusMap' },
  { name: 'canReceiveFocus', type: 'boolean' },
  { name: 'id', type: 'string' },
  { name: 'opacity', type: 'number' },
  { name: 'clippingRect', type: '[number, number, number, number]' },
  { name: 'scale', type: '[number, number]' },
  { name: 'rotation', type: 'number' },
  { name: 'scaleRotateCenter', type: '[number, number]' },
  { name: 'width', type: 'number' },
  { name: 'height', type: 'number' },
  { name: 'visible', type: 'boolean' },
  { name: 'includeInLayout', type: 'boolean' },
  { name: 'translation', type: 'number[]' },
  { name: 'maskSettingsKey', type: 'string' },
  { name: 'focusId', type: 'string' },
  { name: 'isInitialFocus', type: 'boolean' },
  { name: 'viewStatus', type: 'ViewStatus' },
  { name: 'styleKey', type: 'string' },
  { name: 'style', type: 'IStatefulStyle' },
  { name: 'customData', type: 'unknown' },
  { name: 'staticType', type: 'ViewStaticType' },
  { name: 'scrollablePositionX', type: 'number' },
  { name: 'scrollablePositionY', type: 'number' },
  { name: 'isSkeleton', type: 'boolean' },
  { name: 'skeletonViews', type: 'ViewStruct<ViewState>[]' },
  { name: 'skeletonShimmer', type: 'boolean' },
  { name: 'audioGuideItem', type: 'IAudioGuideItem | string | undefined' },
  { name: 'audioGuideHint', type: 'string | undefined' }
];

/**
 * Returns sensible default values for ViewState fields.
 */
function getViewStateDefaultValue(fieldName: string, jsType: string): unknown {
  // Boolean fields default to false
  if (jsType === 'boolean') {
    // Most boolean fields should default to false, except includeInLayout and visible
    if (fieldName === 'includeInLayout' || fieldName === 'visible') {
      return true;
    }
    return false;
  }

  // Number fields
  if (jsType === 'number') {
    // Transform/position fields default to 0 or 1
    if (fieldName === 'opacity') {
      return 1; // Fully opaque by default
    }
    if (fieldName === 'rotation') {
      return 0; // No rotation
    }
    if (fieldName === 'scrollablePositionX' || fieldName === 'scrollablePositionY') {
      return 0; // At start position
    }
    // Dimensions and other numeric fields default to undefined (optional)
    return undefined;
  }

  // Array fields default to empty array
  if (jsType === 'array') {
    if (fieldName === 'translation') {
      return [0, 0]; // Default translation is [0, 0]
    }
    if (fieldName === 'skeletonViews') {
      return []; // Empty array for skeleton views
    }
    return [];
  }

  // String fields default to undefined (optional)
  if (jsType === 'string') {
    return undefined;
  }

  // Object fields default to undefined (optional)
  if (jsType === 'object') {
    return undefined;
  }

  // Default fallback
  return undefined;
}

/**
 * Converts TypeScript type strings to JavaScript runtime type strings.
 * Handles basic types, arrays, objects, unions, and complex types.
 */
function convertToJSType(tsType: string): string {
  const trimmed = tsType.trim();

  // Handle union types (e.g., "string | number")
  if (trimmed.includes('|')) {
    const unionParts = trimmed.split('|').map(p => p.trim());
    const jsTypes = new Set<string>();
    for (const part of unionParts) {
      jsTypes.add(convertToJSType(part));
    }
    // If all parts resolve to the same type, return that type
    if (jsTypes.size === 1) {
      return Array.from(jsTypes)[0];
    }
    // Otherwise, if it's a mix of primitives, return "object" for simplicity
    return 'object';
  }

  // Handle array types (e.g., "string[]", "Array<string>", "Array<T>")
  if (trimmed.endsWith('[]') || /^Array\s*</.test(trimmed)) {
    return 'array';
  }

  // Handle basic primitive types
  if (trimmed === 'string' || trimmed === 'number' || trimmed === 'boolean') {
    return trimmed;
  }

  // Handle null and undefined
  if (trimmed === 'null') {
    return 'null';
  }
  if (trimmed === 'undefined') {
    return 'undefined';
  }

  // Handle Record types and object types
  if (/^Record\s*</.test(trimmed) || trimmed === 'object' || trimmed === 'Object') {
    return 'object';
  }

  // Handle function types
  if (trimmed.includes('=>') || /^\(.*\)\s*=>/.test(trimmed)) {
    return 'object'; // Functions are objects in JS
  }

  // Handle generic types and complex types - default to object
  // This includes custom types, interfaces, etc.
  return 'object';
}

/**
 * Collects state type information from all @view decorated classes,
 * merges inherited state fields, and generates a reflection file.
 */
export class StateTypesCollector {
  private viewStates: Map<string, ViewStateInfo> = new Map();

  /**
   * Collects state field information from a ViewIR.
   */
  collectViewState(viewIR: ViewIR): void {
    const fields = new Map<string, FieldInfo>();

    // Extract state fields and convert types
    for (const field of viewIR.stateFields) {
      const jsType = convertToJSType(field.type);
      fields.set(field.name, {
        dataType: jsType,
        defaultValue: field.defaultValue
      });
    }

    // Determine parent view name if parent exists
    let parentViewName: string | undefined;
    if (viewIR.parent) {
      // Extract view name from baseStateInterfaceName (e.g., "ButtonState" -> "Button")
      const baseStateName = viewIR.parent.baseStateInterfaceName;
      if (baseStateName.endsWith('State')) {
        parentViewName = baseStateName.slice(0, -5); // Remove "State" suffix
      }
    }

    this.viewStates.set(viewIR.viewName, {
      fields,
      parentViewName
    });
  }

  /**
   * Merges parent state fields into child views recursively.
   * Child fields override parent fields with the same name.
   */
  mergeParentStateFields(): void {
    // Build merged state for each view
    const mergedStates = new Map<string, Map<string, FieldInfo>>();

    for (const [viewName, stateInfo] of this.viewStates) {
      const mergedFields = new Map<string, FieldInfo>();

      // Recursively collect parent fields
      this.collectParentFields(viewName, mergedFields, new Set<string>());

      // Add child's own fields (these override parent fields)
      for (const [fieldName, fieldInfo] of stateInfo.fields) {
        mergedFields.set(fieldName, fieldInfo);
      }

      mergedStates.set(viewName, mergedFields);
    }

    // Update viewStates with merged fields
    for (const [viewName, mergedFields] of mergedStates) {
      const stateInfo = this.viewStates.get(viewName)!;
      stateInfo.fields = mergedFields;
    }
  }

  /**
   * Recursively collects parent state fields.
   * Prevents infinite loops with visited set.
   */
  private collectParentFields(
    viewName: string,
    accumulator: Map<string, FieldInfo>,
    visited: Set<string>
  ): void {
    if (visited.has(viewName)) {
      return; // Prevent circular inheritance
    }
    visited.add(viewName);

    const stateInfo = this.viewStates.get(viewName);
    if (!stateInfo || !stateInfo.parentViewName) {
      return;
    }

    const parentViewName = stateInfo.parentViewName;
    const parentStateInfo = this.viewStates.get(parentViewName);

    if (parentStateInfo) {
      // Recursively collect grandparent fields first
      this.collectParentFields(parentViewName, accumulator, visited);

      // Then add parent's own fields (these override grandparent fields)
      // Note: We always set parent fields to allow them to override grandparent fields.
      // Child fields will still override everything because they're added after in mergeParentStateFields.
      for (const [fieldName, fieldInfo] of parentStateInfo.fields) {
        accumulator.set(fieldName, fieldInfo);
      }
    }
  }

  /**
   * Generates the reflection TypeScript file with state types.
   */
  generateReflectionFile(generatedFolder: string): void {
    const reflectionDir = path.join(generatedFolder, 'reflection');

    // Ensure reflection directory exists
    if (!fs.existsSync(reflectionDir)) {
      fs.mkdirSync(reflectionDir, { recursive: true });
    }

    const outputPath = path.join(reflectionDir, 'state-types.ts');

    // Build the stateTypes dictionary
    const stateTypesEntries: string[] = [];

    // Generate ViewState entry manually (root state)
    const viewStateFieldEntries: string[] = [];
    const sortedViewStateFields = [...VIEW_STATE_FIELDS].sort((a, b) => a.name.localeCompare(b.name));

    for (const field of sortedViewStateFields) {
      const jsType = convertToJSType(field.type);
      const defaultValue = getViewStateDefaultValue(field.name, jsType);
      const defaultValueStr = this.serializeDefaultValue(defaultValue);
      viewStateFieldEntries.push(`    "${field.name}": { dataType: "${jsType}", defaultValue: ${defaultValueStr} }`);
    }

    const viewStateFieldsContent = viewStateFieldEntries.length > 0
      ? `{\n${viewStateFieldEntries.join(',\n')}\n    }`
      : '{}';

    stateTypesEntries.push(`  "ViewState": ${viewStateFieldsContent}`);

    // Sort view names for consistent output
    const sortedViewNames = Array.from(this.viewStates.keys()).sort();

    for (const viewName of sortedViewNames) {
      const stateInfo = this.viewStates.get(viewName)!;
      const fieldEntries: string[] = [];

      // Add $extends metadata field
      const parentStateName = stateInfo.parentViewName || 'ViewState';
      fieldEntries.push(`    "$extends": "${parentStateName}"`);

      // Sort field names for consistent output
      const sortedFieldNames = Array.from(stateInfo.fields.keys()).sort();

      for (const fieldName of sortedFieldNames) {
        const fieldInfo = stateInfo.fields.get(fieldName)!;
        const defaultValueStr = this.serializeDefaultValue(fieldInfo.defaultValue);
        fieldEntries.push(`    "${fieldName}": { dataType: "${fieldInfo.dataType}", defaultValue: ${defaultValueStr} }`);
      }

      const fieldsContent = fieldEntries.length > 0
        ? `{\n${fieldEntries.join(',\n')}\n    }`
        : '{}';

      stateTypesEntries.push(`  "${viewName}": ${fieldsContent}`);
    }

    const content = `// This file is auto-generated. Do not edit manually.
// Generated by hosanna-tools state-types-generator

export const stateTypes: Record<string, Record<string, { dataType: string; defaultValue: any } | string>> = {
${stateTypesEntries.join(',\n')}
};
`;

    fs.writeFileSync(outputPath, content, 'utf-8');
  }

  /**
   * Serializes a default value to a TypeScript literal string.
   */
  private serializeDefaultValue(value: unknown): string {
    if (value === undefined) {
      return 'undefined';
    }
    if (value === null) {
      return 'null';
    }
    if (typeof value === 'string') {
      return JSON.stringify(value);
    }
    if (typeof value === 'number') {
      return String(value);
    }
    if (typeof value === 'boolean') {
      return String(value);
    }
    if (Array.isArray(value)) {
      // Serialize array with its actual values
      return JSON.stringify(value);
    }
    if (typeof value === 'object') {
      return '{}';
    }
    return 'undefined';
  }

  /**
   * Clears all collected state information.
   */
  clear(): void {
    this.viewStates.clear();
  }

  /**
   * Gets the number of views collected.
   */
  getViewCount(): number {
    return this.viewStates.size;
  }
}

