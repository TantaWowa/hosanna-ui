import { type FC, type ReactNode } from 'react';
import { WebSocketMessageEnum } from '../types';
import {
  requestDiagnosticCommand,
  useDiagnosticsStore,
  type DiagnosticResponseEntry,
  type PlatformWarningEntry,
} from '../store/diagnostics-store';
import { useDeviceStore } from '../store/device-store';

type DiagnosticCommandButton = {
  label: string;
  command: WebSocketMessageEnum;
  payload?: unknown;
};

type DiagnosticSection = {
  title: string;
  commands: DiagnosticCommandButton[];
  responseCommands: WebSocketMessageEnum[];
  extra?: ReactNode;
};

function formatJson(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function extractSummaryText(value: unknown): string[] {
  if (!value || typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  const keys = [
    'appType',
    'runtime',
    'route',
    'currentGameId',
    'currentGameLabel',
    'screen',
    'cvHid',
    'enabled',
    'summary',
    'error',
  ];
  return keys
    .filter((key) => record[key] !== undefined && record[key] !== null)
    .map((key) => `${key}: ${formatJson(record[key]).replace(/\n/g, ' ')}`);
}

const CommandButton: FC<{ item: DiagnosticCommandButton; loading?: boolean }> = ({ item, loading }) => (
  <button
    type="button"
    onClick={() => requestDiagnosticCommand(item.command, item.payload as never)}
    className="h-8 px-3 rounded-md border border-gray-600 bg-gray-800 text-sm text-gray-100 hover:bg-gray-700 disabled:opacity-60 whitespace-nowrap"
    disabled={loading}
  >
    {loading ? `${item.label}...` : item.label}
  </button>
);

const ResponseBlock: FC<{ entry: DiagnosticResponseEntry }> = ({ entry }) => (
  <div className="rounded-md border border-gray-700 bg-gray-950/50 overflow-hidden">
    <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-800 text-xs">
      <span className="font-semibold text-cyan-200">{entry.command}</span>
      <span className="text-gray-500">{new Date(entry.receivedAt).toLocaleTimeString()}</span>
      {extractSummaryText(entry.data).map((line) => (
        <span key={line} className="rounded bg-gray-800 px-2 py-0.5 text-gray-300">
          {line}
        </span>
      ))}
    </div>
    <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs leading-5 text-gray-200">
      {formatJson(entry.data)}
    </pre>
  </div>
);

const PlatformWarnings: FC<{ warnings: PlatformWarningEntry[] }> = ({ warnings }) => (
  <div className="rounded-md border border-gray-700 bg-gray-800 overflow-hidden">
    <div className="px-3 py-2 border-b border-gray-700 text-sm font-semibold text-gray-100">
      Platform API Warnings
    </div>
    {warnings.length === 0 ? (
      <div className="px-3 py-3 text-sm text-gray-400">No platform warnings captured.</div>
    ) : (
      <div className="divide-y divide-gray-700">
        {warnings.map((warning) => (
          <div key={`${warning.appId ?? 'app'}-${warning.message}`} className="px-3 py-2 text-sm">
            <div className="flex flex-wrap gap-2 text-xs text-gray-400">
              {warning.appId ? <span>{warning.appId}</span> : null}
              <span>{warning.count}x</span>
              <span>{new Date(warning.lastSeenAt).toLocaleTimeString()}</span>
            </div>
            <div className="mt-1 text-amber-200 break-words">{warning.message}</div>
          </div>
        ))}
      </div>
    )}
  </div>
);

const DeviceSnapshot: FC = () => {
  const deviceInfo = useDeviceStore((state) => state.deviceInfo);
  const hosanna = deviceInfo?.hosanna ?? {};
  const overview = deviceInfo
    ? {
        platform: deviceInfo.platform,
        expression: hosanna.expression,
        orientation: hosanna.orientation,
        devicePreset: hosanna.devicePreset,
      }
    : null;

  return (
    <div className="rounded-md border border-gray-700 bg-gray-800 overflow-hidden">
      <div className="px-3 py-2 border-b border-gray-700 text-sm font-semibold text-gray-100">
        Runtime Snapshot
      </div>
      <pre className="min-h-16 whitespace-pre-wrap break-words p-3 font-mono text-xs leading-5 text-gray-200">
        {overview ? formatJson(overview) : 'No device snapshot loaded.'}
      </pre>
    </div>
  );
};

const DiagnosticPanel: FC<{ section: DiagnosticSection }> = ({ section }) => {
  const responses = useDiagnosticsStore((state) => state.responses);
  const loadingByCommand = useDiagnosticsStore((state) => state.loadingByCommand);
  const entries = section.responseCommands
    .map((command) => responses[command])
    .filter((entry): entry is DiagnosticResponseEntry => Boolean(entry));

  return (
    <section className="rounded-md border border-gray-700 bg-gray-800 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-700 px-3 py-2">
        <h2 className="mr-2 text-sm font-semibold text-gray-100">{section.title}</h2>
        {section.commands.map((item) => (
          <CommandButton
            key={`${section.title}-${item.label}`}
            item={item}
            loading={loadingByCommand[item.command]}
          />
        ))}
      </div>
      <div className="grid gap-2 p-3">
        {section.extra}
        {entries.length === 0 ? (
          <div className="text-sm text-gray-400">No result loaded.</div>
        ) : (
          entries.map((entry) => <ResponseBlock key={entry.command} entry={entry} />)
        )}
      </div>
    </section>
  );
};

const sections: DiagnosticSection[] = [
  {
    title: 'Framework',
    commands: [
      { label: 'App Structure', command: WebSocketMessageEnum.GetAppStructure },
      { label: 'Verify Screen', command: WebSocketMessageEnum.VerifyOnScreen },
      { label: 'Focus Graph', command: WebSocketMessageEnum.GetFocusGraph },
      { label: 'Native Hierarchy', command: WebSocketMessageEnum.GetNativeViewHierarchy },
      { label: 'Screenshot', command: WebSocketMessageEnum.CaptureScreenshot },
      { label: 'Reload Page', command: WebSocketMessageEnum.ReloadPage },
    ],
    responseCommands: [
      WebSocketMessageEnum.GetAppStructure,
      WebSocketMessageEnum.VerifyOnScreen,
      WebSocketMessageEnum.GetFocusGraph,
      WebSocketMessageEnum.GetNativeViewHierarchy,
      WebSocketMessageEnum.CaptureScreenshot,
      WebSocketMessageEnum.ReloadPage,
    ],
    extra: <DeviceSnapshot />,
  },
  {
    title: 'Tracing',
    commands: [
      { label: 'Focus On', command: WebSocketMessageEnum.SetFocusTracing, payload: { enabled: true, recordCandidates: true } },
      { label: 'Focus Trace', command: WebSocketMessageEnum.GetFocusResolutionTrace },
      { label: 'Lifecycle On', command: WebSocketMessageEnum.SetLifecycleTracing, payload: { enabled: true } },
      { label: 'Lifecycle', command: WebSocketMessageEnum.GetViewLifecycle, payload: {} },
      { label: 'Render Trace', command: WebSocketMessageEnum.GetRenderTrace },
      { label: 'Render Freq On', command: WebSocketMessageEnum.SetRenderFrequencyTracing, payload: { enabled: true } },
      { label: 'Render Freq', command: WebSocketMessageEnum.GetRenderFrequencyTrace },
      { label: 'Perf On', command: WebSocketMessageEnum.SetPerfTracing, payload: { enabled: true } },
      { label: 'Perf Report', command: WebSocketMessageEnum.GetPerfReport },
      { label: 'Reset Perf', command: WebSocketMessageEnum.ResetPerfData },
    ],
    responseCommands: [
      WebSocketMessageEnum.SetFocusTracing,
      WebSocketMessageEnum.GetFocusResolutionTrace,
      WebSocketMessageEnum.SetLifecycleTracing,
      WebSocketMessageEnum.GetViewLifecycle,
      WebSocketMessageEnum.GetRenderTrace,
      WebSocketMessageEnum.SetRenderFrequencyTracing,
      WebSocketMessageEnum.GetRenderFrequencyTrace,
      WebSocketMessageEnum.SetPerfTracing,
      WebSocketMessageEnum.GetPerfReport,
      WebSocketMessageEnum.ResetPerfData,
    ],
  },
  {
    title: 'Data And CollectionView',
    commands: [
      { label: 'Validate Bindings', command: WebSocketMessageEnum.ValidateDataBindings, payload: {} },
      { label: 'CV Trace On', command: WebSocketMessageEnum.SetCVRowLifecycleTracing, payload: { enabled: true } },
      { label: 'CV Row Trace', command: WebSocketMessageEnum.GetCVRowLifecycleTrace },
    ],
    responseCommands: [
      WebSocketMessageEnum.ValidateDataBindings,
      WebSocketMessageEnum.SetCVRowLifecycleTracing,
      WebSocketMessageEnum.GetCVRowLifecycleTrace,
    ],
  },
  {
    title: 'Game',
    commands: [
      { label: 'Game State', command: WebSocketMessageEnum.GetGameDebugState },
      { label: 'Pairing', command: WebSocketMessageEnum.GetGameControllerPairingState },
      { label: 'Open Controller', command: WebSocketMessageEnum.OpenGameControllerPopup, payload: { count: 1 } },
      { label: 'Close Controller', command: WebSocketMessageEnum.CloseGameControllerPopup },
      { label: 'Left', command: WebSocketMessageEnum.SendKeyEvent, payload: { key: 'Left', pressed: true } },
      { label: 'Right', command: WebSocketMessageEnum.SendKeyEvent, payload: { key: 'Right', pressed: true } },
      { label: 'Select', command: WebSocketMessageEnum.SendKeyEvent, payload: { key: 'Select', pressed: true } },
      { label: 'P1 A', command: WebSocketMessageEnum.SendGameControllerInput, payload: { playerIndex: 0, control: 'a', phase: 'press' } },
      { label: 'Reset Pairings', command: WebSocketMessageEnum.ResetGameControllerPairings },
    ],
    responseCommands: [
      WebSocketMessageEnum.GetGameDebugState,
      WebSocketMessageEnum.GetGameControllerPairingState,
      WebSocketMessageEnum.OpenGameControllerPopup,
      WebSocketMessageEnum.CloseGameControllerPopup,
      WebSocketMessageEnum.SendKeyEvent,
      WebSocketMessageEnum.SendGameControllerInput,
      WebSocketMessageEnum.ResetGameControllerPairings,
    ],
  },
];

const DiagnosticsPage: FC = () => {
  const warnings = useDiagnosticsStore((state) => state.platformWarnings);
  const clearAllDiagnostics = useDiagnosticsStore((state) => state.clearAllDiagnostics);

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden bg-gray-700 text-gray-100">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6 md:py-4 border-b border-gray-800 bg-gray-700 shrink-0">
        <h1 className="text-sm font-semibold text-gray-100">Diagnostics</h1>
        <button
          type="button"
          onClick={clearAllDiagnostics}
          className="h-8 px-3 rounded-md border border-gray-600 bg-gray-800 text-sm text-gray-100 hover:bg-gray-700"
        >
          Clear
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4 md:px-6 md:py-4">
        <div className="grid gap-3">
          {sections.map((section) => (
            <DiagnosticPanel key={section.title} section={section} />
          ))}
          <PlatformWarnings warnings={warnings} />
        </div>
      </div>
    </div>
  );
};

export default DiagnosticsPage;
