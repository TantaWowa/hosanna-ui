import ResizableColumns from "../components/shared/ResizableColumns";
import CVElementProperties from "../features/CollectionViewPanel/CVElementProperties";
import CollectionViewTreeComponent from "../features/CollectionViewPanel/CollectionViewTreeComponent";
import CVRecorderConfig from "../features/CollectionViewPanel/CVRecorderConfig";
import CVRecorderTimeline from "../features/CollectionViewPanel/CVRecorderTimeline";
import { useCVRecorderStore } from "../store/cv-recorder-store";

const CollectionViewPage = () => {
  const recorderState = useCVRecorderStore((s) => s.state);

  const leftPanel = (
    <div className="flex flex-col h-full min-h-0">
      {recorderState === 'configuring' && (
        <div className="p-2 border-b border-[var(--vscode-panel-border)]">
          <CVRecorderConfig />
        </div>
      )}
      {recorderState === 'recording' && (
        <div className="px-3 py-2 text-xs text-red-400 bg-red-950/30 border-b border-red-900/50 flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          Recording... Navigate the app to capture changes.
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-hidden">
        <CollectionViewTreeComponent />
      </div>
    </div>
  );

  const rightPanel =
    recorderState === 'stopped' ? (
      <CVRecorderTimeline />
    ) : (
      <CVElementProperties />
    );

  return (
    <div className="relative flex flex-col w-full h-full min-w-0 min-h-0">
      <ResizableColumns left={leftPanel} right={rightPanel} />
    </div>
  );
};

export default CollectionViewPage;
