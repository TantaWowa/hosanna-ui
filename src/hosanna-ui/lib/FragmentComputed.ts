import { IHosannaDevice, IHosannaDeviceLayoutInfo } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import {
  ComputedFunctionName,
  ComputedValue,
  IComputedVariable,
  IViewFragment,
  IStyleDictionary,
  IViewFragmentDataMap,
} from '../views/lib/AppConfig';
import { ViewStatus } from '../hosanna-api';
import { getPath } from './FragmentUtils';
import { IKeyboardInsetsService } from './keyboard/keyboard-insets-api';
import type { IFragmentConstraintContext } from './FragmentConstraints';
import {
  fragmentPerfInstrumentationActive,
  fragmentPerfWrapApplyFragmentComputed,
} from './FragmentPerfInstrumentation';

export type ComputedValueMap = Record<string, ComputedValue>;

export interface IFragmentComputedContext extends IFragmentConstraintContext {
  viewStatus?: ViewStatus;
}

/**
 * JSON-stable signature of evaluated computed values for constraint layout cache keys.
 */
export function stableComputedSignature(computed: ComputedValueMap): string {
  const keys = Object.keys(computed).sort();
  if (keys.length === 0) {
    return '[]';
  }
  const parts: [string, ComputedValue][] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    parts.push([key, computed[key]]);
  }
  return JSON.stringify(parts);
}

const COMPUTED_PREFIX = 'computed.';
const DATA_PREFIX = 'data.';
const SCREEN_PREFIX = 'screen.';
const SAFE_AREA_PREFIX = 'safeArea.insets.';
const INTERACTION_AREA_PREFIX = 'safeArea.interactionInsets.';
const KEYBOARD_PREFIX = 'keyboard.';
const enum FocusMemoState {
  Visiting = 1,
  False = 2,
  True = 3,
}

export function isComputedReference(value: unknown): value is string {
  return typeof value === 'string' && /^computed\.[A-Za-z_][A-Za-z0-9_.-]*$/.test(value);
}

function fragmentComputedLiteralUsesFocus(value: unknown): boolean {
  if (value === 'focus') {
    return true;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (fragmentComputedLiteralUsesFocus(value[i])) {
        return true;
      }
    }
    return false;
  }
  if (value !== null && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    for (const k in o) {
      if (fragmentComputedLiteralUsesFocus(o[k])) {
        return true;
      }
    }
    return false;
  }
  return false;
}

function fragmentComputedVarUsesFocus(
  name: string,
  byName: Record<string, IComputedVariable>,
  memo: Record<string, FocusMemoState>,
): boolean {
  const state = memo[name];
  if (state === FocusMemoState.Visiting) {
    throw new Error(`Cyclic computed variable dependency involving "${name}"`);
  }
  if (state !== undefined) {
    return state === FocusMemoState.True;
  }
  const v = byName[name];
  if (!v) {
    memo[name] = FocusMemoState.False;
    return false;
  }
  memo[name] = FocusMemoState.Visiting;
  const args = v.args;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (typeof arg === 'string') {
      if (arg === 'focus') {
        memo[name] = FocusMemoState.True;
        return true;
      }
      if (isComputedReference(arg)) {
        const depName = arg.slice(COMPUTED_PREFIX.length);
        if (fragmentComputedVarUsesFocus(depName, byName, memo)) {
          memo[name] = FocusMemoState.True;
          return true;
        }
      }
    } else if (fragmentComputedLiteralUsesFocus(arg)) {
      memo[name] = FocusMemoState.True;
      return true;
    }
  }
  memo[name] = FocusMemoState.False;
  return false;
}

/**
 * Whether fragment computed vars or constraint numeric args transitively reference the `focus` ref.
 * Used to decide if layout cache keys must vary with {@link ViewStatus}.
 */
export function fragmentDataMapReferencesFocus(dataMap?: IViewFragmentDataMap): boolean {
  if (!dataMap) {
    return false;
  }
  const computedList = dataMap.computed;
  const byName: Record<string, IComputedVariable> = {};
  for (let i = 0; i < (computedList?.length ?? 0); i++) {
    const v = computedList![i];
    if (v.name) {
      byName[v.name] = v;
    }
  }

  const memo: Record<string, FocusMemoState> = {};

  for (const name in byName) {
    if (fragmentComputedVarUsesFocus(name, byName, memo)) {
      return true;
    }
  }

  const constraints = dataMap.constraints;
  if (!constraints) {
    return false;
  }
  for (let i = 0; i < constraints.length; i++) {
    const rule = constraints[i];
    const args = rule.args;
    for (let j = 0; j < args.length; j++) {
      const arg = args[j];
      if (typeof arg === 'string' && isComputedReference(arg)) {
        const depName = arg.slice(COMPUTED_PREFIX.length);
        if (fragmentComputedVarUsesFocus(depName, byName, memo)) {
          return true;
        }
      }
    }
  }
  return false;
}

function applyFragmentComputedInner(
  fragment: IViewFragment,
  content?: unknown,
  context?: IFragmentComputedContext
): ComputedValueMap {
  const computedValues = evaluateFragmentComputed(fragment.dataMap?.computed, content, fragment, context);
  fragment.computedValues = computedValues;
  applyComputedViewMap(fragment, computedValues);
  return computedValues;
}

export function applyFragmentComputed(
  fragment: IViewFragment | undefined,
  content?: unknown,
  context?: IFragmentComputedContext
): ComputedValueMap {
  if (!fragment) {
    return {};
  }

  if (!fragmentPerfInstrumentationActive()) {
    return applyFragmentComputedInner(fragment, content, context);
  }

  return fragmentPerfWrapApplyFragmentComputed(() => {
    return applyFragmentComputedInner(fragment, content, context);
  });
}

export function evaluateFragmentComputed(
  computed: IComputedVariable[] | undefined,
  content?: unknown,
  fragment?: IViewFragment,
  context?: IFragmentComputedContext
): ComputedValueMap {
  const values: ComputedValueMap = {};
  if (!computed || computed.length === 0) {
    return values;
  }

  for (let i = 0; i < computed.length; i++) {
    const variable = computed[i];
    if (!variable.name) {
      throw new Error(`Computed variable at index ${i} is missing a name`);
    }
    if (values[variable.name] !== undefined) {
      throw new Error(`Duplicate computed variable "${variable.name}"`);
    }
    values[variable.name] = evaluateComputedVariable(variable, values, content, fragment, context);
  }
  return values;
}

export function resolveComputedReference(
  ref: string,
  computedValues: ComputedValueMap,
  content?: unknown,
  fragment?: IViewFragment,
  context?: IFragmentComputedContext
): ComputedValue {
  if (ref === 'focus') {
    return isFocusedStatus(context?.viewStatus ?? fragment?.viewStatus) ? 1 : 0;
  }
  if (ref === 'cell.width') {
    return numberOrZero(context?.cellWidth);
  }
  if (ref === 'cell.height') {
    return numberOrZero(context?.cellHeight);
  }
  if (ref.startsWith(DATA_PREFIX)) {
    const path = ref.slice(DATA_PREFIX.length);
    const value = getPath<unknown>(content, path);
    if (!isComputedValue(value)) {
      throw new Error(`Computed reference "${ref}" could not be resolved to a primitive value`);
    }
    return value;
  }
  if (ref.startsWith(COMPUTED_PREFIX)) {
    const name = ref.slice(COMPUTED_PREFIX.length);
    if (computedValues[name] === undefined) {
      throw new Error(`Computed reference "${ref}" is missing or declared after its use`);
    }
    return computedValues[name];
  }
  if (
    ref.startsWith(SCREEN_PREFIX) ||
    ref.startsWith(SAFE_AREA_PREFIX) ||
    ref.startsWith(INTERACTION_AREA_PREFIX) ||
    ref.startsWith(KEYBOARD_PREFIX)
  ) {
    return resolveDeviceReference(ref);
  }
  if (isForbiddenGeometryRef(ref)) {
    throw new Error(`Computed variable args cannot reference view geometry "${ref}"`);
  }
  return ref;
}

export function resolveComputedNumberArg(ref: string, computedValues: ComputedValueMap, viewId: string, fn: string): number {
  if (!isComputedReference(ref)) {
    throw new Error(`Constraint "${fn}" on view "${viewId}" expects number arg, got "${ref}"`);
  }
  const name = ref.slice(COMPUTED_PREFIX.length);
  const value = computedValues[name];
  if (typeof value !== 'number') {
    throw new Error(`Constraint "${fn}" on view "${viewId}" computed arg "${ref}" did not resolve to a number`);
  }
  return value;
}

export function substituteComputedReferences<T>(value: T, computedValues?: ComputedValueMap): T {
  if (!computedValues) {
    return value;
  }
  if (isComputedReference(value)) {
    const name = value.slice(COMPUTED_PREFIX.length);
    if (computedValues[name] === undefined) {
      throw new Error(`Computed reference "${value}" is missing`);
    }
    return computedValues[name] as T;
  }
  if (Array.isArray(value)) {
    const result = [];
    for (let i = 0; i < value.length; i++) {
      result.push(substituteComputedReferences(value[i], computedValues));
    }
    return result as T;
  }
  if (typeof value === 'object' && value !== null) {
    const result: IStyleDictionary = {};
    const source = value as IStyleDictionary;
    for (const key in source) {
      result[key] = substituteComputedReferences(source[key], computedValues);
    }
    return result as T;
  }
  return value;
}

function evaluateComputedVariable(
  variable: IComputedVariable,
  computedValues: ComputedValueMap,
  content?: unknown,
  fragment?: IViewFragment,
  context?: IFragmentComputedContext
): ComputedValue {
  const args = [];
  for (let i = 0; i < variable.args.length; i++) {
    args.push(resolveComputedArg(variable.args[i], computedValues, content, fragment, context));
  }

  const fn = variable.fn as string;
  if (fn === ComputedFunctionName.Compare) return computedCompare(variable.name, args);
  if (fn === ComputedFunctionName.Select) return computedSelect(variable.name, args);
  if (fn === ComputedFunctionName.Clamp) return computedClamp(variable.name, args);
  if (fn === ComputedFunctionName.Min) return computedMin(variable.name, args);
  if (fn === ComputedFunctionName.Max) return computedMax(variable.name, args);
  if (fn === ComputedFunctionName.Multiply) return computedMultiply(variable.name, args);
  if (fn === ComputedFunctionName.Add) return computedAdd(variable.name, args);
  if (fn === ComputedFunctionName.Subtract) return computedSubtract(variable.name, args);
  if (fn === ComputedFunctionName.Divide) return computedDivide(variable.name, args);
  throw new Error(`Unknown computed function "${fn}" for "${variable.name}"`);
}

function resolveComputedArg(
  value: ComputedValue,
  computedValues: ComputedValueMap,
  content?: unknown,
  fragment?: IViewFragment,
  context?: IFragmentComputedContext
): ComputedValue {
  if (typeof value !== 'string') {
    return value;
  }
  return resolveComputedReference(value, computedValues, content, fragment, context);
}

function applyComputedViewMap(fragment: IViewFragment, computedValues: ComputedValueMap): void {
  const viewMap = fragment.dataMap?.view;
  if (!viewMap) {
    return;
  }
  for (const viewId in viewMap) {
    const node = fragment.dataMapViewsById?.[viewId] ?? fragment.viewsById?.[viewId];
    if (!node) {
      continue;
    }
    let update: IStyleDictionary | undefined;
    const mappings = viewMap[viewId];
    for (const field in mappings) {
      const value = mappings[field];
      if (isComputedReference(value)) {
        const resolved = resolveComputedReference(value, computedValues);
        if (!update) {
          update = {};
        }
        if (field === 'translation.0' || field === 'translation.1') {
          const currentTranslation = (node as { translation?: [number, number] }).translation;
          const translation = (update.translation as number[] | undefined)
            ?? [currentTranslation?.[0] ?? 0, currentTranslation?.[1] ?? 0];
          translation[field === 'translation.0' ? 0 : 1] = resolved as number;
          update.translation = translation;
        } else {
          update[field] = resolved;
        }
      }
    }
    if (update) {
      node.update(update, true);
    }
  }
}

function computedCompare(name: string, args: ComputedValue[]): boolean {
  assertArity(name, 'compare', args, 3);
  const left = args[0];
  const op = args[1];
  const right = args[2];
  if (typeof op !== 'string') {
    throw new Error(`Computed "${name}" compare operator must be a string`);
  }
  if (op === 'eq' || op === '===') return left === right;
  if (op === 'ne' || op === '!==') return left !== right;
  assertNumber(name, 'compare', left);
  assertNumber(name, 'compare', right);
  if (op === 'gt' || op === '>') return left > right;
  if (op === 'gte' || op === '>=') return left >= right;
  if (op === 'lt' || op === '<') return left < right;
  if (op === 'lte' || op === '<=') return left <= right;
  throw new Error(`Computed "${name}" compare uses unknown operator "${op}"`);
}

function computedSelect(name: string, args: ComputedValue[]): ComputedValue {
  assertArity(name, 'select', args, 3);
  const condition = args[0];
  if (typeof condition !== 'boolean' && typeof condition !== 'number') {
    throw new Error(`Computed "${name}" select condition must be boolean or number`);
  }
  return condition ? args[1] : args[2];
}

function computedClamp(name: string, args: ComputedValue[]): number {
  assertArity(name, 'clamp', args, 3);
  const value = getNumber(name, 'clamp', args[0]);
  const min = getNumber(name, 'clamp', args[1]);
  const max = getNumber(name, 'clamp', args[2]);
  return Math.min(max, Math.max(min, value));
}

function computedMin(name: string, args: ComputedValue[]): number {
  assertMinimumArity(name, 'min', args, 1);
  let result = getNumber(name, 'min', args[0]);
  for (let i = 1; i < args.length; i++) {
    result = Math.min(result, getNumber(name, 'min', args[i]));
  }
  return result;
}

function computedMax(name: string, args: ComputedValue[]): number {
  assertMinimumArity(name, 'max', args, 1);
  let result = getNumber(name, 'max', args[0]);
  for (let i = 1; i < args.length; i++) {
    result = Math.max(result, getNumber(name, 'max', args[i]));
  }
  return result;
}

function computedMultiply(name: string, args: ComputedValue[]): number {
  assertMinimumArity(name, 'multiply', args, 2);
  let result = getNumber(name, 'multiply', args[0]);
  for (let i = 1; i < args.length; i++) {
    result *= getNumber(name, 'multiply', args[i]);
  }
  return result;
}

function computedAdd(name: string, args: ComputedValue[]): number {
  assertMinimumArity(name, 'add', args, 2);
  let result = getNumber(name, 'add', args[0]);
  for (let i = 1; i < args.length; i++) {
    result += getNumber(name, 'add', args[i]);
  }
  return result;
}

function computedSubtract(name: string, args: ComputedValue[]): number {
  assertArity(name, 'subtract', args, 2);
  return getNumber(name, 'subtract', args[0]) - getNumber(name, 'subtract', args[1]);
}

function computedDivide(name: string, args: ComputedValue[]): number {
  assertArity(name, 'divide', args, 2);
  const divisor = getNumber(name, 'divide', args[1]);
  if (divisor === 0) {
    throw new Error(`Computed "${name}" divide cannot divide by zero`);
  }
  return getNumber(name, 'divide', args[0]) / divisor;
}

function resolveDeviceReference(ref: string): number {
  let device: IHosannaDevice | undefined;
  let layout: IHosannaDeviceLayoutInfo | undefined;
  try {
    layout = AppUtils.resolve<IHosannaDeviceLayoutInfo>('deviceLayout', false);
  } catch {
    layout = undefined;
  }
  try {
    device = AppUtils.resolve<IHosannaDevice>('hosannaDevice');
  } catch {
    device = undefined;
  }
  layout = layout ?? device?.layoutInfo;
  if (ref === 'screen.width') {
    return numberOrZero(layout?.designWidth ?? device?.resolutionInfo?.width);
  }
  if (ref === 'screen.height') {
    return numberOrZero(layout?.designHeight ?? device?.resolutionInfo?.height);
  }
  const insets = layout?.safeAreaInsets ?? device?.screenInfo?.safeAreaInsets;
  if (ref === 'safeArea.insets.top') return numberOrZero(layout?.safeAreaTop ?? insets?.top);
  if (ref === 'safeArea.insets.right') return numberOrZero(layout?.safeAreaRight ?? insets?.right);
  if (ref === 'safeArea.insets.bottom') return numberOrZero(layout?.safeAreaBottom ?? insets?.bottom);
  if (ref === 'safeArea.insets.left') return numberOrZero(layout?.safeAreaLeft ?? insets?.left);
  const interactionInsets = device?.screenInfo?.interactionInsets ?? insets;
  if (ref === 'safeArea.interactionInsets.top') return numberOrZero(interactionInsets?.top);
  if (ref === 'safeArea.interactionInsets.right') return numberOrZero(interactionInsets?.right);
  if (ref === 'safeArea.interactionInsets.bottom') return numberOrZero(interactionInsets?.bottom);
  if (ref === 'safeArea.interactionInsets.left') return numberOrZero(interactionInsets?.left);
  if (ref.startsWith(KEYBOARD_PREFIX)) {
    return resolveKeyboardReference(ref);
  }
  throw new Error(`Unknown computed reference "${ref}"`);
}

/**
 * Resolves `keyboard.*` computed refs from the keyboard insets service.
 * `keyboard.visible` resolves numerically (1/0) so it composes with select/multiply on BrightScript.
 */
function resolveKeyboardReference(ref: string): number {
  let service: IKeyboardInsetsService | undefined;
  try {
    service = AppUtils.resolve<IKeyboardInsetsService>('keyboardInsetsService');
  } catch {
    service = undefined;
  }
  if (ref === 'keyboard.height') {
    return numberOrZero(service?.state.height);
  }
  if (ref === 'keyboard.insets.bottom') {
    return numberOrZero(service?.state.insets.bottom);
  }
  if (ref === 'keyboard.visible') {
    return service?.state.visible ? 1 : 0;
  }
  throw new Error(`Unknown computed reference "${ref}"`);
}

function isFocusedStatus(status: ViewStatus | undefined): boolean {
  return status === ViewStatus.Focused || status === ViewStatus.FocusSelected;
}

function isForbiddenGeometryRef(value: string): boolean {
  if (value === 'cell') {
    return true;
  }
  if (!value.includes('.')) {
    return false;
  }
  return !value.startsWith(DATA_PREFIX) &&
    !value.startsWith(COMPUTED_PREFIX) &&
    !value.startsWith(SCREEN_PREFIX) &&
    !value.startsWith(SAFE_AREA_PREFIX) &&
    !value.startsWith(INTERACTION_AREA_PREFIX) &&
    !value.startsWith(KEYBOARD_PREFIX) &&
    value !== 'cell.width' &&
    value !== 'cell.height';
}

function assertArity(name: string, fn: string, args: ComputedValue[], expected: number): void {
  if (args.length !== expected) {
    throw new Error(`Computed "${name}" ${fn} expects ${expected} args, got ${args.length}`);
  }
}

function assertMinimumArity(name: string, fn: string, args: ComputedValue[], expected: number): void {
  if (args.length < expected) {
    throw new Error(`Computed "${name}" ${fn} expects at least ${expected} args, got ${args.length}`);
  }
}

function assertNumber(name: string, fn: string, value: ComputedValue): asserts value is number {
  if (typeof value !== 'number' || !isFinite(value)) {
    throw new Error(`Computed "${name}" ${fn} expects numeric args`);
  }
}

function getNumber(name: string, fn: string, value: ComputedValue): number {
  assertNumber(name, fn, value);
  return value;
}

function isComputedValue(value: unknown): value is ComputedValue {
  return typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean';
}

function numberOrZero(value: unknown): number {
  return typeof value === 'number' && isFinite(value) ? value : 0;
}
