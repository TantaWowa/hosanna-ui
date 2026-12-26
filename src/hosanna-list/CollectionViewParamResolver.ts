
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ICollectionViewDataSourceRow } from './CollectionViewAPI';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { getValueByPath } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';


export enum DataSourceParamProtocol {
  DataSource = 'dataSource',
  Row = 'row',
  App = 'app',
  IOC = 'ioc',
  Func = 'func',
}

/**
 * Resolves a single parameter expression from the context.
 * @param expression - The expression to resolve (e.g., "sortOrder", "ioc.AuthService.accessToken").
 * @param context - The resolution context.
 * @returns The resolved value or undefined if not found.
 */
export function resolveParam(
  expression: string,
  dataSource: CollectionViewDataSource,
  dataSourceRow?: ICollectionViewDataSourceRow
): string | number | boolean | undefined {
  if (!expression || !expression.trim()) {
    return undefined;
  }

  const trimmed = expression.trim();

  const param = dataSourceRow?.params?.[expression];
  if (param) {
    return param.value;
  }

  // Extract protocol from expression
  // e.g. dataSource://row.params.sortOrder
  const protocolSeparatorIndex = trimmed.indexOf('://');
  const protocol = (protocolSeparatorIndex === -1 ? trimmed : trimmed.slice(0, protocolSeparatorIndex)) as DataSourceParamProtocol;
  let path = protocolSeparatorIndex === -1 ? undefined : trimmed.slice(protocolSeparatorIndex + 3);

  let context = undefined;
  switch (protocol) {
    case DataSourceParamProtocol.DataSource:
      context = dataSource;
      break;
    case DataSourceParamProtocol.Row: {
      const dotIndex = path !== undefined ? path.indexOf('.') : -1;
      const rowId = path === undefined ? '' : (dotIndex === -1 ? path : path.slice(0, dotIndex));
      path = dotIndex === -1 || path === undefined ? '' : path.slice(dotIndex + 1);
      context = dataSource.getRowById(rowId);
      break;
    }
    case DataSourceParamProtocol.App:
      context = HosannaAppUtils.getApp();
      break;
    case DataSourceParamProtocol.IOC: {
      const dotIndex = path !== undefined ? path.indexOf('.') : -1;
      const iocKey = path === undefined ? '' : (dotIndex === -1 ? path : path.slice(0, dotIndex));
      path = dotIndex === -1 || path === undefined ? '' : path.slice(dotIndex + 1);
      context = AppUtils.resolve(iocKey);
      break;
    }
    case DataSourceParamProtocol.Func: {
      //TODO: implement function resolution
      console.error(`Function resolution not implemented for protocol: ${protocol}, ${expression}`);
      return undefined;
    }
    default:
      console.error(`Unknown protocol: ${protocol}, ${expression}`);
      return undefined;
  }

  if (!context) {
    console.error(`Context not found for protocol: ${protocol}, ${expression}`);
    return undefined;
  }

  // return getPath(context, path);
  return getValueByPath(context, path ?? '');
}

/**
 * Substitutes {{...}} expressions in a string with resolved values.
 * @param template - The template string with {{...}} expressions.
 * @param context - The resolution context.
 * @returns The string with all expressions substituted.
 */
export function substituteParams(template: string, dataSource: CollectionViewDataSource,
  dataSourceRow?: ICollectionViewDataSourceRow): string {
  if (!template || typeof template !== 'string') {
    return template;
  }

  if (template.indexOf('{{') === -1) {
    return template;
  }

  // Match {{expression}} patterns
  const regex = /\{\{([^}]*)\}\}/g;
  let result = template;

  // Collect all matches first
  const matches: RegExpExecArray[] = [];
  let match = regex.exec(template);
  while (match !== null) {
    matches.push(match);
    match = regex.exec(template);
  }

  // Process each match
  for (let i = 0; i < matches.length; i++) {
    const matchItem = matches[i];

    const fullMatch = matchItem[0]; // {{expression}}
    const expression = matchItem[1]; // expression

    const resolved = resolveParam(expression, dataSource, dataSourceRow);
    const replacement = resolved !== undefined ? String(resolved) : '';

    // Replace only the first occurrence to avoid infinite loops
    result = result.replace(fullMatch, replacement);
  }

  return result;
}

/**
 * Recursively resolves {{...}} expressions in objects, arrays, and strings.
 * @param value - The value to resolve (can be string, object, array, or primitive).
 * @param dataSource - The data source for resolution context.
 * @param dataSourceRow - Optional row for resolution context.
 * @returns The value with all expressions substituted.
 */
export function resolveParamsRecursive(
  value: unknown,
  dataSource: CollectionViewDataSource,
  dataSourceRow?: ICollectionViewDataSourceRow
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  // Handle strings - substitute parameters
  if (typeof value === 'string') {
    return substituteParams(value, dataSource, dataSourceRow);
  }

  // Handle arrays - recursively process each element
  if (Array.isArray(value)) {
    const resolvedArray: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      resolvedArray.push(resolveParamsRecursive(value[i], dataSource, dataSourceRow));
    }
    return resolvedArray;
  }

  // Handle objects - recursively process each property value
  if (typeof value === 'object') {
    const resolved: Record<string, unknown> = {};
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      resolved[key] = resolveParamsRecursive(obj[key], dataSource, dataSourceRow);
    }
    return resolved;
  }

  // Handle primitives (number, boolean, etc.) - return as-is
  return value;
}
