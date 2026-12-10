import { useEffect, useRef, useState, type FC } from "react";
import { NavTab, type ErrorItemType } from "../../types/store";
import { WebSocketMessageEnum } from "../../types";
import ErrorDetailsComponent from "../shared/ErrorDetailsComponent";
import { useElementPropertiesStore } from "../../store/elementProperties-store";
import { useErrorsStore } from "../../store/errors-store";
import { useRegistryStore } from "../../store/registry-store";
import ObjectPropertiesComponent from "./ObjectPropertiesComponent";
import ElementSummaryComponent from "./ElementSummaryComponent";
import HeaderDetails from "./HeaderDetails";
import RegistryDetails from "./RegistryDetails";
import Breadcrumbs from "./Breadcrumbs";
import { useWebSocketElementData } from "./hooks/useWebSocketElementData";
import { sendMessageToServer } from "../../utils/socketUtils";
import { findParentArrayItem } from "./utils/registryArrayUtils";
import { buildFieldErrorMessagesFromItems } from "./utils/buildFieldErrorMessages";

type ElementDetailsProps = {
  type: NavTab;
  selectedId: string | null;
  element?: Record<string, unknown> | null;
};

const ElementDetails: FC<ElementDetailsProps> = ({
  type,
  selectedId,
  element,
}) => {
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollToTop = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const registryTree = useRegistryStore((state) => state.registryTree);
  const selectedKey = useRegistryStore((state) => state.selectedKey);

  const hsObjDetails = useElementPropertiesStore((state) => state.hsObjDetails);
  const sgObjDetails = useElementPropertiesStore((state) => state.sgObjDetails);
  const cvObjDetails = useElementPropertiesStore((state) => state.cvObjDetails);
  const iocObjDetails = useElementPropertiesStore((state) => state.iocObjDetails);

  // Subscribe only to the breadcrumbs slice
  const breadcrumbs = useElementPropertiesStore((state) => state.breadcrumbs);
  const setBreadcrumbs = useElementPropertiesStore(
    (state) => state.setBreadcrumbs
  );
  const clearObjDetails = useElementPropertiesStore(
    (state) => state.clearObjDetails
  );

  const stringifyBreadcrumbs = breadcrumbs.join("|") || "";
  const isHosannaTab = type === NavTab.Hosanna;
  const isSGTab = type === NavTab.SGNode;
  const isCollectionViewTab = type === NavTab.CollectionView;
  const isRegistryTab = type === NavTab.Registry;
  const isIoCTab = type === NavTab.IoC;

  const handleRegistryChange = (key: string, value: unknown) => {
    if (isRegistryTab) {
      const currentRegistry = useRegistryStore.getState().registry;
      const parentInfo = findParentArrayItem(key, currentRegistry);

      if (parentInfo) {
        const { parentKey, index, parentItem } = parentInfo;
        const newArray = [...(parentItem.value as unknown[])];
        newArray[index] = value;

        sendMessageToServer(WebSocketMessageEnum.UpdateRegistry,
          { key: parentKey, value: newArray });

        return;
      }

      // Regular key update
      sendMessageToServer(WebSocketMessageEnum.UpdateRegistry, {
        key,
        value
      });
    }
  };

  function handleRegistryRemoveItem(key: string) {
    if (isRegistryTab) {
      if (key === '__clear_all__') {
        sendMessageToServer(WebSocketMessageEnum.ClearRegistry);
      } else if (!key.includes('.')) {
        // Section-only key - refuse to delete to avoid removing entire section
        return;
      } else {
        const currentRegistry = useRegistryStore.getState().registry;
        const parentInfo = findParentArrayItem(key, currentRegistry);

        if (parentInfo) {
          const { parentKey, index, parentItem } = parentInfo;
          const newArray = [...(parentItem.value as unknown[])];
          newArray.splice(index, 1);

          sendMessageToServer(WebSocketMessageEnum.UpdateRegistry,
            { key: parentKey, value: newArray });
        } else {
          // Regular key removal
          sendMessageToServer(WebSocketMessageEnum.RemoveRegistry, {
            key
          });
        }
      }
    }
  }

  // For Registry, don't fetch data and don't highlight elements
  const shouldFetchData = !isRegistryTab;
  const hasRegistryData = isRegistryTab && selectedId;

  // WebSocket data management (disabled for Registry)
  const getCurrentObjDetails = () => {
    if (isHosannaTab) return hsObjDetails;
    if (isSGTab) {
      const sg = sgObjDetails;
      const hs = hsObjDetails;
      // SG node data from GetSGViewById does not include "control"; merge from HS when available
      if (sg && hs && !('control' in sg) && 'control' in hs) {
        return { ...sg, control: hs.control };
      }
      return sg || hs;
    }
    if (isCollectionViewTab) return cvObjDetails;
    if (isIoCTab) return iocObjDetails;
    return hsObjDetails;
  };

  const objDetails = getCurrentObjDetails();
  const hasData = objDetails && Object.keys(objDetails).length > 0;

  // Get fullObjDetails for summary component for summary component (independent of breadcrumbs)
  const fullObjDetails = useElementPropertiesStore((state) => state.fullObjDetails);
  const loading = useElementPropertiesStore((state) => state.loading);
  
  
  const shouldShowSummary = isHosannaTab 
    ? fullObjDetails !== null 
    : hasData;
  const shouldShowTable = isHosannaTab
    ? (hasData || (selectedId && loading))
    : hasData;

  // WebSocket data management
  const {
    handleGetData,
    handleGetFullData,
    handleGetFragmentChildMappedProperties,
    updateElementField,
  } = useWebSocketElementData(shouldFetchData ? {
    type,
    selectedId,
    element,
    breadcrumbs,
    objDetails,
  } : {
    type,
    selectedId: null,
    element: null,
    breadcrumbs: [],
    objDetails: null,
  });

  useEffect(() => {
    // Set breadcrumbs first, then partially clear data to prevent cross-element property mixing
    if (selectedId && isHosannaTab) {
      // For mainScene, don't set breadcrumbs to "state" since it doesn't have HS view state
      const isMainScene = selectedId === 'mainScene';
      setBreadcrumbs(isMainScene ? [] : ["state"]);
      // Clear fullObjDetails to prevent showing properties from previous element
      // But only if it's a different element to avoid flickering
      const currentFullObjDetails = useElementPropertiesStore.getState().fullObjDetails;
      const isSameElement = currentFullObjDetails && selectedId && currentFullObjDetails._hid === selectedId;
      if (!isSameElement) {
        useElementPropertiesStore.setState({ objDetails: {}, fullObjDetails: null });
      } else {
        // Still clear objDetails even for same element to refresh property table
        useElementPropertiesStore.setState({ objDetails: {} });
      }
    } else if (selectedId && isSGTab) {
      setBreadcrumbs([]);
      useElementPropertiesStore.setState({ objDetails: {} });
    } else if (selectedId && isCollectionViewTab) {
      setBreadcrumbs([]);
      useElementPropertiesStore.setState({ objDetails: {} });
    } else if (selectedId && isIoCTab) {
      setBreadcrumbs([]);
      useElementPropertiesStore.setState({ iocObjDetails: {} });
    } else {
      clearObjDetails();
      return;
    }

    if (!isCollectionViewTab) {
      if (!isHosannaTab) {
        handleGetData();
      }
      handleGetFragmentChildMappedProperties();
      if (isHosannaTab || isSGTab || isRegistryTab || isIoCTab) {
        handleGetFullData();
      }
    } else {
      // CollectionView tab: fetch data for fragment children (poster, label, etc.)
      handleGetData();
      handleGetFragmentChildMappedProperties();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // Measure the header height
  useEffect(() => {
    const updateHeight = () => {
      const headerElement = document.querySelector(
        "[data-header-details]"
      ) as HTMLElement;
      if (headerElement) {
        setHeaderHeight(headerElement.offsetHeight);
      }
    };

    updateHeight();

    const resizeObserver = new ResizeObserver(updateHeight);
    const headerElement = document.querySelector("[data-header-details]");
    if (headerElement) {
      resizeObserver.observe(headerElement);
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, [selectedId, type, element]);

  useEffect(() => {
    handleGetData();
  }, [stringifyBreadcrumbs, handleGetData]);

  return (
    <div
      ref={scrollRef}
      className="min-w-0 flex flex-col h-full overflow-y-auto overflow-x-auto bg-gray-800"
    >
      <HeaderDetails
        selectedId={selectedId}
        element={element}
        type={type}
        setBreadcrumbs={setBreadcrumbs}
      />
      <div className="px-6 pb-5">
        <ElementErrors
          objDetails={objDetails}
          type={type}
          selectedId={selectedId}
        />
        {shouldShowSummary && <ElementSummaryComponent />}
        {shouldShowTable && (
          <ObjectPropertiesContainer
            objDetails={objDetails}
            onChange={updateElementField}
            headerHeight={headerHeight}
            scrollToTop={scrollToTop}
            showBreadcrumbsWhenEmpty={isHosannaTab && !hasData && loading}
            type={type}
            selectedId={selectedId}
          />
        )}
        {hasRegistryData && (
          <RegistryDetails
            selectedId={selectedId}
            selectedKey={selectedKey}
            registryTree={registryTree}
            onChange={handleRegistryChange}
            onRemove={handleRegistryRemoveItem}
          />
        )}
        {isIoCTab && selectedId && !hasData && (
          <div className="text-center py-8">
            <h3 className="text-md font-medium text-gray-400 mb-2">No Properties Available</h3>
            <p className="text-sm text-gray-400">
              This IoC service doesn't have any configurable properties.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

// Renders errors; receives objDetails as prop. On SG tab, falls back to errors store when
// objDetails lacks errors (backend may not attach them to SG node data).
const ElementErrors: FC<{
  objDetails: Record<string, unknown> | null;
  type: NavTab;
  selectedId: string | null;
}> = ({ objDetails, type, selectedId }) => {
  const storeErrors = useErrorsStore((state) => state.errors);
  const fromObjDetails = (objDetails?.errors as ErrorItemType[]) || [];
  const firstObjStack = fromObjDetails[0]?.error?.stack as string | string[] | undefined;
  const hasObjDetailsWithStack =
    fromObjDetails.length > 0 &&
    (Array.isArray(firstObjStack)
      ? firstObjStack.length > 0
      : typeof firstObjStack === 'string' && firstObjStack.length > 0);

  const elementErrors = hasObjDetailsWithStack
    ? fromObjDetails
    : type === NavTab.SGNode && selectedId
      ? (storeErrors.find((e) => e.renderer_hid === selectedId)?.errors ?? [])
      : type === NavTab.Hosanna && selectedId
        ? (storeErrors.find((e) => e._hid === selectedId)?.errors ?? [])
        : [];

  return <ErrorDetailsComponent elementErrors={elementErrors} />;
};

// Computes fieldErrors (highlights + tooltips); receives objDetails as prop
const ObjectPropertiesContainer: FC<{
  objDetails: Record<string, unknown> | null;
  onChange: (field: string, value: unknown) => void;
  headerHeight: number;
  scrollToTop: () => void;
  showBreadcrumbsWhenEmpty?: boolean;
  type: NavTab;
  selectedId: string | null;
}> = ({ objDetails, onChange, headerHeight, scrollToTop, showBreadcrumbsWhenEmpty = false, type, selectedId }) => {
  const hasObjDetails = objDetails && Object.keys(objDetails).length > 0;
  const loading = useElementPropertiesStore((state) => state.loading);
  const allErrors = useErrorsStore((state) => state.errors);

  if (!hasObjDetails && showBreadcrumbsWhenEmpty) {
    return (
      <>
        <Breadcrumbs headerHeight={headerHeight} scrollToTop={scrollToTop} />
        <div className="min-h-[200px] flex items-center justify-center text-gray-400">
          {loading && (
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"></div>
              <span>Loading properties...</span>
            </div>
          )}
        </div>
      </>
    );
  }

  if (!hasObjDetails) return null;

  const isHosannaTab = type === NavTab.Hosanna;
  const isSGTab = type === NavTab.SGNode;

  const storeErrorItems =
    allErrors
      ?.filter(
        (error) =>
          error._hid === selectedId || (isSGTab && error.renderer_hid === selectedId)
      )
      ?.flatMap((c) => c.errors ?? []) ?? [];

  const objDetailsErrorItems = (objDetails?.errors as ErrorItemType[] | undefined) ?? [];
  const combinedErrorItems = [...storeErrorItems, ...objDetailsErrorItems];

  const fieldErrors = buildFieldErrorMessagesFromItems(combinedErrorItems, isHosannaTab, isSGTab);

  return (
    <ObjectPropertiesComponent
      objDetails={objDetails}
      onChange={onChange}
      fieldErrors={fieldErrors}
      headerHeight={headerHeight}
      scrollToTop={scrollToTop}
    />
  );
};


export default ElementDetails;
