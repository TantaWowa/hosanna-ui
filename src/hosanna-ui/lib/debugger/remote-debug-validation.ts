/**
 * Validates inbound remote debug requests (extension sends, client receives).
 * Validation rules mirror extension's validateOutboundMessage - keep in sync.
 */
import { RemoteDebugCommand } from './remote-debug-types';
import type { RemoteDebugRequestPayloadMap } from './remote-debug-payloads';

export interface IValidationResult {
  valid: boolean;
  violations: string[];
}

const LOG_PREFIX = '[RemoteDebugClient]';

function logValidationFailure(
  context: { command: string; violations: string[]; payload?: unknown }
): void {
  const { violations } = context;
  const violationsList = violations.map((v, i) => `    ${i + 1}. ${v}`).join('\n');
  const rawPayload = context.payload;
  let payloadPreview: string;
  try {
    payloadPreview = rawPayload === null || rawPayload === undefined
      ? String(rawPayload)
      // eslint-disable-next-line @hosanna-eslint/no-json-stringify-space
      : JSON.stringify(rawPayload, null, 2);
  } catch {
    payloadPreview = String(rawPayload);
  }
  const payloadBlock = payloadPreview
    .split('\n')
    .map((l) => `    ${l}`)
    .join('\n');

  const header = `${LOG_PREFIX} Inbound validation failed`;
  const commandLine = `  Command: ${context.command}`;
  const violationsBlock = `  Violations:\n${violationsList}`;
  const payloadSection = `  Payload:\n${payloadBlock}`;

  if (__REMOTE_LOGGING__) {
    console.warn(`\n${header}\n${commandLine}\n${violationsBlock}\n${payloadSection}\n`);
  }
}

function hasString(obj: unknown, key: string): boolean {
  return obj !== null && typeof obj === 'object' && typeof (obj as Record<string, unknown>)[key] === 'string';
}

function hasValue(obj: unknown, key: string): boolean {
  return obj !== null && typeof obj === 'object' && key in (obj as Record<string, unknown>);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

const NO_PAYLOAD_COMMANDS: (keyof RemoteDebugRequestPayloadMap)[] = [
  RemoteDebugCommand.GetHsViews,
  RemoteDebugCommand.GetSGViews,
  RemoteDebugCommand.GetCollectionView,
  RemoteDebugCommand.GetFocusedView,
  RemoteDebugCommand.GetRegistry,
  RemoteDebugCommand.GetIOC,
  RemoteDebugCommand.GetInstancePool,
  RemoteDebugCommand.GetDeviceInfo,
  RemoteDebugCommand.GetStyles,
  RemoteDebugCommand.GetGameDebugState,
  RemoteDebugCommand.GetPerfReport,
  RemoteDebugCommand.ResetPerfData,
  RemoteDebugCommand.GetFileSystemTree,
  RemoteDebugCommand.GetFragment,
  RemoteDebugCommand.GetDebugContext,
  RemoteDebugCommand.GetTestStatus,
  RemoteDebugCommand.GetAppStructure,
  RemoteDebugCommand.GetFocusGraph,
  RemoteDebugCommand.CaptureScreenshot,
  RemoteDebugCommand.ReloadPage,
  RemoteDebugCommand.GetTextToSpeech,
  RemoteDebugCommand.ClearRegistry,
  RemoteDebugCommand.StopHighlighting,
  RemoteDebugCommand.StartHighlighting,
  RemoteDebugCommand.HideSelectedElementHighlight,
  RemoteDebugCommand.ToggleTextToSpeech,
  RemoteDebugCommand.PauseTextToSpeech,
  RemoteDebugCommand.ResumeTextToSpeech,
  RemoteDebugCommand.ClearTextToSpeechQueue,
  RemoteDebugCommand.Connect,
  RemoteDebugCommand.Initial,
  RemoteDebugCommand.SendLogs,
  RemoteDebugCommand.RokuConnected,
  RemoteDebugCommand.SetError,
];

/**
 * Validates inbound request payload has minimum required fields.
 * Returns typed payload when valid. Logs violations on failure.
 */
export function validateInboundRequest<T extends keyof RemoteDebugRequestPayloadMap>(
  command: T,
  parsed: unknown
): { valid: boolean; payload?: RemoteDebugRequestPayloadMap[T]; violations: string[] } {
  const violations: string[] = [];

  if (parsed === undefined || parsed === null) {
    if (NO_PAYLOAD_COMMANDS.includes(command)) {
      return { valid: true, payload: undefined as RemoteDebugRequestPayloadMap[T], violations: [] };
    }
    violations.push(`Payload is required for command ${command}`);
    return { valid: false, violations };
  }

  const p = parsed as Record<string, unknown>;

  switch (command) {
    case RemoteDebugCommand.SelectItem:
      if (!hasValue(p, 'type')) violations.push('SelectItem requires type');
      if (hasValue(p, 'type') && (p.type as string) === 'SG') {
        if (!hasString(p, 'id') && !hasString(p, '_hid')) violations.push('SelectItem with type SG requires id or _hid');
      }
      break;

    case RemoteDebugCommand.HighlightElementByHid: {
      if (p.id === null) break;
      const hasHid = hasString(p, '_hid');
      const hasId = hasString(p, 'id');
      if (!hasHid && !hasId) break; // Allow clear case (no _hid/id)
      if (hasValue(p, 'type') && (p.type as string) === 'SG') {
        if (!hasString(p, 'id')) violations.push('HighlightElementByHid with type SG requires id');
      }
      break;
    }

    case RemoteDebugCommand.GetHsViewByHid:
      if (!hasString(p, '_hid') && !hasString(p, 'id')) violations.push('GetHsViewByHid requires _hid or id');
      if (!hasValue(p, 'path')) violations.push('GetHsViewByHid requires path');
      break;

    case RemoteDebugCommand.GetSGViewById:
      if (!hasString(p, 'id')) violations.push('GetSGViewById requires id');
      if (!hasValue(p, 'path')) violations.push('GetSGViewById requires path');
      break;

    case RemoteDebugCommand.FindSGNodeForHosannaView:
      if (!hasString(p, '_hid')) violations.push('FindSGNodeForHosannaView requires _hid');
      if (!hasValue(p, 'path')) violations.push('FindSGNodeForHosannaView requires path');
      break;

    case RemoteDebugCommand.SetFocusedView:
    case RemoteDebugCommand.SetHibernate:
    case RemoteDebugCommand.SetWakeUp:
      if (!hasString(p, '_hid') && !hasString(p, 'id')) violations.push(`${command} requires _hid or id`);
      break;

    case RemoteDebugCommand.GetCollectionViewDetails:
      if (!hasString(p, '_hid')) violations.push('GetCollectionViewDetails requires _hid');
      if (!hasValue(p, 'path')) violations.push('GetCollectionViewDetails requires path');
      break;

    case RemoteDebugCommand.SetHSFields:
      if (!hasString(p, '_hid')) violations.push('SetHSFields requires _hid');
      if (!hasValue(p, 'path')) violations.push('SetHSFields requires path');
      if (!hasValue(p, 'field')) violations.push('SetHSFields requires field');
      break;

    case RemoteDebugCommand.SetSGFields:
      if (!hasString(p, 'id')) violations.push('SetSGFields requires id');
      if (!hasValue(p, 'path')) violations.push('SetSGFields requires path');
      if (!hasValue(p, 'field')) violations.push('SetSGFields requires field');
      break;

    case RemoteDebugCommand.SetCollectionViewFields:
      if (!hasString(p, '_hid')) violations.push('SetCollectionViewFields requires _hid');
      if (!hasValue(p, 'path')) violations.push('SetCollectionViewFields requires path');
      if (!hasValue(p, 'field')) violations.push('SetCollectionViewFields requires field');
      break;

    case RemoteDebugCommand.SetIoCFields:
      if (!hasString(p, 'id')) violations.push('SetIoCFields requires id');
      if (!hasValue(p, 'path')) violations.push('SetIoCFields requires path');
      if (!hasValue(p, 'field')) violations.push('SetIoCFields requires field');
      break;

    case RemoteDebugCommand.SetHighlightingEnabled:
      if (!hasValue(p, 'enabled')) violations.push('SetHighlightingEnabled requires enabled');
      break;

    case RemoteDebugCommand.SetDebuggerHiddenSubtrees: {
      if (!Array.isArray(p.hiddenRootHids)) {
        violations.push('SetDebuggerHiddenSubtrees requires hiddenRootHids (array)');
      } else {
        const arr = p.hiddenRootHids as unknown[];
        for (let i = 0; i < arr.length; i++) {
          if (typeof arr[i] !== 'string') {
            violations.push('SetDebuggerHiddenSubtrees hiddenRootHids must be strings');
            break;
          }
        }
      }
      break;
    }

    case RemoteDebugCommand.GetIoCDetails:
      if (!hasValue(p, 'id')) violations.push('GetIoCDetails requires id');
      if (!hasValue(p, 'path')) violations.push('GetIoCDetails requires path');
      break;

    case RemoteDebugCommand.SendEvent:
      if (!hasString(p, 'type')) violations.push('SendEvent requires type');
      if (!hasValue(p, 'data')) violations.push('SendEvent requires data');
      break;

    case RemoteDebugCommand.SetSceneOverflow:
      if (!hasValue(p, 'value')) violations.push('SetSceneOverflow requires value');
      break;

    case RemoteDebugCommand.UpdateRegistry:
      if (!hasValue(p, 'key')) violations.push('UpdateRegistry requires key');
      if (!hasValue(p, 'value')) violations.push('UpdateRegistry requires value');
      break;

    case RemoteDebugCommand.RemoveRegistry:
      if (!hasValue(p, 'key')) violations.push('RemoveRegistry requires key');
      break;

    case RemoteDebugCommand.AddRegistryItem:
      if (!hasValue(p, 'key')) violations.push('AddRegistryItem requires key');
      if (!hasValue(p, 'value')) violations.push('AddRegistryItem requires value');
      break;

    case RemoteDebugCommand.GetCollectionViewDetailsByIndex:
      if ((p.type as string) === 'collectionView') {
        if (!hasString(p, '_hid')) violations.push('GetCollectionViewDetailsByIndex with type collectionView requires _hid');
        if (!hasValue(p, 'path')) violations.push('GetCollectionViewDetailsByIndex requires path');
      } else {
        if (typeof p.index !== 'number') violations.push('GetCollectionViewDetailsByIndex requires index (number)');
        if (!hasValue(p, 'path')) violations.push('GetCollectionViewDetailsByIndex requires path');
        if (!hasValue(p, 'type')) violations.push('GetCollectionViewDetailsByIndex requires type');
      }
      break;

    case RemoteDebugCommand.SetCollectionViewFieldsByIndex:
      if ((p.type as string) === 'collectionView') {
        if (!hasString(p, '_hid')) violations.push('SetCollectionViewFieldsByIndex with type collectionView requires _hid');
        if (!hasValue(p, 'path')) violations.push('SetCollectionViewFieldsByIndex requires path');
        if (!hasValue(p, 'field')) violations.push('SetCollectionViewFieldsByIndex requires field');
        if (!hasValue(p, 'value')) violations.push('SetCollectionViewFieldsByIndex requires value');
      } else {
        if (typeof p.index !== 'number') violations.push('SetCollectionViewFieldsByIndex requires index (number)');
        if (!hasValue(p, 'path')) violations.push('SetCollectionViewFieldsByIndex requires path');
        if (!hasValue(p, 'field')) violations.push('SetCollectionViewFieldsByIndex requires field');
        if (!hasValue(p, 'value')) violations.push('SetCollectionViewFieldsByIndex requires value');
        if (!hasValue(p, 'type')) violations.push('SetCollectionViewFieldsByIndex requires type');
      }
      break;

    case RemoteDebugCommand.HighlightItem:
      if (typeof p.x !== 'number') violations.push('HighlightItem requires x (number)');
      if (typeof p.y !== 'number') violations.push('HighlightItem requires y (number)');
      break;

    case RemoteDebugCommand.HighlightItemSelect:
      if (typeof p.x !== 'number') violations.push('HighlightItemSelect requires x (number)');
      if (typeof p.y !== 'number') violations.push('HighlightItemSelect requires y (number)');
      if (typeof p.isParent !== 'boolean') violations.push('HighlightItemSelect requires isParent (boolean)');
      break;

    case RemoteDebugCommand.GetFragmentChildMappedProperties:
      if (!hasString(p, '_hid')) violations.push('GetFragmentChildMappedProperties requires _hid');
      break;

    case RemoteDebugCommand.PostToDevice:
      if (!hasString(p, 'type')) violations.push('PostToDevice requires type');
      if (!hasString(p, 'deviceIp')) violations.push('PostToDevice requires deviceIp');
      if (!hasString(p, 'query')) violations.push('PostToDevice requires query');
      break;

    case RemoteDebugCommand.SimulateKeyEvent:
      if (!hasValue(p, 'type')) violations.push('SimulateKeyEvent requires type');
      if (!hasValue(p, 'data')) violations.push('SimulateKeyEvent requires data');
      break;

    case RemoteDebugCommand.SendKeyEvent:
      if (!hasString(p, 'key')) violations.push('SendKeyEvent requires key (string)');
      if (typeof (p as { pressed?: boolean }).pressed !== 'boolean') violations.push('SendKeyEvent requires pressed (boolean)');
      break;

    case RemoteDebugCommand.SendTouchSequence: {
      const events = p.events;
      const coordinateSpace = p.coordinateSpace;
      if (coordinateSpace !== undefined && (typeof coordinateSpace !== 'string' || coordinateSpace !== 'scene')) {
        violations.push('SendTouchSequence coordinateSpace must be "scene"');
      }
      if (p.pointerId !== undefined && (!Number.isInteger(p.pointerId) || (p.pointerId as number) < 0)) {
        violations.push('SendTouchSequence pointerId must be a non-negative integer');
      }
      if (p.pointerType !== undefined && (typeof p.pointerType !== 'string' || p.pointerType.length === 0)) {
        violations.push('SendTouchSequence pointerType must be a non-empty string');
      }
      if (!Array.isArray(events) || events.length === 0) {
        violations.push('SendTouchSequence requires at least one event');
        break;
      }
      if (events.length > 512) {
        violations.push('SendTouchSequence supports at most 512 events');
      }
      let previousAtMs = -1;
      for (let index = 0; index < events.length; index++) {
        const event = events[index] as Record<string, unknown>;
        const phase = event?.phase;
        if (phase !== 'start' && phase !== 'move' && phase !== 'end' && phase !== 'cancel') {
          violations.push(`SendTouchSequence event ${index} has an invalid phase`);
        }
        if (!isFiniteNumber(event?.x)) violations.push(`SendTouchSequence event ${index} requires finite x`);
        if (!isFiniteNumber(event?.y)) violations.push(`SendTouchSequence event ${index} requires finite y`);
        if (!isFiniteNumber(event?.atMs) || event.atMs < 0) {
          violations.push(`SendTouchSequence event ${index} requires non-negative finite atMs`);
        } else {
          if (event.atMs < previousAtMs) {
            violations.push('SendTouchSequence event atMs values must be monotonic');
          }
          previousAtMs = event.atMs;
        }
        if (index === 0 && phase !== 'start') {
          violations.push('SendTouchSequence first event must have phase "start"');
        } else if (index > 0 && index < events.length - 1 && phase !== 'move') {
          violations.push(`SendTouchSequence intermediate event ${index} must have phase "move"`);
        }
        if (index === events.length - 1 && phase !== 'end' && phase !== 'cancel') {
          violations.push('SendTouchSequence last event must have phase "end" or "cancel"');
        }
      }
      if (previousAtMs > 30_000) {
        violations.push('SendTouchSequence duration must not exceed 30000ms');
      }
      break;
    }

    case RemoteDebugCommand.GetFileSystemEntry:
    case RemoteDebugCommand.ReadFileSystemFile:
    case RemoteDebugCommand.DeleteFileSystemEntry:
      if (!hasString(p, 'path')) violations.push(`${command} requires path`);
      break;

    case RemoteDebugCommand.RenameFileSystemEntry:
      if (!hasString(p, 'fromPath')) violations.push('RenameFileSystemEntry requires fromPath');
      if (!hasString(p, 'toPath')) violations.push('RenameFileSystemEntry requires toPath');
      break;

    default:
      break;
  }

  const valid = violations.length === 0;
  if (!valid) {
    logValidationFailure({ command, violations, payload: parsed });
  }
  return {
    valid,
    payload: valid ? (parsed as RemoteDebugRequestPayloadMap[T]) : undefined,
    violations,
  };
}

/**
 * Validates outbound response payload (client sends, extension receives).
 * Mirrors extension's validateInboundMessage. Call in dev only - logs violations but does not block send.
 */
export function validateOutboundResponse(
  command: import('./remote-debug-types').RemoteDebugCommand,
  data: unknown
): IValidationResult {
  const violations: string[] = [];
  const cmd = command as string;

  if (data === null || data === undefined) {
    return { valid: true, violations: [] };
  }

  const p = data as Record<string, unknown>;
  const hasHidOrId = (): boolean =>
    (typeof p._hid === 'string' && p._hid.length > 0) ||
    (typeof p.id === 'string' && p.id.length > 0);
  const hasDataOrRoot = (): boolean => {
    if (p.data !== undefined && p.data !== null) return true;
    const keys = Object.keys(p).filter((k) => !['isFullObject', 'errorsData'].includes(k));
    return keys.length > 0;
  };

  switch (cmd) {
    case 'GetHsViews':
    case 'GetSGViews':
      if (!hasDataOrRoot() && !Array.isArray(p)) violations.push(`${cmd} response requires data or array`);
      break;
    case 'GetHsViewByHid':
    case 'GetSGViewById':
    case 'FindSGNodeForHosannaView':
      if (!hasDataOrRoot()) violations.push(`${cmd} response requires data or root object`);
      break;
    case 'GetFocusedView':
      if (!hasHidOrId() && p.id === undefined && p._hid === undefined)
        violations.push('GetFocusedView response requires _hid or id');
      break;
    case 'SetError':
      if (!('error' in p) && !('message' in p) && !('msg' in p) && !('text' in p))
        violations.push('Error response requires error, message, msg, or text');
      break;
    case 'GetInstancePool':
      if (!Array.isArray(p.properties)) violations.push('GetInstancePool response requires properties array');
      break;
    case 'GetDeviceInfo':
      if (!('hosanna' in p) || typeof p.hosanna !== 'object') violations.push('GetDeviceInfo response requires hosanna object');
      break;
    case 'RokuConnected':
      if (!('appId' in p) || !('appName' in p)) violations.push('RokuConnected response requires appId and appName');
      break;
    default:
      break;
  }

  const valid = violations.length === 0;
  if (!valid) {
    logValidationFailure({ command: cmd, violations, payload: data });
  }
  return { valid, violations };
}
