import { WebSocketMessageEnum } from '../types';

export interface IValidationResult {
  valid: boolean;
  violations: string[];
}

const LOG_PREFIX = '[Hosanna Extension]';

function logValidationFailure(
  direction: 'Outbound' | 'Inbound',
  context: { messageType?: string; command?: string; violations: string[]; payload?: unknown; parsedMessage?: unknown }
): void {
  const { violations } = context;
  const violationsList = violations.map((v, i) => `    ${i + 1}. ${v}`).join('\n');
  const rawPayload = context.payload !== undefined ? context.payload : context.parsedMessage;
  let payloadPreview: string;
  try {
    payloadPreview = rawPayload === null || rawPayload === undefined
      ? String(rawPayload)
      : JSON.stringify(rawPayload, null, 2);
  } catch {
    payloadPreview = String(rawPayload);
  }
  const payloadBlock = payloadPreview
    .split('\n')
    .map((l) => `    ${l}`)
    .join('\n');

  const header = `${LOG_PREFIX} ${direction} validation failed`;
  const commandLine = context.messageType
    ? `  Message type: ${context.messageType}`
    : context.command
      ? `  Command: ${context.command}`
      : '';
  const violationsBlock = `  Violations:\n${violationsList}`;
  const payloadSection = `  Payload/Message:\n${payloadBlock}`;

  console.warn(`\n${header}\n${commandLine}\n${violationsBlock}\n${payloadSection}\n`);
}

function hasString(obj: unknown, key: string): boolean {
  return obj !== null && typeof obj === 'object' && typeof (obj as Record<string, unknown>)[key] === 'string';
}

function hasValue(obj: unknown, key: string): boolean {
  return obj !== null && typeof obj === 'object' && key in (obj as Record<string, unknown>);
}

/**
 * Validates outbound payload has minimum required fields before sending.
 * Logs violations clearly on failure.
 */
export function validateOutboundMessage(
  messageType: WebSocketMessageEnum,
  payload: unknown
): IValidationResult {
  const violations: string[] = [];

  if (payload === undefined || payload === null) {
    // No-payload messages - allow
    const noPayloadTypes: WebSocketMessageEnum[] = [
      WebSocketMessageEnum.Connect,
      WebSocketMessageEnum.Initial,
      WebSocketMessageEnum.ServerError,
      WebSocketMessageEnum.Status,
      WebSocketMessageEnum.GetHsViews,
      WebSocketMessageEnum.GetSGViews,
      WebSocketMessageEnum.GetCollectionView,
      WebSocketMessageEnum.GetFocusedView,
      WebSocketMessageEnum.GetRegistry,
      WebSocketMessageEnum.GetIOC,
      WebSocketMessageEnum.GetFragment,
      WebSocketMessageEnum.GetDebugContext,
      WebSocketMessageEnum.GetAppStructure,
      WebSocketMessageEnum.GetTestStatus,
      WebSocketMessageEnum.VerifyOnScreen,
      WebSocketMessageEnum.GetFocusGraph,
      WebSocketMessageEnum.GetFocusResolutionTrace,
      WebSocketMessageEnum.GetNativeViewHierarchy,
      WebSocketMessageEnum.CaptureScreenshot,
      WebSocketMessageEnum.ReloadPage,
      WebSocketMessageEnum.GetGameDebugState,
      WebSocketMessageEnum.GetGameControllerPairingState,
      WebSocketMessageEnum.OpenGameControllerPopup,
      WebSocketMessageEnum.CloseGameControllerPopup,
      WebSocketMessageEnum.ResetGameControllerPairings,
      WebSocketMessageEnum.GetRenderTrace,
      WebSocketMessageEnum.GetPerfReport,
      WebSocketMessageEnum.ResetPerfData,
      WebSocketMessageEnum.GetCVRowLifecycleTrace,
      WebSocketMessageEnum.GetRenderFrequencyTrace,
      WebSocketMessageEnum.GetInstancePool,
      WebSocketMessageEnum.GetDeviceInfo,
      WebSocketMessageEnum.GetStyles,
      WebSocketMessageEnum.GetFileSystemTree,
      WebSocketMessageEnum.GetTextToSpeech,
      WebSocketMessageEnum.ClearRegistry,
      WebSocketMessageEnum.StopHighlighting,
      WebSocketMessageEnum.StartHighlighting,
      WebSocketMessageEnum.HideSelectedElementHighlight,
      WebSocketMessageEnum.ToggleTextToSpeech,
      WebSocketMessageEnum.PauseTextToSpeech,
      WebSocketMessageEnum.ResumeTextToSpeech,
      WebSocketMessageEnum.ClearTextToSpeechQueue,
    ];
    if (noPayloadTypes.includes(messageType)) {
      return { valid: true, violations: [] };
    }
    violations.push(`Payload is required for message type ${messageType}`);
    return { valid: false, violations };
  }

  const p = payload as Record<string, unknown>;

  switch (messageType) {
    case WebSocketMessageEnum.SelectItem:
      if (!hasString(p, '_hid')) violations.push('SelectItem requires _hid');
      if (!hasString(p, 'id')) violations.push('SelectItem requires id');
      if (!hasValue(p, 'type')) violations.push('SelectItem requires type');
      break;

    case WebSocketMessageEnum.HighlightElementByHid: {
      // Clear case: id: null is valid
      if (p.id === null) break;
      const hasHid = hasString(p, '_hid');
      const hasId = hasString(p, 'id');
      if (!hasHid && !hasId) violations.push('HighlightElementByHid requires _hid or id (or id: null to clear)');
      if (hasValue(p, 'type') && (p.type === 'HS' || p.type === 'SG')) {
        if (!hasString(p, '_hid')) violations.push('HighlightElementByHid with type HS/SG requires _hid');
        if (!hasString(p, 'id')) violations.push('HighlightElementByHid with type HS/SG requires id');
      }
      break;
    }

    case WebSocketMessageEnum.GetHsViewByHid: {
      if (!hasString(p, '_hid') && !hasString(p, 'id')) violations.push('GetHsViewByHid requires _hid or id');
      if (!hasValue(p, 'path')) violations.push('GetHsViewByHid requires path');
      break;
    }

    case WebSocketMessageEnum.GetSGViewById:
      if (!hasString(p, 'id')) violations.push('GetSGViewById requires id');
      if (!hasValue(p, 'path')) violations.push('GetSGViewById requires path');
      break;

    case WebSocketMessageEnum.FindSGNodeForHosannaView:
      if (!hasString(p, '_hid')) violations.push('FindSGNodeForHosannaView requires _hid');
      if (!hasValue(p, 'path')) violations.push('FindSGNodeForHosannaView requires path');
      break;

    case WebSocketMessageEnum.SetFocusedView:
    case WebSocketMessageEnum.SetHibernate:
    case WebSocketMessageEnum.SetWakeUp:
      if (!hasString(p, '_hid')) violations.push(`${messageType} requires _hid`);
      if (!hasString(p, 'id')) violations.push(`${messageType} requires id`);
      break;

    case WebSocketMessageEnum.GetCollectionViewDetails:
      if (!hasString(p, '_hid')) violations.push('GetCollectionViewDetails requires _hid');
      if (!hasValue(p, 'path')) violations.push('GetCollectionViewDetails requires path');
      break;

    case WebSocketMessageEnum.SetHSFields:
      if (!hasString(p, '_hid')) violations.push('SetHSFields requires _hid');
      if (!hasValue(p, 'path')) violations.push('SetHSFields requires path');
      if (!hasValue(p, 'field')) violations.push('SetHSFields requires field');
      break;

    case WebSocketMessageEnum.SetSGFields:
      if (!hasString(p, 'id')) violations.push('SetSGFields requires id');
      if (!hasValue(p, 'path')) violations.push('SetSGFields requires path');
      if (!hasValue(p, 'field')) violations.push('SetSGFields requires field');
      break;

    case WebSocketMessageEnum.SetCollectionViewFields:
      if (!hasString(p, '_hid')) violations.push('SetCollectionViewFields requires _hid');
      if (!hasValue(p, 'path')) violations.push('SetCollectionViewFields requires path');
      if (!hasValue(p, 'field')) violations.push('SetCollectionViewFields requires field');
      break;

    case WebSocketMessageEnum.SetIoCFields:
      if (!hasString(p, 'id')) violations.push('SetIoCFields requires id');
      if (!hasValue(p, 'path')) violations.push('SetIoCFields requires path');
      if (!hasValue(p, 'field')) violations.push('SetIoCFields requires field');
      break;

    case WebSocketMessageEnum.SetHighlightingEnabled:
      if (!hasValue(p, 'enabled')) violations.push('SetHighlightingEnabled requires enabled');
      break;

    case WebSocketMessageEnum.GetIoCDetails:
      if (!hasValue(p, 'id')) violations.push('GetIoCDetails requires id');
      if (!hasValue(p, 'path')) violations.push('GetIoCDetails requires path');
      break;

    case WebSocketMessageEnum.SendEvent:
      if (!hasString(p, 'type')) violations.push('SendEvent requires type');
      if (!hasValue(p, 'data')) violations.push('SendEvent requires data');
      break;

    case WebSocketMessageEnum.SetSceneOverflow:
      if (!hasValue(p, 'value')) violations.push('SetSceneOverflow requires value');
      break;

    case WebSocketMessageEnum.SetDebuggerHiddenSubtrees: {
      if (!Array.isArray(p.hiddenRootHids)) {
        violations.push('SetDebuggerHiddenSubtrees requires hiddenRootHids (array)');
      } else {
        for (let i = 0; i < p.hiddenRootHids.length; i++) {
          if (typeof (p.hiddenRootHids as unknown[])[i] !== 'string') {
            violations.push('SetDebuggerHiddenSubtrees hiddenRootHids must be strings');
            break;
          }
        }
      }
      break;
    }

    case WebSocketMessageEnum.UpdateRegistry:
      if (!hasValue(p, 'key')) violations.push('UpdateRegistry requires key');
      if (!hasValue(p, 'value')) violations.push('UpdateRegistry requires value');
      break;

    case WebSocketMessageEnum.RemoveRegistry:
      if (!hasValue(p, 'key')) violations.push('RemoveRegistry requires key');
      break;

    case WebSocketMessageEnum.AddRegistryItem:
      if (!hasValue(p, 'key')) violations.push('AddRegistryItem requires key');
      if (!hasValue(p, 'value')) violations.push('AddRegistryItem requires value');
      break;

    case WebSocketMessageEnum.GetCollectionViewDetailsByIndex:
      if (typeof p.index !== 'number') violations.push('GetCollectionViewDetailsByIndex requires index (number)');
      if (!hasValue(p, 'path')) violations.push('GetCollectionViewDetailsByIndex requires path');
      if (!hasValue(p, 'type')) violations.push('GetCollectionViewDetailsByIndex requires type');
      if (hasValue(p, 'type') && !['row', 'cell', 'collectionView'].includes(String(p.type))) {
        violations.push('GetCollectionViewDetailsByIndex type must be row, cell, or collectionView');
      }
      break;

    case WebSocketMessageEnum.SetCollectionViewFieldsByIndex:
      if (typeof p.index !== 'number') violations.push('SetCollectionViewFieldsByIndex requires index (number)');
      if (!hasValue(p, 'path')) violations.push('SetCollectionViewFieldsByIndex requires path');
      if (!hasValue(p, 'field')) violations.push('SetCollectionViewFieldsByIndex requires field');
      if (!hasValue(p, 'value')) violations.push('SetCollectionViewFieldsByIndex requires value');
      if (!hasValue(p, 'type')) violations.push('SetCollectionViewFieldsByIndex requires type');
      if (hasValue(p, 'type') && !['row', 'cell', 'collectionView'].includes(String(p.type))) {
        violations.push('SetCollectionViewFieldsByIndex type must be row, cell, or collectionView');
      }
      break;

    case WebSocketMessageEnum.HighlightItem:
      if (typeof p.x !== 'number') violations.push('HighlightItem requires x (number)');
      if (typeof p.y !== 'number') violations.push('HighlightItem requires y (number)');
      break;

    case WebSocketMessageEnum.HighlightItemSelect:
      if (typeof p.x !== 'number') violations.push('HighlightItemSelect requires x (number)');
      if (typeof p.y !== 'number') violations.push('HighlightItemSelect requires y (number)');
      if (typeof p.isParent !== 'boolean') violations.push('HighlightItemSelect requires isParent (boolean)');
      break;

    case WebSocketMessageEnum.GetFragmentChildMappedProperties:
      if (!hasString(p, '_hid')) violations.push('GetFragmentChildMappedProperties requires _hid');
      break;

    case WebSocketMessageEnum.PostToDevice:
      if (!hasString(p, 'type')) violations.push('PostToDevice requires type');
      if (!hasString(p, 'deviceIp')) violations.push('PostToDevice requires deviceIp');
      if (!hasString(p, 'query')) violations.push('PostToDevice requires query');
      break;

    case WebSocketMessageEnum.GetFileSystemEntry:
    case WebSocketMessageEnum.ReadFileSystemFile:
    case WebSocketMessageEnum.DeleteFileSystemEntry:
      if (!hasString(p, 'path')) violations.push(`${messageType} requires path`);
      break;

    case WebSocketMessageEnum.RenameFileSystemEntry:
      if (!hasString(p, 'fromPath')) violations.push('RenameFileSystemEntry requires fromPath');
      if (!hasString(p, 'toPath')) violations.push('RenameFileSystemEntry requires toPath');
      break;

    case WebSocketMessageEnum.SimulateKeyEvent:
      if (p.type !== 'coordinates' && p.type !== 'id') violations.push('SimulateKeyEvent type must be coordinates or id');
      if (!hasValue(p, 'data')) violations.push('SimulateKeyEvent requires data');
      break;

    case WebSocketMessageEnum.SendKeyEvent:
      if (!hasString(p, 'key')) violations.push('SendKeyEvent requires key');
      if (typeof p.pressed !== 'boolean') violations.push('SendKeyEvent requires pressed boolean');
      break;

    case WebSocketMessageEnum.OpenGameControllerPopup:
      if (hasValue(p, 'count') && typeof p.count !== 'number') violations.push('OpenGameControllerPopup count must be number');
      if (hasValue(p, 'playerIndex') && typeof p.playerIndex !== 'number') {
        violations.push('OpenGameControllerPopup playerIndex must be number');
      }
      break;

    case WebSocketMessageEnum.SendGameControllerInput:
      if (hasValue(p, 'playerIndex') && typeof p.playerIndex !== 'number') violations.push('SendGameControllerInput playerIndex must be number');
      if (hasValue(p, 'control') && typeof p.control !== 'string') violations.push('SendGameControllerInput control must be string');
      if (hasValue(p, 'phase') && !['press', 'held', 'release', 'axis'].includes(String(p.phase))) {
        violations.push('SendGameControllerInput phase must be press, held, release, or axis');
      }
      if (hasValue(p, 'x') && typeof p.x !== 'number') violations.push('SendGameControllerInput x must be number');
      if (hasValue(p, 'y') && typeof p.y !== 'number') violations.push('SendGameControllerInput y must be number');
      break;

    case WebSocketMessageEnum.SetKeyEventNotifications:
      if (typeof p.enabled !== 'boolean') violations.push('SetKeyEventNotifications requires enabled boolean');
      break;

    case WebSocketMessageEnum.SetFocusTracing:
    case WebSocketMessageEnum.SetRenderTracing:
    case WebSocketMessageEnum.SetLifecycleTracing:
    case WebSocketMessageEnum.SetHandlerTracing:
    case WebSocketMessageEnum.SetPerfTracing:
    case WebSocketMessageEnum.SetCVRowLifecycleTracing:
    case WebSocketMessageEnum.SetRenderFrequencyTracing:
      if (hasValue(p, 'enabled') && typeof p.enabled !== 'boolean') violations.push(`${messageType} enabled must be boolean`);
      break;

    case WebSocketMessageEnum.GetHandlerTrace:
    case WebSocketMessageEnum.GetCVRowLifecycleTrace:
    case WebSocketMessageEnum.GetRenderFrequencyTrace:
      if (hasValue(p, 'clear') && typeof p.clear !== 'boolean') violations.push(`${messageType} clear must be boolean`);
      break;

    default:
      // Unknown or no-payload type - skip validation
      break;
  }

  const valid = violations.length === 0;
  if (!valid) {
    logValidationFailure('Outbound', { messageType, violations, payload });
  }
  return { valid, violations };
}

/**
 * Validates inbound parsed message has minimum required fields.
 * Logs violations clearly on failure.
 */
export function validateInboundMessage(
  command: WebSocketMessageEnum,
  parsedMessage: unknown
): IValidationResult {
  const violations: string[] = [];

  if (parsedMessage === null || parsedMessage === undefined) {
    violations.push('Parsed message is null or undefined');
    // console.warn(`${LOG_PREFIX} Inbound validation failed`, {
    //   command,
    //   violations,
    //   parsedMessage,
    // });
    return { valid: false, violations };
  }

  const p = parsedMessage as Record<string, unknown>;

  const hasHidOrId = (): boolean =>
    (typeof p._hid === 'string' && p._hid.length > 0) ||
    (typeof p._hid === 'string' && p._hid.length > 0) ||
    (typeof p.id === 'string' && p.id.length > 0);

  const hasDataOrRoot = (): boolean => {
    if (p.data !== undefined && p.data !== null) return true;
    const keys = Object.keys(p).filter((k) => !['isFullObject', 'errorsData'].includes(k));
    return keys.length > 0;
  };

  switch (command) {
    case WebSocketMessageEnum.GetHsViews:
      if (!hasDataOrRoot() && !Array.isArray(p)) violations.push('GetHsViews response requires data or array');
      break;

    case WebSocketMessageEnum.GetHsViewByHid:
    case WebSocketMessageEnum.GetSGViewById:
    case WebSocketMessageEnum.FindSGNodeForHosannaView:
      if (!hasDataOrRoot()) violations.push(`${command} response requires data or root object`);
      break;

    case WebSocketMessageEnum.GetSGViews:
      if (!hasDataOrRoot() && !Array.isArray(p)) violations.push('GetSGViews response requires data or array');
      break;

    case WebSocketMessageEnum.GetCollectionView:
      if (!Array.isArray(p) && !hasDataOrRoot()) violations.push('GetCollectionView response requires array or data');
      break;

    case WebSocketMessageEnum.GetCollectionViewDetails:
      if (!hasDataOrRoot()) violations.push('GetCollectionViewDetails response requires data or root');
      else if (!hasHidOrId() && !('id' in p) && !('_id' in p) && !('_hid' in p))
        violations.push('GetCollectionViewDetails response should have id, _id, or _hid');
      break;

    case WebSocketMessageEnum.GetCollectionViewDetailsByIndex:
      if (typeof p !== 'object' || Object.keys(p).length === 0)
        violations.push('GetCollectionViewDetailsByIndex response requires non-empty object');
      break;

    case WebSocketMessageEnum.GetIOC:
      if (!Array.isArray(p)) violations.push('GetIOC response requires array');
      break;

    case WebSocketMessageEnum.GetInstancePool:
      if (!Array.isArray(p.properties)) violations.push('GetInstancePool response requires properties array');
      break;

    case WebSocketMessageEnum.GetDeviceInfo:
      if (typeof p !== 'object') violations.push('GetDeviceInfo response requires object');
      if (!p.hosanna || typeof p.hosanna !== 'object') violations.push('GetDeviceInfo response requires hosanna object');
      break;

    case WebSocketMessageEnum.GetFileSystemTree:
      if (!p.root || typeof p.root !== 'object') violations.push('GetFileSystemTree response requires root object');
      break;

    case WebSocketMessageEnum.GetFileSystemEntry:
      if (!p.entry || typeof p.entry !== 'object') violations.push('GetFileSystemEntry response requires entry object');
      break;

    case WebSocketMessageEnum.ReadFileSystemFile:
      if (!hasString(p, 'path')) violations.push('ReadFileSystemFile response requires path');
      if (typeof p.truncated !== 'boolean') violations.push('ReadFileSystemFile response requires truncated boolean');
      if (typeof p.size !== 'number') violations.push('ReadFileSystemFile response requires size number');
      if (p.encoding !== undefined && p.encoding !== 'text' && p.encoding !== 'base64') {
        violations.push('ReadFileSystemFile response encoding must be text or base64');
      }
      break;

    case WebSocketMessageEnum.RenameFileSystemEntry:
    case WebSocketMessageEnum.DeleteFileSystemEntry:
      if (!hasString(p, 'path')) violations.push(`${command} response requires path`);
      if (typeof p.success !== 'boolean') violations.push(`${command} response requires success boolean`);
      break;

    case WebSocketMessageEnum.GetIoCDetails:
      if (!hasDataOrRoot()) violations.push('GetIoCDetails response requires data or root');
      break;

    case WebSocketMessageEnum.SelectItem:
      if (!hasHidOrId()) violations.push('SelectItem response requires _hid or id');
      break;

    case WebSocketMessageEnum.HighlightItemSelect:
      if (!hasHidOrId()) violations.push('HighlightItemSelect response requires _hid or id');
      break;

    case WebSocketMessageEnum.HighlightElementByHid:
      if (typeof p._hid !== 'string' && p._hid !== undefined)
        violations.push('HighlightElementByHid response requires _hid (string)');
      break;

    case WebSocketMessageEnum.GetRegistry:
      if (typeof p !== 'object') violations.push('GetRegistry response requires object');
      break;

    case WebSocketMessageEnum.UpdateRegistry:
    case WebSocketMessageEnum.AddRegistryItem:
      if (!('key' in p)) violations.push(`${command} response requires key`);
      if (!('value' in p)) violations.push(`${command} response requires value`);
      break;

    case WebSocketMessageEnum.RemoveRegistry:
      if (!('key' in p)) violations.push('RemoveRegistry response requires key');
      break;

    case WebSocketMessageEnum.GetFragment:
      if (!('fragmentCounts' in p) || !('fragments' in p))
        violations.push('GetFragment response requires fragmentCounts and fragments');
      if ('error' in p) violations.push('GetFragment response contains error');
      break;

    case WebSocketMessageEnum.GetFocusedView:
      if (!hasHidOrId()) violations.push('GetFocusedView response requires _hid or id');
      break;

    case WebSocketMessageEnum.ServerError:
    case WebSocketMessageEnum.SetError:
      // RemoteDebugClient sends SetError as { error: JSON.stringify(...) }; also allow message/msg/text
      if (!('message' in p) && !('msg' in p) && !('text' in p) && !('error' in p))
        violations.push('Error response requires message, msg, text, or error');
      break;

    case WebSocketMessageEnum.SendLogs:
      if (typeof p === 'string') break;
      if (typeof p !== 'object') violations.push('SendLogs response requires string or object');
      break;

    default:
      // No validation for this command
      break;
  }

  const valid = violations.length === 0;
  if (!valid) {
    logValidationFailure('Inbound', { command, violations, parsedMessage });
  }
  return { valid, violations };
}
