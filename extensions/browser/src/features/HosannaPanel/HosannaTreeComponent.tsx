import { useCallback, useEffect, useRef, useState, type FC } from "react";
import { useLoadingStore } from "../../store/loading-store";
import { useHosannaStore } from "../../store/hosanna-store";
import { useErrorsStore } from "../../store/errors-store";
import { useNavStore } from "../../store/nav-store";
import { useTreeAutoScroll } from "../../hooks/useTreeAutoScroll";
import ErrorsBlock from "../../components/NodeTree/ErrorsBlock";
import SearchInput from "../../components/shared/SearchInput";
import UpdatePanelButton from "../../components/shared/UpdatePanelButton";
import GeneratedIdsToggle from "../../components/shared/GeneratedIdsToggle";
import ErrorButton from "../../components/shared/ErrorButton";
import ClearSelectedHighlightButton from "../../components/shared/ClearSelectedHighlightButton";
import SetFocusButton from "../../components/shared/SetFocusButton";
import GoToFocusedViewButton from "../../components/shared/GoToFocusedViewButton";
import PrintSGViewsButton from "../../components/shared/PrintSGViewsButton";
import PrintHSViewsButton from "../../components/shared/PrintHSViewsButton";
import TreeViewToolbar from "../../components/shared/TreeViewToolbar";
import TreeExpandCollapseButtons from "../../components/shared/TreeExpandCollapseButtons";
import TreeNode from "../../components/NodeTree";
import { useDebuggerHiddenStore } from "../../store/debugger-hidden-store";
import { sendMessageToServer } from "../../utils/socketUtils";
import { WebSocketMessageEnum } from "../../types";
import { useTreeExpansion } from "../../hooks/useTreeExpansion";
import { findTreeMatches } from "../../utils/searchUtils";
import { collectHsCollapsibleKeys } from "../../utils/treeExpander";
import { useSearchNavigation } from "../../hooks/useSearchNavigation";

type HosannaTreeComponentProps = {};

const HosannaTreeComponent: FC<HosannaTreeComponentProps> = () => {
  const { isLoading, setIsLoading } = useLoadingStore();
  const tree = useHosannaStore((state) => state.tree);
  const selectedId = useHosannaStore((state) => state.selectedId);
  const selectedHid = useHosannaStore((state) => state.selectedHid);
  const setSelectedId = useHosannaStore((state) => state.setSelectedId);
  const setSelectedHid = useHosannaStore((state) => state.setSelectedHid);
  const errors = useErrorsStore((state) => state.errors);
  const hiddenRootIds = useDebuggerHiddenStore((s) => s.hiddenRootIds);

  const [searchQuery, setSearchQuery] = useState("");
  const [matchWholeWord, setMatchWholeWord] = useState(false);
  const searchRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Delay (ms) after refreshing tree before applying search so the node is in the tree. */
  const SEARCH_AFTER_REFRESH_MS = 800;

  const { collapsedNodes, setCollapsedNodes, version } = useTreeExpansion(tree, selectedHid);
  const setRequestScrollToSelection = useNavStore((state) => state.setRequestScrollToSelection);
  useTreeAutoScroll({ selectedId, selectedHid, panel: 'hs', collapsedNodes });

  const navigateToSearchResult = useCallback(
    (result: { id: string; _hid?: string }) => {
      // Use _hid for selection - tree uses _hid for nodeKey (id can mismatch in HS)
      const key = result._hid ?? result.id;
      setSelectedId(key);
      setSelectedHid(result._hid || null);
      setRequestScrollToSelection('hs');
    },
    [setSelectedId, setSelectedHid, setRequestScrollToSelection]
  );

  const { totalResults, currentResultIndex, onNavigate } = useSearchNavigation({
    searchQuery,
    data: tree,
    findMatches: findTreeMatches,
    onNavigate: navigateToSearchResult,
    matchWholeWord,
  });

  const handleNavigateToError = useCallback(() => {
    const isSomeElementHasError = errors.some(
      (error) => error._hid === selectedId
    );
    if (isSomeElementHasError) return;

    const firstElement = errors[0];
    if (!firstElement) return;

    setSelectedId(firstElement?._hid ?? null);
    setSelectedHid(firstElement?._hid);
    setRequestScrollToSelection('hs');
  }, [errors, selectedId, setSelectedId, setSelectedHid, setRequestScrollToSelection]);

  useEffect(() => {
    return () => {
      if (searchRefreshTimerRef.current != null) {
        clearTimeout(searchRefreshTimerRef.current);
        searchRefreshTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (tree) {
      setIsLoading(false);
      return;
    }

    if (errors.length > 0) {
      handleNavigateToError();
    }
  }, [tree, errors.length, handleNavigateToError, setIsLoading]);

  const handleSearch = useCallback((value: string) => {
    if (value.trim() === "") {
      if (searchRefreshTimerRef.current != null) {
        clearTimeout(searchRefreshTimerRef.current);
        searchRefreshTimerRef.current = null;
      }
      setSearchQuery("");
      return;
    }
    // Refresh tree first so the searched node is present, then apply search after a short wait
    sendMessageToServer(WebSocketMessageEnum.GetHsViews);
    if (searchRefreshTimerRef.current != null) {
      clearTimeout(searchRefreshTimerRef.current);
    }
    searchRefreshTimerRef.current = setTimeout(() => {
      searchRefreshTimerRef.current = null;
      setSearchQuery(value);
    }, SEARCH_AFTER_REFRESH_MS);
  }, []);

  const handleReload = useCallback(() => {
    setIsLoading(true);
    useNavStore.getState().setPendingGoToFocusedViewPanel('hs');
    sendMessageToServer(WebSocketMessageEnum.GetFocusedView);
    sendMessageToServer(WebSocketMessageEnum.GetHsViews);
    setTimeout(() => {
      sendMessageToServer(WebSocketMessageEnum.GetSGViews);
      sendMessageToServer(WebSocketMessageEnum.GetCollectionView);
    }, 1000);
  }, [setIsLoading]);

  const handleExpandAllTree = useCallback(() => {
    setCollapsedNodes(new Set());
  }, [setCollapsedNodes]);

  const handleCollapseAllTree = useCallback(() => {
    setCollapsedNodes(new Set(collectHsCollapsibleKeys(tree, hiddenRootIds)));
  }, [tree, hiddenRootIds, setCollapsedNodes]);

  return (
    <div className="flex-1 min-w-0 box-border pt-0 h-full overflow-auto border-r bg-gray-700 border-gray-800">
      <div className="sticky pt-3 md:px-6 md:pt-4 md:pb-3 border-b border-gray-700 shadow-md top-0 pb-1 left-0 right-0 w-full bg-gray-700 py-3 md:py-4 z-10">
        <TreeViewToolbar>
          <UpdatePanelButton
            onClick={handleReload}
            text="Update Tree"
            isLoading={isLoading}
          />
          <GeneratedIdsToggle />
          <ErrorButton />
          <SetFocusButton selectedId={selectedId} selectedHid={selectedHid} />
          <GoToFocusedViewButton panel="hs" />
          <PrintSGViewsButton />
          <PrintHSViewsButton />
          {selectedId && (
            <ClearSelectedHighlightButton />
          )}
        </TreeViewToolbar>
        <ErrorsBlock key={selectedId} />
        <SearchInput
          onChange={handleSearch}
          totalResults={totalResults}
          currentResultIndex={currentResultIndex}
          onNavigate={onNavigate}
          matchWholeWord={matchWholeWord}
          onMatchWholeWordChange={setMatchWholeWord}
        />
        <TreeExpandCollapseButtons
          visible={!!tree}
          onExpandAll={handleExpandAllTree}
          onCollapseAll={handleCollapseAllTree}
          className="mt-2"
        />
      </div>
      <div className="px-4 pt-3 md:px-6 md:pt-4 md:pb-3">
        <TreeNode
          key={version}
          nodeTree={tree}
          selectedId={selectedId}
          setSelectedId={setSelectedId}
          searchQuery={searchQuery}
          collapsedNodes={collapsedNodes}
          setCollapsedNodes={setCollapsedNodes}
        />
      </div>
    </div>
  );
};

export default HosannaTreeComponent;
