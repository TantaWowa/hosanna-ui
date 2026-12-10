import { useScreenRecorderStore } from '../store/screen-recorder-store';
import { stopScreenRecording } from '../features/ScreenRecorder/ScreenRecorder';
import ScreenRecorderConfig from '../features/ScreenRecorder/ScreenRecorderConfig';
import ScreenRecorderTimeline from '../features/ScreenRecorder/ScreenRecorderTimeline';

const ScreenRecorderPage = () => {
  const recorderState = useScreenRecorderStore((s) => s.state);
  const setState = useScreenRecorderStore((s) => s.setState);
  const snapshotCount = useScreenRecorderStore((s) => s.snapshots.length);

  return (
    <div className="flex flex-col h-full w-full min-h-0 bg-[var(--vscode-editor-background)]">
      {/* Toolbar — matches panel chrome used elsewhere */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--vscode-panel-border)] bg-[var(--vscode-sideBar-background)] shrink-0">
        <div className="flex flex-col min-w-0">
          <span className="text-sm font-semibold text-[var(--vscode-foreground)]">Screen Recorder</span>
          <span className="text-xs text-[var(--vscode-descriptionForeground)] truncate">
            Capture focus, navigation, CV, and optional handler/render traces
          </span>
        </div>
        <div className="flex-1" />
        {recorderState === 'idle' && (
          <button
            onClick={() => setState('configuring')}
            className="px-4 py-2 text-sm rounded border border-[var(--vscode-button-border)] bg-[var(--vscode-button-secondaryBackground)] text-[var(--vscode-button-secondaryForeground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors"
          >
            Configure &amp; record
          </button>
        )}
        {recorderState === 'recording' && (
          <button
            onClick={stopScreenRecording}
            className="px-4 py-2 text-sm font-medium rounded bg-red-600 text-white hover:bg-red-700 transition-colors shadow-sm"
          >
            <span className="inline-block w-2 h-2 rounded-full bg-white mr-2 align-middle animate-pulse" />
            Stop ({snapshotCount} snapshot{snapshotCount !== 1 ? 's' : ''})
          </button>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {recorderState === 'idle' && (
          <div className="flex flex-col items-center justify-center h-full gap-6 text-center px-8 py-12">
            <div className="max-w-lg space-y-3">
              <h1 className="text-xl font-semibold text-[var(--vscode-foreground)]">Record a navigation session</h1>
              <p className="text-sm text-[var(--vscode-descriptionForeground)] leading-relaxed">
                Snapshots include focus, tab/screen/stack context, CollectionView slices, and any watched view fields.
                After you stop, the timeline shows diffs with clear labels for each step.
              </p>
            </div>
            <button
              onClick={() => setState('configuring')}
              className="px-6 py-2.5 text-sm font-medium rounded-md bg-[var(--vscode-button-background)] text-[var(--vscode-button-foreground)] hover:opacity-90 transition-opacity"
            >
              Configure &amp; start recording
            </button>
          </div>
        )}

        {recorderState === 'configuring' && <ScreenRecorderConfig />}

        {recorderState === 'recording' && (
          <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-6">
            <div className="flex items-center justify-center w-14 h-14 rounded-full bg-red-950/50 border border-red-800/60">
              <span className="inline-block w-4 h-4 rounded-full bg-red-500 animate-pulse" />
            </div>
            <div>
              <div className="text-lg font-semibold text-[var(--vscode-foreground)]">Recording</div>
              <p className="mt-2 text-sm text-[var(--vscode-descriptionForeground)] max-w-md leading-relaxed">
                Use the keyboard or remote on the device. Each key press schedules a snapshot after the settle delay.
              </p>
            </div>
            <div className="text-sm font-mono tabular-nums text-[var(--vscode-foreground)] bg-[var(--vscode-input-background)] border border-[var(--vscode-input-border)] rounded-lg px-4 py-2">
              {snapshotCount} snapshot{snapshotCount !== 1 ? 's' : ''} captured
            </div>
          </div>
        )}

        {recorderState === 'stopped' && <ScreenRecorderTimeline />}
      </div>
    </div>
  );
};

export default ScreenRecorderPage;
