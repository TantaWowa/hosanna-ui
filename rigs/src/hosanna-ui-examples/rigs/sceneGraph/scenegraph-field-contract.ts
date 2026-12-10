import {
  IHosannaDevice,
  PlatformType,
} from '@hs-src/hosanna-bridge-core/api';
import { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import {
  IROSGNodeEvent,
  ISGNGroup,
  ISGNNode,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import {
  runRokuNativeSceneGraphFieldOracle,
  SGFieldContractNativeLane,
} from './roku-scenegraph-field-oracle';

export type SGFieldContractApi =
  | 'metadata'
  | 'assignment'
  | 'setField'
  | 'setFields'
  | 'update'
  | 'copy'
  | 'observer'
  | 'messagePort';

export type SGFieldContractOutcome = 'completed' | 'error';

export type SGFieldContractComparisonStatus =
  | 'match'
  | 'difference'
  | 'not-comparable';

export type SGFieldContractSemanticStatus =
  | 'not-compared'
  | 'parity'
  | 'complete-with-differences'
  | 'complete-with-not-comparable';

export interface SGFieldContractProvenance {
  platform: PlatformType;
  deviceModel?: string;
  firmwareVersion?: string;
  osVersion?: unknown;
}

export interface SGFieldContractCase {
  id: string;
  api: SGFieldContractApi;
  outcome: SGFieldContractOutcome;
  raw: Record<string, unknown>;
  comparable: Record<string, unknown>;
  diagnostic?: string;
}

export interface SGFieldContractComparison {
  id: string;
  status: SGFieldContractComparisonStatus;
  appFacingOutcome: SGFieldContractOutcome;
  nativeOutcome: SGFieldContractOutcome | 'unavailable' | 'missing';
  appFacingComparable: Record<string, unknown>;
  nativeComparable?: Record<string, unknown>;
}

export interface SGFieldContractEnvelope {
  schemaVersion: 1;
  suite: 'safe-v1';
  runStatus: 'complete';
  semanticStatus: SGFieldContractSemanticStatus;
  appFacingImplementation: 'hosanna-roku-web';
  provenance: SGFieldContractProvenance;
  nativeRoku: SGFieldContractNativeLane;
  comparisons: SGFieldContractComparison[];
  cases: SGFieldContractCase[];
}

export const SG_FIELD_CONTRACT_PREFIX = 'SGFC/1:';

export const SG_FIELD_CONTRACT_CASE_IDS = [
  'dynamic-default-and-type',
  'case-insensitive-field-lookup',
  'dynamic-change-only',
  'dynamic-always-notify',
  'builtin-direct-assignment',
  'falsey-builtin-set-field',
  'set-fields',
  'update',
  'update-add-fields',
  'container-copy',
  'event-payload',
  'observer-forms',
  'unobserve',
  'observer-cascade',
  'message-port',
] as const;

type Probe = () => Record<string, unknown>;

interface BatchObservationState {
  callbackCount: number;
  snapshots: Record<string, unknown>;
}

let activeProbeNodes: ISGNNode[] = [];

export function runSceneGraphFieldContract(): SGFieldContractEnvelope {
  activeProbeNodes = [];
  const nativeRoku = runRokuNativeSceneGraphFieldOracle('safe-v1');
  const cases = [
    captureCase('dynamic-default-and-type', 'metadata', probeDynamicDefaultAndType),
    captureCase(
      'case-insensitive-field-lookup',
      'metadata',
      probeCaseInsensitiveFieldLookup
    ),
    captureCase('dynamic-change-only', 'setField', () =>
      probeDynamicNotification(false)
    ),
    captureCase('dynamic-always-notify', 'setField', () =>
      probeDynamicNotification(true)
    ),
    captureCase(
      'builtin-direct-assignment',
      'assignment',
      probeBuiltinDirectAssignment
    ),
    captureCase(
      'falsey-builtin-set-field',
      'setField',
      probeFalseyBuiltinSetField
    ),
    captureCase('set-fields', 'setFields', probeSetFields),
    captureCase('update', 'update', probeUpdate),
    captureCase('update-add-fields', 'update', probeUpdateAddFields),
    captureCase('container-copy', 'copy', probeContainerCopy),
    captureCase('event-payload', 'observer', probeEventPayload),
    captureCase('observer-forms', 'observer', probeObserverForms),
    captureCase('unobserve', 'observer', probeUnobserve),
    captureCase('observer-cascade', 'observer', probeObserverCascade),
    captureCase('message-port', 'messagePort', probeMessagePort),
  ];
  const comparisons = compareCases(cases, nativeRoku);
  const report: SGFieldContractEnvelope = {
    schemaVersion: 1,
    suite: 'safe-v1',
    runStatus: 'complete',
    semanticStatus: summarizeComparisons(comparisons, nativeRoku.available),
    appFacingImplementation: 'hosanna-roku-web',
    provenance: captureProvenance(),
    nativeRoku,
    comparisons,
    cases,
  };
  detachProbeNodes();
  return report;
}

export function serializeSceneGraphFieldContract(
  report: SGFieldContractEnvelope
): string {
  return `${SG_FIELD_CONTRACT_PREFIX}${JSON.stringify(report)}`;
}

function captureCase(
  id: string,
  api: SGFieldContractApi,
  probe: Probe
): SGFieldContractCase {
  try {
    const raw = normalizeRecord(probe());
    return {
      id,
      api,
      outcome: 'completed',
      raw,
      comparable: comparableFor(id, raw),
    };
  } catch (error) {
    const diagnostic =
      (error as { message?: unknown })?.message ?? String(error);
    return {
      id,
      api,
      outcome: 'error',
      raw: {},
      comparable: {},
      diagnostic: String(diagnostic),
    };
  }
}

function probeDynamicDefaultAndType(): Record<string, unknown> {
  const node = createProbeNode<ISGNNode>('Node');
  const addResult = node.addField('count', 'integer', false);
  const fields = node.getFields();
  const fieldTypes = node.getFieldTypes() as unknown as Record<string, unknown>;

  return {
    addResult,
    hasField: node.hasField('count'),
    defaultValue: valueOrMissing(node.getField('count')),
    fieldType: valueOrMissing(node.getFieldType('count')),
    getFieldsKind: valueKind(fields),
    getFieldsValue: valueOrMissing(
      (fields as Record<string, unknown>).count
    ),
    getFieldTypesKind: valueKind(fieldTypes),
    getFieldTypesValue: valueOrMissing(fieldTypes.count),
  };
}

function probeCaseInsensitiveFieldLookup(): Record<string, unknown> {
  const node = createProbeNode<ISGNNode>('Node');
  node.addField('CamelCount', 'integer', false);
  const setUpperResult = node.setField('CAMELCOUNT', 5);
  const fields = node.getFields() as Record<string, unknown>;
  const fieldTypes =
    node.getFieldTypes() as unknown as Record<string, unknown>;

  return {
    setUpperResult,
    hasOriginal: node.hasField('CamelCount'),
    hasLower: node.hasField('camelcount'),
    hasUpper: node.hasField('CAMELCOUNT'),
    readOriginal: valueOrMissing(node.getField('CamelCount')),
    readLower: valueOrMissing(node.getField('camelcount')),
    readUpper: valueOrMissing(node.getField('CAMELCOUNT')),
    typeOriginal: valueOrMissing(node.getFieldType('CamelCount')),
    typeLower: valueOrMissing(node.getFieldType('camelcount')),
    typeUpper: valueOrMissing(node.getFieldType('CAMELCOUNT')),
    fieldsReadOriginal: valueOrMissing(fields.CamelCount),
    fieldsReadLower: valueOrMissing(fields.camelcount),
    fieldTypesReadOriginal: valueOrMissing(fieldTypes.CamelCount),
    fieldTypesReadLower: valueOrMissing(fieldTypes.camelcount),
  };
}

function probeDynamicNotification(alwaysNotify: boolean): Record<string, unknown> {
  const node = createProbeNode<ISGNNode>('Node');
  const events: unknown[] = [];
  const trace: string[] = [];
  node.addField('count', 'integer', alwaysNotify);
  node.observeFieldScoped('count', (event: IROSGNodeEvent<number>) => {
    events.push(event.getData());
    trace.push('callback');
  });

  let firstResult = false;
  let secondResult = false;
  trace.push('before:1');
  firstResult = node.setField('count', 1);
  trace.push('after:1');
  trace.push('before:1-again');
  secondResult = node.setField('count', 1);
  trace.push('after:1-again');
  node.unobserveFieldScoped('count');

  return {
    alwaysNotify,
    firstResult,
    secondResult,
    callbackCount: events.length,
    events,
    trace,
    finalValue: node.getField('count'),
  };
}

function probeBuiltinDirectAssignment(): Record<string, unknown> {
  const group = createProbeNode<ISGNGroup>('Group');
  const events: unknown[] = [];
  const trace: string[] = [];
  group.id = 'sgfc-built-in';
  group.observeFieldScoped('opacity', (event: IROSGNodeEvent<number>) => {
    events.push(event.getData());
    trace.push('callback');
  });

  trace.push('before:0.5');
  group.opacity = 0.5;
  trace.push('after:0.5');
  trace.push('before:0.5-again');
  group.opacity = 0.5;
  trace.push('after:0.5-again');
  group.unobserveFieldScoped('opacity');

  return {
    callbackCount: events.length,
    events,
    trace,
    finalValue: group.opacity,
  };
}

function probeFalseyBuiltinSetField(): Record<string, unknown> {
  const group = createProbeNode<ISGNGroup>('Group');
  group.focusable = false;
  const setResult = group.setField('focusable', true);

  return {
    valueBeforeSetField: false,
    setResult,
    finalValue: group.focusable,
  };
}

function probeSetFields(): Record<string, unknown> {
  const node = createBatchProbeNode();
  const observation: BatchObservationState = {
    callbackCount: 0,
    snapshots: {},
  };
  observeBatchFields(node, observation);

  const result = node.setFields({
    first: 1,
    second: 2,
  });
  unobserveBatchFields(node);

  return {
    orderContract: 'unspecified',
    result,
    callbackCount: observation.callbackCount,
    snapshots: observation.snapshots,
    first: valueOrMissing(node.getField('first')),
    second: valueOrMissing(node.getField('second')),
  };
}

function probeUpdate(): Record<string, unknown> {
  const node = createBatchProbeNode();
  const observation: BatchObservationState = {
    callbackCount: 0,
    snapshots: {},
  };
  observeBatchFields(node, observation);

  let result: unknown;
  try {
    result = node.update({
      first: 3,
      second: 4,
    });
  } catch (error) {
    unobserveBatchFields(node);
    throw error;
  }
  unobserveBatchFields(node);

  return {
    orderContract: 'unspecified',
    result: valueOrMissing(result),
    callbackCount: observation.callbackCount,
    snapshots: observation.snapshots,
    first: valueOrMissing(node.getField('first')),
    second: valueOrMissing(node.getField('second')),
  };
}

function probeUpdateAddFields(): Record<string, unknown> {
  const node = createProbeNode<ISGNNode>('Node');
  node.addField('count', 'integer', false);
  node.setField('count', 1);
  const result = node.update(
    {
      count: 2,
      addedCount: 7,
    },
    true
  );

  return {
    result: valueOrMissing(result),
    count: valueOrMissing(node.getField('count')),
    hasAddedCount: node.hasField('addedCount'),
    addedCount: valueOrMissing(node.getField('addedCount')),
    addedCountType: valueOrMissing(node.getFieldType('addedCount')),
  };
}

function probeContainerCopy(): Record<string, unknown> {
  const node = createProbeNode<ISGNNode>('Node');
  node.addField('payload', 'assocarray', false);

  const source = {
    nested: { value: 'before' },
    numbers: [1, 2],
  };
  node.setField('payload', source);
  source.nested.value = 'caller-mutated';
  source.numbers[0] = 9;

  const firstRead = node.getField<{
    nested: { value: string };
    numbers: number[];
  }>('payload');
  const storedAfterCallerMutation = firstRead.nested.value;
  const storedNumberAfterCallerMutation = firstRead.numbers[0];
  firstRead.nested.value = 'reader-mutated';
  firstRead.numbers[0] = 8;

  const secondRead = node.getField<{
    nested: { value: string };
    numbers: number[];
  }>('payload');

  return {
    storedAfterCallerMutation,
    storedNumberAfterCallerMutation,
    storedAfterReaderMutation: secondRead.nested.value,
    storedNumberAfterReaderMutation: secondRead.numbers[0],
  };
}

function probeEventPayload(): Record<string, unknown> {
  const node = createProbeNode<ISGNNode>('Node');
  node.id = 'sgfc-event-node';
  node.addField('context', 'string', false);
  node.addField('value', 'integer', false);
  node.setField('context', 'context-before');

  const observation: Record<string, unknown> = {
    callbackCount: 0,
  };
  node.observeFieldScoped(
    'value',
    (event: IROSGNodeEvent<number>) => {
      const info = event.getInfo();
      const callbackCount = observation.callbackCount;
      observation.callbackCount =
        typeof callbackCount === 'number' ? callbackCount + 1 : 1;
      observation.field = event.getField();
      observation.data = event.getData();
      observation.nodeId = event.getNode();
      observation.sameNode = event.getRoSGNode().isSameNode(node);
      observation.infoKind = valueKind(info);
      observation.infoContext = valueOrMissing(info.context);
      observation.reentrantRead = node.getField('value');
    },
    ['context']
  );

  node.setField('value', 4);
  node.setField('context', 'context-after');
  node.unobserveFieldScoped('value');

  return observation;
}

function probeObserverForms(): Record<string, unknown> {
  const unscopedNode = createProbeNode<ISGNNode>('Node');
  const unscopedEvents: unknown[] = [];
  unscopedNode.addField('value', 'integer', false);
  const observeFieldResult = unscopedNode.observeField(
    'value',
    (event: IROSGNodeEvent<number>) => {
      unscopedEvents.push(event.getData());
    }
  );
  unscopedNode.setField('value', 1);
  const unobserveFieldResult = unscopedNode.unobserveField('value');

  const scopedNode = createProbeNode<ISGNNode>('Node');
  const scopedEvents: unknown[] = [];
  scopedNode.addField('value', 'integer', false);
  const observeFieldScopedResult = scopedNode.observeFieldScoped(
    'value',
    (event: IROSGNodeEvent<number>) => {
      scopedEvents.push(event.getData());
    }
  );
  scopedNode.setField('value', 1);
  const unobserveFieldScopedResult =
    scopedNode.unobserveFieldScoped('value');

  return {
    observeFieldResult,
    observeFieldCallbackCount: unscopedEvents.length,
    observeFieldEvents: unscopedEvents,
    unobserveFieldResult,
    observeFieldScopedResult,
    observeFieldScopedCallbackCount: scopedEvents.length,
    observeFieldScopedEvents: scopedEvents,
    unobserveFieldScopedResult,
  };
}

function probeUnobserve(): Record<string, unknown> {
  const node = createProbeNode<ISGNNode>('Node');
  const events: unknown[] = [];
  node.addField('value', 'integer', false);
  const observeResult = node.observeFieldScoped(
    'value',
    (event: IROSGNodeEvent<number>) => {
      events.push(event.getData());
    }
  );
  node.setField('value', 1);
  const countBeforeUnobserve = events.length;
  const unobserveResult = node.unobserveFieldScoped('value');
  node.setField('value', 2);

  return {
    observeResult,
    countBeforeUnobserve,
    unobserveResult,
    countAfterUnobserve: events.length,
    events,
    finalValue: valueOrMissing(node.getField('value')),
  };
}

function probeObserverCascade(): Record<string, unknown> {
  const node = createProbeNode<ISGNNode>('Node');
  const trace: string[] = [];
  node.addField('first', 'integer', false);
  node.addField('second', 'integer', false);
  node.addField('third', 'integer', false);
  node.observeFieldScoped('first', (event: IROSGNodeEvent<number>) => {
    trace.push('first');
    node.setField('second', event.getData() + 1);
  });
  node.observeFieldScoped('second', (event: IROSGNodeEvent<number>) => {
    trace.push('second');
    node.setField('third', event.getData() + 1);
  });
  node.observeFieldScoped('third', (_event: IROSGNodeEvent<number>) => {
    trace.push('third');
  });

  try {
    node.setField('first', 10);
  } catch (error) {
    unobserveCascadeFields(node);
    throw error;
  }
  unobserveCascadeFields(node);

  return {
    callbackCount: trace.length,
    trace,
    first: valueOrMissing(node.getField('first')),
    second: valueOrMissing(node.getField('second')),
    third: valueOrMissing(node.getField('third')),
  };
}

function probeMessagePort(): Record<string, unknown> {
  const node = createProbeNode<ISGNNode>('Node');
  const port = CreateObject<ISGROMessagePort>('roMessagePort');
  node.id = 'sgfc-port-node';
  node.addField('value', 'integer', false);
  const observeResult = node.observeField('value', port);

  let message: IROSGNodeEvent<number> | undefined;
  try {
    node.setField('value', 3);
    message = port.GetMessage() as IROSGNodeEvent<number> | undefined;
  } catch (error) {
    node.unobserveField('value');
    throw error;
  }
  node.unobserveField('value');

  return {
    observeResult,
    hasMessage: message !== undefined && message !== null,
    field: message ? message.getField() : '[missing]',
    data: message ? message.getData() : '[missing]',
    nodeId: message ? message.getNode() : '[missing]',
  };
}

function createBatchProbeNode(): ISGNNode {
  const node = createProbeNode<ISGNNode>('Node');
  node.addField('first', 'integer', false);
  node.addField('second', 'integer', false);
  return node;
}

function unobserveCascadeFields(node: ISGNNode): void {
  node.unobserveFieldScoped('first');
  node.unobserveFieldScoped('second');
  node.unobserveFieldScoped('third');
}

function observeBatchFields(
  node: ISGNNode,
  observation: BatchObservationState
): void {
  node.observeFieldScoped('first', (event: IROSGNodeEvent<number>) => {
    captureBatchSnapshot(node, event, observation);
  });
  node.observeFieldScoped('second', (event: IROSGNodeEvent<number>) => {
    captureBatchSnapshot(node, event, observation);
  });
}

function unobserveBatchFields(node: ISGNNode): void {
  node.unobserveFieldScoped('first');
  node.unobserveFieldScoped('second');
}

function captureBatchSnapshot(
  node: ISGNNode,
  event: IROSGNodeEvent<number>,
  observation: BatchObservationState
): void {
  observation.callbackCount++;
  const field = event.getField().toLowerCase();
  observation.snapshots[field] = {
    field,
    data: event.getData(),
    first: valueOrMissing(node.getField('first')),
    second: valueOrMissing(node.getField('second')),
  };
}

function comparableFor(
  id: string,
  raw: Record<string, unknown>
): Record<string, unknown> {
  if (id === 'dynamic-default-and-type') {
    return normalizeRecord({
      addSucceeded: raw.addResult === true,
      hasField: raw.hasField,
      defaultValue: raw.defaultValue,
      fieldType: normalizeFieldType(raw.fieldType),
      getFieldsValue: raw.getFieldsValue,
      getFieldTypesValue: normalizeFieldType(raw.getFieldTypesValue),
      getFieldsKind: semanticMapKind(raw.getFieldsKind),
      getFieldTypesKind: semanticMapKind(raw.getFieldTypesKind),
    });
  }
  if (id === 'case-insensitive-field-lookup') {
    return selectComparable(raw, [
      'hasOriginal',
      'hasLower',
      'hasUpper',
      'readOriginal',
      'readLower',
      'readUpper',
      'typeOriginal',
      'typeLower',
      'typeUpper',
      'fieldsReadOriginal',
      'fieldsReadLower',
      'fieldTypesReadOriginal',
      'fieldTypesReadLower',
    ]);
  }
  if (
    id === 'dynamic-change-only' ||
    id === 'dynamic-always-notify'
  ) {
    return selectComparable(raw, [
      'alwaysNotify',
      'callbackCount',
      'events',
      'trace',
      'finalValue',
    ]);
  }
  if (id === 'builtin-direct-assignment') {
    return selectComparable(raw, [
      'callbackCount',
      'events',
      'trace',
      'finalValue',
    ]);
  }
  if (id === 'falsey-builtin-set-field') {
    return normalizeRecord({
      setAccepted: raw.setResult === true,
      finalValue: raw.finalValue,
    });
  }
  if (id === 'set-fields' || id === 'update') {
    return comparableBatchResult(raw);
  }
  if (id === 'update-add-fields') {
    return normalizeRecord({
      count: raw.count,
      hasAddedCount: raw.hasAddedCount,
      addedCount: raw.addedCount,
      addedCountType: normalizeFieldType(raw.addedCountType),
    });
  }
  if (id === 'container-copy') {
    return selectComparable(raw, [
      'storedAfterCallerMutation',
      'storedNumberAfterCallerMutation',
      'storedAfterReaderMutation',
      'storedNumberAfterReaderMutation',
    ]);
  }
  if (id === 'event-payload') {
    return normalizeRecord({
      callbackCount: raw.callbackCount,
      field: raw.field,
      data: raw.data,
      nodeId: raw.nodeId,
      sameNode: raw.sameNode,
      infoKind: semanticMapKind(raw.infoKind),
      infoContext: raw.infoContext,
      reentrantRead: raw.reentrantRead,
    });
  }
  if (id === 'observer-forms') {
    return selectComparable(raw, [
      'observeFieldCallbackCount',
      'observeFieldEvents',
      'observeFieldScopedCallbackCount',
      'observeFieldScopedEvents',
    ]);
  }
  if (id === 'unobserve') {
    return selectComparable(raw, [
      'countBeforeUnobserve',
      'countAfterUnobserve',
      'events',
      'finalValue',
    ]);
  }
  if (id === 'observer-cascade') {
    return selectComparable(raw, [
      'callbackCount',
      'trace',
      'first',
      'second',
      'third',
    ]);
  }
  if (id === 'message-port') {
    return selectComparable(raw, [
      'hasMessage',
      'field',
      'data',
      'nodeId',
    ]);
  }
  return {};
}

function comparableBatchResult(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const snapshots =
    raw.snapshots as Record<string, Record<string, unknown>> | undefined;
  let matchingEventDataCount = 0;
  let partialSnapshotCount = 0;
  let finalSnapshotCount = 0;
  const fields = ['first', 'second'];
  for (const field of fields) {
    const snapshot = snapshots ? snapshots[field] : undefined;
    if (!snapshot) {
      continue;
    }
    if (contractValuesEqual(snapshot.data, raw[field])) {
      matchingEventDataCount++;
    }
    if (
      contractValuesEqual(snapshot.first, raw.first) &&
      contractValuesEqual(snapshot.second, raw.second)
    ) {
      finalSnapshotCount++;
    } else {
      partialSnapshotCount++;
    }
  }
  return normalizeRecord({
    callbackCount: raw.callbackCount,
    observedFirst: snapshots?.first !== undefined,
    observedSecond: snapshots?.second !== undefined,
    matchingEventDataCount,
    partialSnapshotCount,
    finalSnapshotCount,
    first: raw.first,
    second: raw.second,
  });
}

function contractValuesEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(normalizeValue(left)) ===
    JSON.stringify(normalizeValue(right));
}

function selectComparable(
  raw: Record<string, unknown>,
  keys: string[]
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    result[key] = raw[key];
  }
  return normalizeRecord(result);
}

function compareCases(
  cases: SGFieldContractCase[],
  nativeRoku: SGFieldContractNativeLane
): SGFieldContractComparison[] {
  const nativeById: Record<string, number> = {};
  for (let index = 0; index < nativeRoku.cases.length; index++) {
    nativeById[nativeRoku.cases[index].id] = index;
  }

  return cases.map(appCase => {
    const nativeIndex = nativeById[appCase.id];
    const nativeCase =
      nativeIndex === undefined ? undefined : nativeRoku.cases[nativeIndex];
    const appFacingComparable = normalizeRecord(appCase.comparable);
    const nativeComparable = nativeCase
      ? normalizeRecord(nativeCase.comparable)
      : undefined;

    if (!nativeRoku.available) {
      return {
        id: appCase.id,
        status: 'not-comparable',
        appFacingOutcome: appCase.outcome,
        nativeOutcome: 'unavailable',
        appFacingComparable,
      };
    }
    if (!nativeCase) {
      return {
        id: appCase.id,
        status: 'not-comparable',
        appFacingOutcome: appCase.outcome,
        nativeOutcome: 'missing',
        appFacingComparable,
      };
    }
    if (
      appCase.outcome !== 'completed' ||
      nativeCase.outcome !== 'completed'
    ) {
      return {
        id: appCase.id,
        status: 'not-comparable',
        appFacingOutcome: appCase.outcome,
        nativeOutcome: nativeCase.outcome,
        appFacingComparable,
        nativeComparable,
      };
    }

    return {
      id: appCase.id,
      status:
        JSON.stringify(appFacingComparable) === JSON.stringify(nativeComparable)
          ? 'match'
          : 'difference',
      appFacingOutcome: appCase.outcome,
      nativeOutcome: nativeCase.outcome,
      appFacingComparable,
      nativeComparable,
    };
  });
}

function summarizeComparisons(
  comparisons: SGFieldContractComparison[],
  nativeAvailable: boolean
): SGFieldContractSemanticStatus {
  if (!nativeAvailable) {
    return 'not-compared';
  }
  if (comparisons.some(value => value.status === 'difference')) {
    return 'complete-with-differences';
  }
  if (comparisons.some(value => value.status === 'not-comparable')) {
    return 'complete-with-not-comparable';
  }
  return 'parity';
}

function captureProvenance(): SGFieldContractProvenance {
  const result: SGFieldContractProvenance = {
    platform: AppUtils.getPlatform(),
  };
  if (!__ROKU__) {
    return result;
  }

  try {
    const device = AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
    if (!device || !device.deviceInfo) {
      return result;
    }
    result.deviceModel = device.deviceInfo.GetModel();
    result.firmwareVersion = device.deviceInfo.GetVersion();
    result.osVersion = normalizeValue(device.deviceInfo.GetOSVersion());
  } catch (_error) {
    // Provenance is optional discovery metadata; omit unavailable values.
    return result;
  }
  return result;
}

function normalizeRecord(
  value: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const keys = Object.keys(value).sort();
  for (const key of keys) {
    result[key] = normalizeValue(value[key]);
  }
  return result;
}

function normalizeValue(value: unknown): unknown {
  if (value === undefined) {
    return '[undefined]';
  }
  if (value === null) {
    return '[null]';
  }
  if (Array.isArray(value)) {
    return value.map(item => normalizeValue(item));
  }
  if (typeof value === 'object') {
    return normalizeRecord(value as Record<string, unknown>);
  }
  return value;
}

function normalizeFieldType(value: unknown): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value;
}

function semanticMapKind(value: unknown): unknown {
  if (
    value === 'object' ||
    value === 'associative-array' ||
    value === 'roAssociativeArray'
  ) {
    return 'map';
  }
  return value;
}

function valueOrMissing(value: unknown): unknown {
  return value === undefined || value === null ? '[missing]' : value;
}

function valueKind(value: unknown): string {
  if (value === undefined) {
    return 'undefined';
  }
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  return typeof value;
}

function createProbeNode<T extends ISGNNode>(nodeType: string): T {
  const node = CreateObject<T>('roSGNode', nodeType);
  activeProbeNodes.push(node);
  return node;
}

function detachProbeNodes(): void {
  for (let index = activeProbeNodes.length - 1; index >= 0; index--) {
    const node = activeProbeNodes[index];
    const parent = node.getParent();
    if (parent) {
      parent.removeChild(node);
    }
  }
  activeProbeNodes = [];
}
