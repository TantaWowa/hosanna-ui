import { type FC } from 'react';
import { useSettingsStore } from '../store/settings-store';
import { stopHighlighting } from '../utils/highlighter';
import type { LogLevel } from '../utils/loggingConfig';

type SettingsPageProps = {};

const SettingsPage: FC<SettingsPageProps> = () => {
  const {
    isHighlightOnHover,
    autoHideGeneratedIds,
    highlightSelectedElement,
    autoScrollOnTabSwitch,
    setIsHighlightOnHover,
    setAutoHideGeneratedIds,
    setHighlightSelectedElement,
    setAutoScrollOnTabSwitch,
    rokuIp,
    setRokuIp,
    logLevel,
    setLogLevel,
    noTrace,
    setNoTrace,
    noDebug,
    setNoDebug,
    noInfo,
    setNoInfo,
    noLog,
    setNoLog,
    noWarn,
    setNoWarn,
    noError,
    setNoError,
    editorProtocol,
    setEditorProtocol,
    projectSourcePath,
    setProjectSourcePath,
  } = useSettingsStore();

  const handleHighlightSelectedElement = (value: boolean) => {
    if (!value) {
      stopHighlighting();
      setHighlightSelectedElement(value);
      return;
    }
    setHighlightSelectedElement(value);
  };


  return (
    <div className="flex flex-col w-full h-full p-4 bg-gray-800">
      <div className="flex flex-col gap-4 py-4 w-1/2">
        <SettingsCheckboxItem
          label="Highlight elements on hover"
          value={isHighlightOnHover}
          onChange={setIsHighlightOnHover}
        />

        <SettingsCheckboxItem
          label="Auto hide generated ids"
          value={autoHideGeneratedIds}
          onChange={setAutoHideGeneratedIds}
        />

        <SettingsCheckboxItem
          label="Highlight selected element"
          value={highlightSelectedElement}
          onChange={handleHighlightSelectedElement}
        />

        <SettingsCheckboxItem
          label="Auto-scroll to corresponding item on tab switch"
          value={autoScrollOnTabSwitch}
          onChange={setAutoScrollOnTabSwitch}
        />

        <SettingsInputItem label="Device IP" value={rokuIp} onChange={setRokuIp} />

        <div className="border-t border-gray-600 pt-4 mt-4">
          <h3 className="text-white text-2xl font-semibold mb-4">Logging Configuration</h3>

          <SettingsSelectItem
            label="Log Level"
            value={logLevel}
            onChange={(value) => setLogLevel(value as LogLevel)}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'error', label: 'Error' },
              { value: 'warn', label: 'Warn' },
              { value: 'info', label: 'Info' },
              { value: 'debug', label: 'Debug' },
              { value: 'trace', label: 'Trace' },
              { value: 'all', label: 'All' },
            ]}
          />

          <div className="mt-4 space-y-2">
            <p className="text-gray-300 text-sm mb-2">Disable individual log levels (overrides log level):</p>
            <SettingsCheckboxItem
              label="Disable console.trace"
              value={noTrace}
              onChange={setNoTrace}
            />
            <SettingsCheckboxItem
              label="Disable console.debug"
              value={noDebug}
              onChange={setNoDebug}
            />
            <SettingsCheckboxItem
              label="Disable console.info"
              value={noInfo}
              onChange={setNoInfo}
            />
            <SettingsCheckboxItem
              label="Disable console.log"
              value={noLog}
              onChange={setNoLog}
            />
            <SettingsCheckboxItem
              label="Disable console.warn"
              value={noWarn}
              onChange={setNoWarn}
            />
            <SettingsCheckboxItem
              label="Disable console.error"
              value={noError}
              onChange={setNoError}
            />
          </div>
        </div>

        <div className="border-t border-gray-600 pt-4 mt-4">
          <h3 className="text-white text-2xl font-semibold mb-4">Editor Integration</h3>
          <p className="text-gray-400 text-sm mb-4">Stack trace lines in error details will link to your editor at the correct file and line.</p>

          <SettingsSelectItem
            label="Editor"
            value={editorProtocol}
            onChange={(value) => setEditorProtocol(value as 'cursor' | 'vscode')}
            options={[
              { value: 'cursor', label: 'Cursor' },
              { value: 'vscode', label: 'VS Code' },
            ]}
          />

          <div className="mt-4">
            <SettingsInputItem
              label="Project Source Path"
              value={projectSourcePath}
              onChange={setProjectSourcePath}
            />
            <p className="text-gray-500 text-xs mt-1 ml-0">
              Auto-populated when the app connects. Override manually if needed.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsPage;

function SettingsCheckboxItem({
  label,
  value,
  onChange,
  node,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  node?: React.ReactNode;
}) {
  return (
    <label className="grid grid-cols-2 items-center gap-2 text-white text-xl cursor-pointer">
      {label}
      {node ? node : <input type="checkbox" checked={value} className="w-6 h-6" onChange={() => onChange(!value)} />}
    </label>
  );
}


function SettingsInputItem({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid grid-cols-2 items-center gap-2 text-white text-xl cursor-pointer">
      {label}
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="border-2 border-gray-700 rounded-md py-2 px-4 w-fit"
      />
    </label>
  );
}

function SettingsSelectItem({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="grid grid-cols-2 items-center gap-2 text-white text-xl cursor-pointer">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-gray-700 hover:bg-gray-650 text-gray-300 border border-gray-600 hover:border-gray-500 rounded-lg px-3 py-1.5 text-sm font-medium cursor-pointer transition-all duration-200 focus:outline-none w-fit"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-gray-600 text-gray-300">
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
