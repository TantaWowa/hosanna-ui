import { type FC, useEffect } from 'react';
import { fetchDeviceInfo, useDeviceStore } from '../store/device-store';

type SectionProps = {
  title: string;
  data?: Record<string, unknown> | null;
};

function formatValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

const FieldSection: FC<SectionProps> = ({ title, data }) => {
  const entries = Object.entries(data ?? {}).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return null;

  return (
    <section className="min-w-0 border border-gray-700 bg-gray-800 rounded-md overflow-hidden">
      <div className="px-3 py-2 border-b border-gray-700 text-sm font-semibold text-gray-200 bg-gray-800">
        {title}
      </div>
      <div className="divide-y divide-gray-700/80">
        {entries.map(([key, value]) => (
          <div key={key} className="grid grid-cols-[12rem_minmax(0,1fr)] gap-3 px-3 py-2 text-sm">
            <div className="text-gray-400 break-words">{key}</div>
            <pre className="text-gray-100 whitespace-pre-wrap break-words font-mono text-xs leading-5">
              {formatValue(value)}
            </pre>
          </div>
        ))}
      </div>
    </section>
  );
};

const ReloadButton: FC<{ isLoading: boolean }> = ({ isLoading }) => (
  <button
    type="button"
    onClick={() => fetchDeviceInfo(true)}
    className="px-3 py-1.5 bg-gray-800 text-gray-200 rounded-md hover:bg-gray-600 transition-colors text-sm font-medium border border-gray-600"
    title="Reload device info"
  >
    {isLoading ? 'Reloading...' : 'Reload'}
  </button>
);

const DevicePage: FC = () => {
  const deviceInfo = useDeviceStore((state) => state.deviceInfo);
  const isLoading = useDeviceStore((state) => state.isLoading);
  const error = useDeviceStore((state) => state.error);
  const lastUpdatedAt = useDeviceStore((state) => state.lastUpdatedAt);

  useEffect(() => {
    if (!deviceInfo) fetchDeviceInfo();
  }, [deviceInfo]);

  const hosanna = deviceInfo?.hosanna ?? {};
  const launch = deviceInfo?.launch ?? {};
  const launchParams = launch.params && typeof launch.params === 'object'
    ? launch.params as Record<string, unknown>
    : {};
  const globalInfo = hosanna.global && typeof hosanna.global === 'object'
    ? hosanna.global as Record<string, unknown>
    : {};
  const overview = deviceInfo
    ? {
        platform: deviceInfo.platform,
        expression: hosanna.expression,
        orientation: hosanna.orientation,
        devicePreset: hosanna.devicePreset,
        deviceDpi: hosanna.deviceDpi,
        deviceQuality: hosanna.deviceQuality,
        capturedAt: new Date(deviceInfo.capturedAt).toLocaleString(),
      }
    : {};

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden bg-gray-700 text-gray-100">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6 md:py-4 border-b border-gray-700 shadow-md bg-gray-700 shrink-0">
        <ReloadButton isLoading={isLoading} />
        <div className="min-w-0 text-sm text-gray-300">
          <span className="font-semibold text-gray-100">Device info</span>
          <span className="ml-3 text-gray-400">
            {lastUpdatedAt ? `Updated ${new Date(lastUpdatedAt).toLocaleTimeString()}` : isLoading ? 'Loading snapshot...' : 'No snapshot loaded'}
          </span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4 md:px-6 md:py-4">
        {error ? (
          <div className="mb-4 rounded-md border border-red-500/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        {!deviceInfo ? (
          <div className="max-w-xl text-sm text-gray-400">
            <div className="mb-3">{isLoading ? 'Loading device info...' : 'No device info loaded.'}</div>
            <ReloadButton isLoading={isLoading} />
          </div>
        ) : (
          <div className="grid gap-3">
            <FieldSection title="Overview" data={overview} />
            <FieldSection title="Resolution and Screen" data={{
              resolutionInfo: hosanna.resolutionInfo,
              screenInfo: hosanna.screenInfo,
            }} />
            <FieldSection title="Preset" data={deviceInfo.preset ?? null} />
            <FieldSection title="Launch Params" data={{ search: launch.search, ...launchParams }} />
            <FieldSection title="Runtime Globals" data={globalInfo} />
            <FieldSection title="Native Device" data={deviceInfo.native} />
            <FieldSection title="App" data={deviceInfo.app} />
            <FieldSection title="Playback" data={deviceInfo.playback} />
            <FieldSection title="Unavailable" data={deviceInfo.unavailable} />
            <FieldSection title="Raw Snapshot" data={{ json: deviceInfo }} />
          </div>
        )}
      </div>
    </div>
  );
};

export default DevicePage;
