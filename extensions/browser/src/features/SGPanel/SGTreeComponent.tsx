import { useCallback, useEffect, useRef, useState, type FC } from "react";
import { useSGNodeStore } from "../../store/sgnode-store";
import { useErrorsStore } from "../../store/errors-store";
import { useLoadingStore } from "../../store/loading-store";
import { useNavStore } from "../../store/nav-store";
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
import { useTreeAutoScroll } from "../../hooks/useTreeAutoScroll";
import { findTreeMatches } from "../../utils/searchUtils";
import { collectSgCollapsibleKeys } from "../../utils/treeExpander";
import { useSearchNavigation } from "../../hooks/useSearchNavigation";

type SGTreeComponentProps = {};

const SGTreeComponent: FC<SGTreeComponentProps> = () => {
  const tree = useSGNodeStore((state) => state.tree);
  const selectedId = useSGNodeStore((state) => state.selectedId);
  const selectedHid = useSGNodeStore((state) => state.selectedHid);
  const setSelectedId = useSGNodeStore((state) => state.setSelectedId);
  const setSelectedHid = useSGNodeStore((state) => state.setSelectedHid);
  const errors = useErrorsStore((state) => state.errors);
  const { isLoading, setIsLoading } = useLoadingStore();
  const hiddenRootIds = useDebuggerHiddenStore((s) => s.hiddenRootIds);

  const [searchQuery, setSearchQuery] = useState("");
  const [matchWholeWord, setMatchWholeWord] = useState(false);
  const searchRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Delay (ms) after refreshing tree before applying search so the node is in the tree. */
  const SEARCH_AFTER_REFRESH_MS = 800;

  const { collapsedNodes, setCollapsedNodes } = useTreeExpansion(tree, selectedHid || selectedId);
  const setRequestScrollToSelection = useNavStore((state) => state.setRequestScrollToSelection);
  useTreeAutoScroll({ selectedId: selectedHid || selectedId, selectedHid, panel: 'sg', collapsedNodes });

  const navigateToSearchResult = useCallback(
    (result: { id: string; _hid?: string }) => {
      const key = result._hid ?? result.id ?? null;
      setSelectedId(key);
      setSelectedHid(key);
      setRequestScrollToSelection('sg');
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

    setIsLoading(true);

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (errors.length > 0) {
      handleNavigateToError();
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errors.length]);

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
    sendMessageToServer(WebSocketMessageEnum.GetSGViews);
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
    useNavStore.getState().setPendingGoToFocusedViewPanel('sg');
    sendMessageToServer(WebSocketMessageEnum.GetFocusedView);
    sendMessageToServer(WebSocketMessageEnum.GetSGViews);
    setTimeout(() => {
      sendMessageToServer(WebSocketMessageEnum.GetCollectionView);
      sendMessageToServer(WebSocketMessageEnum.GetHsViews);
    }, 1000);
  }, [setIsLoading]);

  const handleExpandAllTree = useCallback(() => {
    setCollapsedNodes(new Set());
  }, [setCollapsedNodes]);

  const handleCollapseAllTree = useCallback(() => {
    setCollapsedNodes(new Set(collectSgCollapsibleKeys(tree, hiddenRootIds)));
  }, [tree, hiddenRootIds, setCollapsedNodes]);

  function handleNavigateToError() {
    const currentKey = selectedHid || selectedId;
    const isSomeElementHasError = errors.some(
      (error) =>
        error._hid === currentKey ||
        (error.renderer_hid != null && error.renderer_hid === currentKey)
    );

    if (isSomeElementHasError) return;

    const firstElement = errors[0];
    if (!firstElement) return;

    setSelectedId(firstElement._hid ?? null);
    setSelectedHid(firstElement._hid || null);
    setRequestScrollToSelection('sg');
  }
  return (
    <div className="flex-1 min-w-0 box-border pt-0 h-full overflow-auto border-r bg-gray-700 border-gray-800">
      <div className="sticky top-0 pb-1 px-4 pt-3 md:px-6 md:pt-4 md:pb-3 border-b border-gray-700 shadow-md left-0 right-0 w-full bg-gray-700 py-3 md:py-4 z-10">
        <TreeViewToolbar>
          <UpdatePanelButton
            onClick={handleReload}
            text="Update Tree"
            isLoading={isLoading}
          />
          <GeneratedIdsToggle />
          <ErrorButton />
          <SetFocusButton selectedId={selectedHid ?? selectedId} selectedHid={selectedHid} />
          <GoToFocusedViewButton panel="sg" />
          <PrintSGViewsButton />
          <PrintHSViewsButton />
          {(selectedHid || selectedId) && (
            <ClearSelectedHighlightButton />
          )}
        </TreeViewToolbar>
        <ErrorsBlock key={selectedHid || selectedId} />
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
          nodeTree={tree}
          selectedId={selectedHid || selectedId}
          setSelectedId={setSelectedId}
          searchQuery={searchQuery}
          collapsedNodes={collapsedNodes}
          setCollapsedNodes={setCollapsedNodes}
        />
      </div>
    </div>
  );
};
export default SGTreeComponent;
