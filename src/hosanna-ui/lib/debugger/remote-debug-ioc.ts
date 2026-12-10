/**
 * Remote Debug - IoC (Inversion of Control) container panel
 *
 * Serializes and updates the global IoC container for remote debugging.
 */

import { JsonData } from '../../async/AsyncApi';
import { deepCopySafe, safe_get_path, safe_set_path } from './remote-debug-utils';

export function getRemoteIoCDataTree(): JsonData {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-ioc] getRemoteIoCDataTree');
  }
  const globalAA = GetGlobalAA();
  const container = globalAA.__hs_container;
  const data = Object.keys(container)
    .sort()
    .map((key) => ({ id: key }));
  return data;
}

export function getRemoteIoCDataById(body: { id: string; path: string }): JsonData {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-ioc] getRemoteIoCDataById', { id: body.id, path: body.path });
  }
  const globalAA = GetGlobalAA();
  const container = globalAA.__hs_container as JsonData;
  const rootObj = container?.[body.id];
  if (rootObj === undefined) {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-ioc] getRemoteIoCDataById not found:', body.id);
    }
    return { _error: 'Not found', _id: body.id };
  }
  try {
    const target = safe_get_path(body.path, rootObj);
    return deepCopySafe(target, 0, 2) as JsonData;
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-ioc] getRemoteIoCDataById serialization error:', e);
    }
    return { _error: 'Serialization failed', _id: body.id };
  }
}

export function updateIoCField(body: { id: string; path: string; field: string; value: unknown }): JsonData {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-ioc] updateIoCField', { id: body.id, path: body.path, field: body.field });
  }
  const globalAA = GetGlobalAA();
  const container = globalAA.__hs_container as JsonData;
  const rootObj = container[body.id as string];
  if (!rootObj) {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-ioc] updateIoCField root object not found:', body.id);
    }
    return { isOk: false, sourceCommand: body };
  }
  safe_set_path(body.path, body.field, body.value, rootObj);
  return { isOk: true, sourceCommand: body };
}
