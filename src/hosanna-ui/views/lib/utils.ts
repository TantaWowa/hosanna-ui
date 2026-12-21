// Array comparison helper

import { ISGNGroup, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '../../async/AsyncApi';
import { BaseView } from './BaseView';
import { ViewState } from './view-api';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function arraysEqual(arr1: any[], arr2: any[]): boolean {
  if (!arr2 || arr1.length !== arr2.length) return false;
  for (let i = 0; i < arr1.length; i++) {
    if (!deepEqual(arr1[i], arr2[i])) return false;
  }
  return true;
}

// Deep object comparison helper (browser-safe, transpilable)
export function deepEqual(obj1: JsonData, obj2: JsonData, depth = 0, maxDepth = 10): boolean {
  // Prevent stack overflow in browser and Roku
  if (depth > maxDepth) {
    console.warn(`Deep equal exceeded max depth (${maxDepth})`);
    return true; // Assume equal to avoid crash
  }

  //FIXME - no quick way to do this on roku...
  // Same reference or identical primitives

  //FIXME - this does not work on older devices
  // TODO: Roku-specific optimization (uncomment if ready to test and use)
  hs_native_roku(`
    if m.__hs_roUtils = invalid
      m.__hs_roUtils = hs_createRoUtils()
    end if
    if m.__hs_roUtils.IsSameObject(obj1, obj2)
      return true
    end if
    `);
  // hs:exclude-from-platform roku
  if (obj1 === obj2) return true;
  // Type mismatch or null/undefined
  if (typeof obj1 !== 'object' || obj1 == null || typeof obj2 !== 'object' || obj2 == null) {
    return false;
  }

  // Roku Object.keys(roArray) is empty, so arrays must stay on the typed array
  // path. arraysEqual also preserves the pre-existing nested-array semantics.
  const obj1IsArray = Array.isArray(obj1);
  const obj2IsArray = Array.isArray(obj2);
  if (obj1IsArray || obj2IsArray) {
    if (!obj1IsArray || !obj2IsArray) {
      return false;
    }
    return arraysEqual(
      obj1 as unknown as JsonData[],
      obj2 as unknown as JsonData[]
    );
  }

  // Get keys (works in browser, transpiles to Roku)
  const keys1 = Object.keys(obj1);
  const keys2 = Object.keys(obj2);

  if (keys1.length !== keys2.length) return false;

  // Most state objects are created from the same shape, so their key order
  // already matches. If it does not, build a prefixed lookup once rather than
  // scanning keys2 for every key (O(n²)). The prefix keeps names such as
  // "__proto__", "constructor", and "hasOwnProperty" safe in a plain record.
  let keysMatchByIndex = true;
  for (let i = 0; i < keys1.length; i++) {
    if (keys1[i] !== keys2[i]) {
      keysMatchByIndex = false;
      break;
    }
  }

  if (!keysMatchByIndex) {
    const keys2Lookup: Record<string, boolean> = {};
    for (let i = 0; i < keys2.length; i++) {
      keys2Lookup[`#${keys2[i]}`] = true;
    }
    for (let i = 0; i < keys1.length; i++) {
      if (!keys2Lookup[`#${keys1[i]}`]) {
        return false;
      }
    }
  }

  for (let i = 0; i < keys1.length; i++) {
    const key = keys1[i];
    // Read each child once. Besides avoiding repeated property access, this
    // prevents getters from running several times during one comparison.
    const value1 = obj1[key];
    const value2 = obj2[key];
    if (!deepEqual(value1, value2, depth + 1, maxDepth)) {
      return false;
    }
  }
  return true;
}

export function getLayoutChildren(children: BaseView<ViewState, ISGNGroup>[]): BaseView<ViewState, ISGNGroup>[] {
  const result = [];
  for (const child of children) {
    if (child.includeInLayout) {
      result.push(child);
    }
  }
  return result;
}

/**
 * Incredibly, roku's find Node is not safe when a node has the same name, in a different hiearchy
 * @param key Incre
 */
export function findNode<T extends ISGNGroup>(root: ISGNNode, key: string): T | undefined {
  // hs:disable-next-line HS-1076
  return root.findNode(key) as T | undefined;
}

// Recursive helper placed at top-level (no nested function)
function _collectChildrenById(
  node: ISGNGroup,
  includeRoot: boolean,
  map: Record<string, ISGNGroup>,
  isRoot: boolean
) {
  if ((!isRoot || includeRoot) && node.id) {
    if (map[node.id]) {
      console.warn(`Duplicate child id detected while building fragment view tree: ${node.id}`);
      console.warn('Existing node will be overwritten in the map.');
    }
    map[node.id] = node;
  }

  const childCount = node.getChildCount?.();
  if (childCount && childCount > 0) {
    const children = node.getChildren(-1, 0) as ISGNGroup[];
    for (let i = 0; i < children.length; i++) {
      _collectChildrenById(children[i], includeRoot, map, false);
    }
  }
}

export function mapChildrenById(root: ISGNGroup, includeRoot = false): Record<string, ISGNGroup> {
  const map: Record<string, ISGNGroup> = {};
  _collectChildrenById(root, includeRoot, map, true);
  return map;
}

export function safeParseInt(string: string, radix?: number): number {
  // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
  const intValue = parseInt(string, radix);
  if (isNaN(intValue)) {
    return 0;
  }
  return intValue;
}

/**
 * wrapper for parseFloat that returns 0 if the value is not a number.
 * @param value The value to parse.
 * @returns The parsed float or 0 if the value is not a number.
 */
export function safeParseFloat(value: unknown): number {
  if (!value) {
    return 0;
  }
  // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
  const floatValue = parseFloat(value as string);
  if (isNaN(floatValue)) {
    return 0;
  }
  return floatValue;
}

export interface ParsedConstraintOptions {
  [key: string]: string | number;
}

export type ParsedConstraintArg = string | number | ParsedConstraintOptions;

const CONSTRAINT_NUMBER = /^-?(?:\d+|\d*\.\d+)$/;

export function splitConstraintArgs(argsString: string): string[] {
  // Only quoted values and option objects can contain embedded commas.
  if (argsString.length > 0 && !argsString.includes('{') && !argsString.includes('"') && !argsString.includes("'")) {
    const parts = argsString.split(',');
    for (let i = 0; i < parts.length; i++) {
      parts[i] = parts[i].trim();
    }
    return parts;
  }

  const args: string[] = [];
  let current = '';
  let quote = '';
  let objectDepth = 0;

  for (let i = 0; i < argsString.length; i++) {
    const char = argsString.charAt(i);
    if ((char === '"' || char === "'") && (i === 0 || argsString.charAt(i - 1) !== '\\')) {
      quote = quote === char ? '' : quote === '' ? char : quote;
      current += char;
    } else if (char === ',' && quote === '' && objectDepth === 0) {
      args.push(current.trim());
      current = '';
    } else {
      if (quote === '') {
        if (char === '{') {
          objectDepth++;
        } else if (char === '}' && objectDepth > 0) {
          objectDepth--;
        }
      }
      current += char;
    }
  }

  args.push(current.trim());
  return args;
}

export function parseConstraintArg(arg: string): ParsedConstraintArg {
  const trimmedArg = arg.trim();
  const first = trimmedArg.charAt(0);
  if (first === '{' && trimmedArg.endsWith('}')) {
    const options: ParsedConstraintOptions = {};
    const body = trimmedArg.slice(1, -1).trim();
    if (body === '') {
      return options;
    }
    const entries = splitConstraintArgs(body);
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const separatorIndex = entry.indexOf(':');
      if (separatorIndex <= 0) {
        options[entry.trim()] = '';
      } else {
        const key = entry.slice(0, separatorIndex).trim();
        const value = parseConstraintArg(entry.slice(separatorIndex + 1).trim());
        options[key] = typeof value === 'number' ? value : String(value);
      }
    }
    return options;
  }
  if ((first === "'" || first === '"') && trimmedArg.endsWith(first)) {
    return trimmedArg.slice(1, -1);
  }
  if (CONSTRAINT_NUMBER.test(trimmedArg)) {
    return safeParseFloat(trimmedArg);
  }
  return trimmedArg;
}

export interface InlineConstraintExpressionRule {
  fn: string;
  args: Array<number | string>;
  options?: {
    priority?: number;
    min?: number;
    max?: number;
  };
}

export function constraintRuleNumberArg(rule: InlineConstraintExpressionRule, index: number, defaultValue: number): number {
  const arg = rule.args[index];
  return typeof arg === 'number' && !isNaN(arg) ? arg : defaultValue;
}

export function createInlineConstraintExpression(rule: InlineConstraintExpressionRule): string {
  const options = formatConstraintOptions(rule.options);
  if (rule.fn === 'pin') {
    const targetRef = String(rule.args[0]);
    const sourceEdge = String(rule.args[1]);
    const targetEdge = String(rule.args[2]);
    const margin = constraintRuleNumberArg(rule, 3, 0);
    return `{{constraint.pin(${sourceEdge}, ${targetRef}.${targetEdge}, ${margin}${options})}}`;
  }
  if (rule.fn === 'fillX' || rule.fn === 'fillY') {
    const startRef = String(rule.args[0]);
    const startEdge = String(rule.args[1]);
    const endRef = String(rule.args[2]);
    const endEdge = String(rule.args[3]);
    const startMargin = constraintRuleNumberArg(rule, 4, 0);
    const endMargin = constraintRuleNumberArg(rule, 5, 0);
    return `{{constraint.${rule.fn}(${startRef}.${startEdge}, ${endRef}.${endEdge}, ${startMargin}, ${endMargin}${options})}}`;
  }
  if (rule.fn === 'inset') {
    const targetRef = String(rule.args[0]);
    const left = constraintRuleNumberArg(rule, 1, 0);
    const top = constraintRuleNumberArg(rule, 2, 0);
    const right = constraintRuleNumberArg(rule, 3, 0);
    const bottom = constraintRuleNumberArg(rule, 4, 0);
    return `{{constraint.inset(${targetRef}, ${left}, ${top}, ${right}, ${bottom}${options})}}`;
  }
  if (rule.fn === 'matchSize') {
    const targetRef = String(rule.args[0]);
    return `{{constraint.matchSize(${targetRef}${options})}}`;
  }
  if (rule.fn === 'matchFrame') {
    const targetRef = String(rule.args[0]);
    const left = constraintRuleNumberArg(rule, 1, 0);
    const top = constraintRuleNumberArg(rule, 2, 0);
    const right = constraintRuleNumberArg(rule, 3, 0);
    const bottom = constraintRuleNumberArg(rule, 4, 0);
    return `{{constraint.matchFrame(${targetRef}, ${left}, ${top}, ${right}, ${bottom}${options})}}`;
  }
  if (rule.fn === 'aspectRatio') {
    const ratio = constraintRuleNumberArg(rule, 0, 1);
    const sourceDimension = rule.args[1];
    if (typeof sourceDimension === 'string' && sourceDimension !== '') {
      return `{{constraint.aspectRatio(${ratio}, "${sourceDimension}"${options})}}`;
    }
    return `{{constraint.aspectRatio(${ratio}${options})}}`;
  }
  return '';
}

function formatConstraintOptions(options: InlineConstraintExpressionRule['options']): string {
  if (!options) {
    return '';
  }
  const entries: string[] = [];
  if (options.priority !== undefined) {
    entries.push(`priority: ${options.priority}`);
  }
  if (options.min !== undefined) {
    entries.push(`min: ${options.min}`);
  }
  if (options.max !== undefined) {
    entries.push(`max: ${options.max}`);
  }
  return entries.length === 0 ? '' : `, { ${entries.join(', ')} }`;
}
