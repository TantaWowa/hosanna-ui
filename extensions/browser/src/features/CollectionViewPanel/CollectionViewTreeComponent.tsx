import { useCallback, useEffect, useState, useRef } from "react";
import {
  sendMessageToServer,
  isWebSocketConnected,
} from "../../utils/socketUtils";
import { WebSocketMessageEnum } from "../../types";
import { useCollectionViewsStore } from "../../store/collectionViews-store";
import { useNavStore } from "../../store/nav-store";
import { useLoadingStore } from "../../store/loading-store";
import CVElementTree from "./CVElementTree";
import SearchInput from "../../components/shared/SearchInput";
import UpdatePanelButton from "../../components/shared/UpdatePanelButton";
import GeneratedIdsToggle from "../../components/shared/GeneratedIdsToggle";
import ClearSelectedHighlightButton from "../../components/shared/ClearSelectedHighlightButton";
import SetFocusButton from "../../components/shared/SetFocusButton";
import GoToFocusedViewButton from "../../components/shared/GoToFocusedViewButton";
import PrintSGViewsButton from "../../components/shared/PrintSGViewsButton";
import PrintHSViewsButton from "../../components/shared/PrintHSViewsButton";
import AutoRefreshButton from "../../components/shared/AutoRefreshButton";
import TreeViewToolbar from "../../components/shared/TreeViewToolbar";
import TreeExpandCollapseButtons from "../../components/shared/TreeExpandCollapseButtons";
import { useDebuggerHiddenStore } from "../../store/debugger-hidden-store";
import { useTreeAutoScroll } from "../../hooks/useTreeAutoScroll";
import { useSearchNavigation } from "../../hooks/useSearchNavigation";
import { findCVMatches } from "../../utils/searchUtils";
import { getCollectionViewPath } from "../../components/ElementDetails/utils/collectionViewUtils";
import { collectCvCollapsibleKeys } from "../../utils/cvTreeKeys";
import { useCVRecorderStore } from "../../store/cv-recorder-store";
import { stopCVRecording, resetCVRecording } from "./CVRecorder";
import { isDeviceCvRecordingActive } from "../../utils/deviceRecordingGuard";

const AUTO_UPDATE_INTERVAL_MS = 1000;

const CVRecordButton = () => {
  const recorderState = useCVRecorderStore((s) => s.state);
  const setState = useCVRecorderStore((s) => s.setState);
  const snapshotCount = useCVRecorderStore((s) => s.snapshots.length);

  if (recorderState === 'recording') {
    return (
      <button
        onClick={stopCVRecording}
        className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded bg-red-600 text-white hover:bg-red-700 transition-colors animate-pulse"
        title="Stop recording"
      >
        ■ Stop ({snapshotCount})
      </button>
    );
  }

  if (recorderState === 'stopped') {
    return (
      <button
        onClick={resetCVRecording}
        className="flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors"
        title="Clear recording"
      >
        Clear
      </button>
    );
  }

  return (
    <button
      onClick={() => setState('configuring')}
      className="flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors"
      title="Record CV navigation"
    >
      ● Rec
    </button>
  );
};

const CollectionViewTreeComponent = () => {
  const { isLoading, setIsLoading } = useLoadingStore();
  const collectionViews = useCollectionViewsStore(
    (state) => state.collectionViews
  );
  const setSelectedId = useCollectionViewsStore((state) => state.setSelectedId);
  const setSelectedHid = useCollectionViewsStore(
    (state) => state.setSelectedHid
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [matchWholeWord, setMatchWholeWord] = useState(false);
  const [autoUpdate, setAutoUpdate] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recorderState = useCVRecorderStore((s) => s.state);
  const deviceCvRecordingActive = recorderState === 'recording' && isDeviceCvRecordingActive();

  const selectedId = useCollectionViewsStore((state) => state.selectedId);
  const selectedHid = useCollectionViewsStore((state) => state.selectedHid);
  const hiddenRootIds = useDebuggerHiddenStore((s) => s.hiddenRootIds);
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(new Set());

  useTreeAutoScroll({ selectedId, selectedHid, panel: 'cv', collapsedNodes });
  useEffect(() => {
    if (!collectionViews) return;
    const key = selectedHid || selectedId;
    if (!key) return;
    let path = getCollectionViewPath(key, collectionViews);
    // When leaf (e.g. WebSGLabel _sg_xxx) isn't in index, try parent id so we expand to Fragment
    if (path.length === 0 && selectedId && selectedId !== key) {
      path = getCollectionViewPath(selectedId, collectionViews);
    }
    if (path.length === 0) return;
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      path.forEach((id) => next.delete(id));
      return next;
    });
  }, [collectionViews, selectedHid, selectedId]);

  const navigateToSearchResult = useCallback(
    (result: { id: string; _hid?: string }) => {
      const hid = result._hid;
      if (hid) {
        setSelectedId(hid);
        setSelectedHid(hid);
      }
    },
    [setSelectedId, setSelectedHid]
  );

  const { totalResults, currentResultIndex, onNavigate } = useSearchNavigation({
    searchQuery,
    data: collectionViews,
    findMatches: findCVMatches,
    onNavigate: navigateToSearchResult,
  });

  const fetchCollectionViewData = useCallback(() => {
    if (isDeviceCvRecordingActive()) return;
    if (isWebSocketConnected()) {
      sendMessageToServer(WebSocketMessageEnum.GetCollectionView);
    }
  }, []);

  useEffect(() => {
    if (isDeviceCvRecordingActive()) {
      setIsLoading(false);
      return;
    }

    fetchCollectionViewData();

    if (collectionViews) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionViews?.length]);

  useEffect(() => {
    if (deviceCvRecordingActive && autoUpdate) {
      setAutoUpdate(false);
    }
  }, [autoUpdate, deviceCvRecordingActive]);

  // Handle auto-update
  useEffect(() => {
    if (autoUpdate) {
      intervalRef.current = setInterval(() => {
        fetchCollectionViewData();
      }, AUTO_UPDATE_INTERVAL_MS);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [autoUpdate, fetchCollectionViewData]);

  const handleSearch = useCallback((value: string) => {
    setSearchQuery(value);
  }, []);

  const handleReload = useCallback(() => {
    if (isDeviceCvRecordingActive()) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    useNavStore.getState().setPendingGoToFocusedViewPanel('cv');
    sendMessageToServer(WebSocketMessageEnum.GetFocusedView);
    sendMessageToServer(WebSocketMessageEnum.GetCollectionView);
    setTimeout(() => {
      sendMessageToServer(WebSocketMessageEnum.GetHsViews);
      sendMessageToServer(WebSocketMessageEnum.GetSGViews);
    }, 1000);
  }, [setIsLoading]);

  const toggleAutoUpdate = useCallback(() => {
    if (isDeviceCvRecordingActive()) return;
    setAutoUpdate((prev) => !prev);
  }, []);

  const handleExpandAllTree = useCallback(() => {
    setCollapsedNodes(new Set());
  }, []);

  const handleCollapseAllTree = useCallback(() => {
    if (!collectionViews?.length) return;
    setCollapsedNodes(new Set(collectCvCollapsibleKeys(collectionViews, hiddenRootIds)));
  }, [collectionViews, hiddenRootIds]);

  return (
    <div className="flex-1 min-w-0 box-border pt-0 h-full overflow-auto border-r bg-gray-700 border-gray-800">
      <div className="sticky top-0 pb-1 px-4 pt-3 md:px-6 md:pt-4 md:pb-3 border-b border-gray-700 shadow-md left-0 right-0 w-full bg-gray-700 py-3 md:py-4 z-10">
        <TreeViewToolbar>
          <UpdatePanelButton
            onClick={handleReload}
            text="Update Tree"
            isLoading={isLoading || deviceCvRecordingActive}
            disabled={deviceCvRecordingActive}
          />
          <GeneratedIdsToggle />
          <SetFocusButton selectedId={selectedHid ?? selectedId} selectedHid={selectedHid} />
          <GoToFocusedViewButton panel="cv" />
          <PrintSGViewsButton />
          <PrintHSViewsButton />
          {selectedId && (
            <ClearSelectedHighlightButton />
          )}
          <CVRecordButton />
          <AutoRefreshButton
            autoUpdate={autoUpdate}
            onToggle={toggleAutoUpdate}
            disabled={deviceCvRecordingActive}
            className="ml-auto"
          />
        </TreeViewToolbar>
        <SearchInput
          onChange={handleSearch}
          totalResults={totalResults}
          currentResultIndex={currentResultIndex}
          onNavigate={onNavigate}
          matchWholeWord={matchWholeWord}
          onMatchWholeWordChange={setMatchWholeWord}
        />
        <TreeExpandCollapseButtons
          visible={!!collectionViews?.length}
          onExpandAll={handleExpandAllTree}
          onCollapseAll={handleCollapseAllTree}
          className="mt-2"
        />
      </div>
      <div className="px-4 pt-3 md:px-6 md:pt-4 md:pb-3">
        <CVElementTree
          searchQuery={searchQuery}
          collapsedNodes={collapsedNodes}
          setCollapsedNodes={setCollapsedNodes}
        />
      </div>
    </div>
  );
};

export default CollectionViewTreeComponent;
