import { useCallback, useState } from "react";
import { useLoadingStore } from "../../store/loading-store";
import { useRegistryStore } from "../../store/registry-store";
import { sendRegistryRequestWhenOpenOrNow } from "../../utils/socketUtils";
import SearchInput from "../../components/shared/SearchInput";
import UpdatePanelButton from "../../components/shared/UpdatePanelButton";
import RegistryTreeNodeComponent from "./RegistryTreeNode";
import { useSearchNavigation } from "../../hooks/useSearchNavigation";
import { findRegistryMatches } from "../../utils/searchUtils";

const RegistryTreeComponent = () => {
  const { isLoading, setIsLoading } = useLoadingStore();
  const tree = useRegistryStore((state) => state.registryTree);
  const selectedId = useRegistryStore((state) => state.selectedId);
  const setSelectedId = useRegistryStore((state) => state.setSelectedId);
  const setSelectedKey = useRegistryStore((state) => state.setSelectedKey);

  const [searchQuery, setSearchQuery] = useState("");
  const [matchWholeWord, setMatchWholeWord] = useState(false);

  const navigateToSearchResult = useCallback(
    (result: { id: string; key?: string }) => {
      setSelectedId(result.id);
      if (result.key) setSelectedKey(result.key);
    },
    [setSelectedId, setSelectedKey]
  );

  const { totalResults, currentResultIndex, onNavigate } = useSearchNavigation({
    searchQuery,
    data: tree,
    findMatches: findRegistryMatches,
    onNavigate: navigateToSearchResult,
    matchWholeWord,
  });

  const handleSearch = useCallback((value: string) => {
    setSearchQuery(value);
  }, []);

  const handleReload = useCallback(() => {
    setIsLoading(true);
    sendRegistryRequestWhenOpenOrNow();
  }, [setIsLoading]);

  const handleSelect = useCallback(
    (nodeId: string, nodeKey: string) => {
      setSelectedId(nodeId);
      setSelectedKey(nodeKey);
    },
    [setSelectedId, setSelectedKey]
  );

  return (
    <div className="flex-1 min-w-0 box-border pt-0 h-full overflow-auto border-r bg-gray-700 border-gray-800">
      <div className="sticky pt-3 md:px-6 md:pt-4 md:pb-3 border-b border-gray-700 shadow-md top-0 pb-1 left-0 right-0 w-full bg-gray-700 py-3 md:py-4 z-10">
        <SearchInput
          onChange={handleSearch}
          totalResults={totalResults}
          currentResultIndex={currentResultIndex}
          onNavigate={onNavigate}
          matchWholeWord={matchWholeWord}
          onMatchWholeWordChange={setMatchWholeWord}
        />
        <UpdatePanelButton
          onClick={handleReload}
          text="Update Registry"
          isLoading={isLoading}
        />
      </div>
      <div className="px-4 pt-3 md:px-6 md:pt-4 md:pb-3">
        <RegistryTreeNodeComponent
          nodeTree={tree}
          selectedId={selectedId}
          setSelectedId={handleSelect}
          searchQuery={searchQuery}
        />
      </div>
    </div>
  );
};

export default RegistryTreeComponent;
