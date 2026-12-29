import { JsonData } from '../async/AsyncApi';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import {
  fragmentPerfInstrumentationActive,
  fragmentPerfWrapApplyDataMap,
} from './FragmentPerfInstrumentation';
import {
  IAppConfig,
  IParsedFunctionMapping,
  ISpecificViewFragmentCallbackHandler,
  IViewFragment,
  IViewFragmentDataMap,
} from '../views/lib/AppConfig';
import { needsRokuRtlTransform, shapeRokuMultiStyleText, shapeRokuRtlText } from './text/RokuRtlTextShaper';

/**
 * Retrieves a value from a nested object or array using a dot-separated path string.
 * Supports array indexing and concatenated keys for complex structures.
 * @template T - The expected return type.
 * @param content - The object or array to traverse.
 * @param path - Dot-separated string representing the path to the desired value.
 * @param defaultValue - Value to return if the path does not exist.
 * @param disableIndexing - If true, disables array indexing in the path.
 * @returns The value at the specified path, or the default value if not found.
 */
export function getPath<T>(content: unknown, path: string, defaultValue: unknown = undefined, disableIndexing: boolean = false): T {
  if (!path) {
    return defaultValue as T;
  }

  let part = content;
  let remaining = path;
  let hasMoreSegments = true;

  while (hasMoreSegments) {
    if (part === undefined || part === null) {
      return defaultValue as T;
    }

    const dotIndex = remaining.indexOf('.');
    hasMoreSegments = dotIndex !== -1;
    const key = hasMoreSegments ? remaining.slice(0, dotIndex) : remaining;

    if (!disableIndexing && !isNaN(Number(key))) {
      // Handle array indexing
      // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
      part = Array.isArray(part) ? part[Number(key)] : undefined;
    } else {
      const partRecord = part as Record<string, unknown>;
      if (__ROKU__) {
        if (typeof part !== 'object' || Array.isArray(part)) {
          return defaultValue as T;
        }
        // AA lookup is case-insensitive; dot assignment can change enumerated key casing.
        // hasOwnProperty lowers to doesExist on Roku, including shadowed data keys.
        if (partRecord.hasOwnProperty(key)) {
          part = partRecord[key];
        } else if (hasMoreSegments) {
          if (partRecord.hasOwnProperty(remaining)) {
            return partRecord[remaining] as T;
          }
          return defaultValue as T;
        } else {
          return defaultValue as T;
        }
      }
      if (!__ROKU__) {
        // Preserve enumerable-own lookup for browser records, including shadowed helpers.
        const partKeys = Object.keys(partRecord);
        if (partKeys.includes(key)) {
          part = partRecord[key];
        } else if (hasMoreSegments) {
          if (partKeys.includes(remaining)) {
            return partRecord[remaining] as T;
          }
          return defaultValue as T;
        } else {
          return defaultValue as T; // Key does not exist at this level
        }
      }
    }

    if (hasMoreSegments) {
      remaining = remaining.slice(dotIndex + 1);
    }
  }

  return (part !== undefined && part !== null ? part : defaultValue) as T;
}

/**
 * View ids that participate in {@link applyDataMap}: non-empty `data` or `fn` sections only.
 * Constraint-only (and view-map-only) nodes remain in `dataMapViewsById` for constraints/computed but are skipped here.
 */
export function getDataMapBindingViewIds(dataMap: IViewFragmentDataMap): string[] {
  const ids = new Set<string>();
  collectBindingIdsFromMapSection(dataMap.data, ids);
  collectBindingIdsFromMapSection(dataMap.fn, ids);
  return Array.from(ids);
}

function collectBindingIdsFromMapSection(section: IViewFragmentDataMap['data'] | undefined, ids: Set<string>): void {
  if (!section) {
    return;
  }
  for (const viewId of Object.keys(section)) {
    const mapping = section[viewId];
    if (mapping != null && typeof mapping === 'object' && !Array.isArray(mapping) && Object.keys(mapping).length > 0) {
      ids.add(viewId);
    }
  }
}

function offsetCoordinate(value: string | number, offset: number): string | number {
  if (typeof value === 'string') return `${value}${offset}`;
  return value + offset;
}

function setDataMapField(fragment: IViewFragment, childId: string, field: string, value: unknown, layoutInputs?: unknown[]): void {
  if (layoutInputs && (field === 'width' || field === 'height' || field === 'translation' || field === 'visible' || field === 'shapeStyleKey')) {
    layoutInputs.push([childId, field, value]);
  }
  const child = fragment.dataMapViewsById![childId];
  if (field === 'uri' && fragment.suspendedPosters) {
    // An explicit URI binding supersedes that Poster's interrupted request.
    // Leave pending artwork on other nodes (such as static logos) intact.
    const pending = fragment.suspendedPosters;
    for (let index = pending.length - 1; index >= 0; index--) {
      if (pending[index].poster.id === childId) pending.splice(index, 1);
    }
    if (pending.length === 0) fragment.suspendedPosters = undefined;
  }
  if (field === 'effectStyleKey' && fragment.applyEffectStyle) {
    fragment.applyEffectStyle(childId, typeof value === 'string' ? value : undefined);
    return;
  }
  if (field === 'shapeStyleKey' && fragment.applyShapeStyle && typeof value === 'string') {
    fragment.applyShapeStyle(childId, value);
    return;
  }
  const boundGeometry = fragment.rokuShapeDataGeometryById?.[childId];
  if (boundGeometry) {
    if ((field === 'width' || field === 'height') && typeof value === 'number') {
      boundGeometry[field] = value;
    } else if (field === 'translation' && Array.isArray(value)) {
      boundGeometry.translation = [value[0], value[1]];
    }
  }
  const shape = fragment.rokuShapesById?.[childId];
  if (shape) {
    if ((field === 'width' || field === 'height') && typeof value === 'number') {
      const size = value + shape.sizeOffset[field === 'width' ? 0 : 1];
      child.setField(field, size);
      child.setField(field === 'width' ? 'loadWidth' : 'loadHeight', size);
      return;
    }
    if (field === 'translation' && Array.isArray(value)) {
      child.setField(field, [
        offsetCoordinate(value[0], shape.translationOffset[0]),
        offsetCoordinate(value[1], shape.translationOffset[1]),
      ]);
      return;
    }
  }
  if (__ROKU__) {
    if (field === 'text' && typeof value === 'string' && needsRokuRtlTransform(value)) {
      const rawSubType = child.subtype();
      const subType = typeof rawSubType === 'string' ? rawSubType.toLowerCase() : '';
      if (subType === 'label' || subType === 'simplelabel' || subType === 'multistylelabel') {
        const appConfig = AppUtils.resolve<IAppConfig>('appConfig', false);
        const readingDirection = appConfig?.getReadingDirection?.();
        const shaped = subType === 'multistylelabel'
          ? shapeRokuMultiStyleText(value, readingDirection)
          : shapeRokuRtlText(value, readingDirection);
        child.setField(field, shaped);
        return;
      }
    }
  }
  child.setField(field, value);
}

/**
 * Applies a data map to a view fragment, setting fields on child views based on the provided content.
 * Iterates only views with `data`/`fn` bindings — not every entry in `dataMapViewsById` (constraint refs stay out of this loop).
 * @param fragment - The view fragment containing data maps and child views.
 * @param content - The data source used to populate the fragment's fields.
 */
function applyDataMapInner(fragment: IViewFragment, content: unknown): void {
  if (!fragment?.dataMapViewsById || !fragment.dataMap) {
    return;
  }
  const fragmentDataMap = fragment.dataMap;
  const layoutInputs: unknown[] | undefined = fragmentDataMap.constraints?.length ? [] : undefined;

  let record: Record<string, unknown> | undefined;
  if (content != null && typeof content === 'object' && !Array.isArray(content)) {
    record = content as Record<string, unknown>;
  }

  const cachedBindingViewIds = fragment.dataMapBindingViewIds;
  const bindingViewIds =
    cachedBindingViewIds !== undefined
      ? cachedBindingViewIds
      : getDataMapBindingViewIds(fragmentDataMap);
  for (const childId of bindingViewIds) {
    const child = fragment.dataMapViewsById[childId];
    if (!child) {
      continue;
    }

    const viewMap = fragmentDataMap.view[childId];

    if (viewMap) {
      // for (const field in viewMap) {
      //Get view values - TODO likely going to be special values
      // child.setField(field, getPath(content, viewMap[field]));
      // }
    }

    const dataMap = fragmentDataMap.data[childId];
    if (dataMap) {
      for (const field in dataMap) {
        const path = dataMap[field] as string;
        let value: unknown;
        // A lowercase ASCII initial rules out numeric paths, including signed and prefixed numbers.
        const initial = path ? path.charCodeAt(0) : -1;
        if (record && initial >= 97 && initial <= 122 && !path.includes('.')) {
          let present = false;
          if (__ROKU__) {
            // Compiles to doesExist, preserving native associative-array key casing rules.
            present = record.hasOwnProperty(path);
          }
          if (!__ROKU__) {
            // Check the own enumerable property without allocating Object.keys for every binding.
            present = Object.prototype.propertyIsEnumerable.call(record, path);
          }
          if (present) value = record[path] ?? undefined;
        } else {
          value = getPath(content, path);
        }
        setDataMapField(fragment, childId, field, value, layoutInputs);
        // console.debug('child is ', child.id, ' and child.parent is ', child.getParent()?.id);
      }
    }

    const fnMap = fragmentDataMap.fn[childId];
    if (fnMap) {
      //Get macro function values - TODO likely going to be special values
      for (const field in fnMap) {
        const funcObj = fnMap[field] as IParsedFunctionMapping;
        const func = fragment.specificViewCallbacks?.[funcObj.funcName] as ISpecificViewFragmentCallbackHandler;
        if (func) {
          const result = func(content as JsonData, child, field, funcObj.args);
          setDataMapField(fragment, childId, field, result, layoutInputs);
        }
      }
    }
  }
  fragment.constraintLayoutBindingSignature = layoutInputs?.length ? JSON.stringify(layoutInputs) : undefined;
  fragment.refreshEffectStyles?.(true);
}

export function applyDataMap(fragment: IViewFragment, content: unknown) {
  if (!fragmentPerfInstrumentationActive()) {
    applyDataMapInner(fragment, content);
    return;
  }
  fragmentPerfWrapApplyDataMap(() => {
    applyDataMapInner(fragment, content);
  });
}

/**
 * Retrieves a value from a nested object or array using a dot-separated path string.
 * Supports array indexing and concatenated keys for complex structures.
 * @template T - The expected return type.
 * @param content - The object or array to traverse.
 * @param path - Dot-separated string representing the path to the desired value.
 * @param defaultValue - Value to return if the path does not exist.
 * @returns The value at the specified path, or the default value if not found.
 */
export function getValueByPath<T = unknown>(content: unknown, path: string, defaultValue: unknown = undefined): T {
  if (!path) {
    return defaultValue as T;
  }

  let part = content;
  let remaining = path;
  let hasMoreSegments = true;

  while (hasMoreSegments) {
    if (part === undefined || part === null) {
      return defaultValue as T;
    }

    const dotIndex = remaining.indexOf('.');
    hasMoreSegments = dotIndex !== -1;
    const key = hasMoreSegments ? remaining.slice(0, dotIndex) : remaining;

    if (!isNaN(Number(key)) && Array.isArray(part)) {
      // Handle array indexing - only if current part is actually an array
      // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
      part = part[Number(key)];
      if (part === undefined) {
        return defaultValue as T;
      }
    } else if (!isNaN(Number(key)) && (typeof part !== 'object' || part === null)) {
      // If trying to access numeric key on primitive (string, number, boolean, null), return default
      return defaultValue as T;
    } else {
      try {
        // Safely access property using bracket notation - works with getters and methods
        part = (part as Record<string, unknown>)[key];
        // Only return default for undefined if we're still traversing (not at final property)
        // Allow null to pass through as it's a valid value
        if (part === undefined && hasMoreSegments) {
          return defaultValue as T;
        }
      } catch {
        // If property access throws an error (e.g., from getter), immediately return default
        return defaultValue as T;
      }
    }

    if (hasMoreSegments) {
      remaining = remaining.slice(dotIndex + 1);
    }
  }

  // Return the value, or default if undefined (but allow null to pass through)
  return (part !== undefined ? part : defaultValue) as T;
}
