import { useEffect } from "react";
import { toast } from "react-hot-toast";
import {
  WebSocketMessageEnum,
  type ShortTreeNodeType,
  type WebSocketMessage,
} from "../types";
import {
  getWebSocket,
  handleParseSocketMessage,
  subscribers,
  sendMessageToServer,
  sendDebuggerHiddenSubtreesSync,
} from "../utils/socketUtils";
import { useDebuggerHiddenStore } from "../store/debugger-hidden-store";
import { findCVElementByHid, findNodeByField, findNodeByPath, findSgNodeByHidOrId, findSgNodeHidForHsSelection } from "../utils";
import { useHosannaStore } from "../store/hosanna-store";
import { useLoadingStore } from "../store/loading-store";
import { useSGNodeStore } from "../store/sgnode-store";
import { useIoCStore } from "../store/ioc-store";
import { useRegistryStore } from "../store/registry-store";
import { useTextToSpeechStore } from "../store/text-to-speech-store";
import { useCollectionViewsStore } from "../store/collectionViews-store";
import { useFragmentStore } from "../store/fragment-store";
import { useErrorsStore } from "../store/errors-store";
import { useConnectionStore } from "../store/connection-store";
import { useFocusManagerStore } from "../store/focusManger-store";
import { useLogsStore } from "../store/logs-store";
import { NavTab } from "../types/store";
import type {
  ErrorComponentType,
  CollectionViewItem,
  CollectionViewRowType,
  CollectionViewRowCellType,
  FragmentElement,
  ViewElement,
} from "../types/store";
import { useElementPropertiesStore } from "../store/elementProperties-store";
import { normalizeRegistryNodesFromWire } from "../utils/registryPayload";
import { useNavStore } from "../store/nav-store";
import { useInstancePoolStore } from "../store/instance-pool-store";
import type { IGetDeviceInfoResponse, IGetInstancePoolResponse } from "../types/websocketResponses";
import { useSettingsStore } from "../store/settings-store";
import { useStylesStore } from "../store/styles-store";
import { clearPkgAssetsCache } from "../store/pkg-assets-store";
import { useDeviceStore } from "../store/device-store";
import { useFileSystemStore } from "../store/file-system-store";
import { isDiagnosticsResponseCommand, recordPlatformWarning, useDiagnosticsStore } from "../store/diagnostics-store";
import { useGameDebugStore } from "../store/game-debug-store";
import type {
  IFileSystemMutationResponse,
  IGetFileSystemEntryResponse,
  IGetFileSystemTreeResponse,
  IReadFileSystemFileResponse,
} from "../types/websocketResponses";

/** Suppress duplicate SetError toasts when the same error fires twice (e.g. React Strict Mode + double GetRegistry). */
let lastSetErrorToastText = "";
let lastSetErrorToastAt = 0;
const SET_ERROR_TOAST_DEDUP_MS = 500;

function toastSetErrorDeduped(display: string): void {
  const now = Date.now();
  if (
    display === lastSetErrorToastText &&
    now - lastSetErrorToastAt < SET_ERROR_TOAST_DEDUP_MS
  ) {
    return;
  }
  lastSetErrorToastText = display;
  lastSetErrorToastAt = now;
  toast.error(display);
}

export function useWebSocket() {
  const setObjDetails = useElementPropertiesStore(
    (state) => state.setObjDetails
  );
  const setFullObjDetails = useElementPropertiesStore(
    (state) => state.setFullObjDetails
  );
  const setHasStateAvailable = useElementPropertiesStore(
    (state) => state.setHasStateAvailable
  );
  const setMappedProperties = useElementPropertiesStore(
    (state) => state.setMappedProperties
  );
  const updateFullObjDetailsIfEmpty = useElementPropertiesStore(
    (state) => state.updateFullObjDetailsIfEmpty
  );

  const setHsObjDetails = useElementPropertiesStore(
    (state) => state.setHsObjDetails
  );
  const setSgObjDetails = useElementPropertiesStore(
    (state) => state.setSgObjDetails
  );
  const setCvObjDetails = useElementPropertiesStore(
    (state) => state.setCvObjDetails
  );
  const setIocObjDetails = useElementPropertiesStore(
    (state) => state.setIocObjDetails
  );

  const setHosannaTree = useHosannaStore((state) => state.setTree);
  const setHosannaSelectedId = useHosannaStore((state) => state.setSelectedId);
  const setHosannaSelectedHid = useHosannaStore(
    (state) => state.setSelectedHid
  );

  const setSGNodeTree = useSGNodeStore((state) => state.setTree);
  const setSGSelectedId = useSGNodeStore((state) => state.setSelectedId);
  const setSGSelectedHid = useSGNodeStore((state) => state.setSelectedHid);

  // activeTab is now accessed directly from store inside handlers to avoid stale closure

  const setCollectionViews = useCollectionViewsStore(
    (state) => state.setCollectionViews
  );
  const setCollectionViewSelectedId = useCollectionViewsStore(
    (state) => state.setSelectedId
  );
  const setCollectionViewSelectedHid = useCollectionViewsStore(
    (state) => state.setSelectedHid
  );
  const setCollectionViewSelectedElement = useCollectionViewsStore(
    (state) => state.setSelectedElement
  );
  const setPendingSelectHid = useCollectionViewsStore(
    (state) => state.setPendingSelectHid
  );

  const setIoCList = useIoCStore((state) => state.setList);

  const setIsLoading = useLoadingStore((state) => state.setIsLoading);

  const setRegistry = useRegistryStore((state) => state.setRegistry);

  const setTextToSpeechData = useTextToSpeechStore(
    (state) => state.setTextToSpeechData
  );

  const setFragmentData = useFragmentStore((state) => state.setFragmentData);

  const setErrors = useErrorsStore((state) => state.setErrors);

  const setFocusedView = useFocusManagerStore((state) => state.setFocusedView);

  useEffect(() => {
    console.info('[Hosanna Extension] Hook: useWebSocket hook initializing');
    console.debug('[Hosanna Extension] Hook: Calling getWebSocket()');
    getWebSocket();

    // ===============================
    // Hosanna messages
    // ===============================

    const handleHosannaMessage = (parsedData: WebSocketMessage) => {
      console.debug('[Hosanna Extension] Hook: Handling Hosanna message', {
        command: parsedData.command,
      });
      switch (parsedData.command) {
        case WebSocketMessageEnum.GetHsViews: {
          console.debug('[Hosanna Extension] Hook: Processing GetHsViews response');
          const response = handleParseSocketMessage(parsedData.message);
          if (response && typeof response === "object" && "data" in response) {
            setIsLoading(true);
            setHosannaTree(response.data as ShortTreeNodeType);
            setIsLoading(false);
            console.debug('[Hosanna Extension] Hook: Hosanna tree updated');
            const pending = useNavStore.getState().pendingGoToFocusedView;
            if (pending?.panel === 'hs') {
              const targetHid = pending._hid ?? pending.id ?? '';
              if (targetHid) {
                setHosannaSelectedId(targetHid);
                setHosannaSelectedHid(targetHid);
                useNavStore.getState().setRequestScrollToSelection('hs');
              }
              useNavStore.getState().setPendingGoToFocusedView(null);
            }
          }
          if (
            response &&
            typeof response === "object" &&
            "errorsData" in response
          ) {
            setErrors(response.errorsData as ErrorComponentType[]);
            console.debug('[Hosanna Extension] Hook: Hosanna errors data updated');
          }
          break;
        }

        case WebSocketMessageEnum.GetHsViewByHid: {
          const parsedMessage = JSON.parse(parsedData.message);
          const isFullObject = parsedMessage.isFullObject;
          const data = parsedMessage.data || parsedMessage;

          setIsLoading(true);

          // Special case: mainScene (WebSGScene) doesn't have state but is still a full object
          const isMainScene = data._hid === 'mainScene' || data.id === 'mainScene';

          // For Hosanna, detect full object by presence of specific fields that are only in full objects
          // For mainScene, we don't require state since it's not an HS view
          // Use !! to ensure boolean result (not empty string)
          const hasFullObjectFields = isMainScene
            ? (!!data._cacheKey && data.children !== undefined)
            : (!!data._cacheKey && !!data._renderer && data.children !== undefined && data.state !== undefined);
          const isFullObjectDetected = !!isFullObject || !!hasFullObjectFields;
          const currentBreadcrumbs =
            useElementPropertiesStore.getState().breadcrumbs;

          // Check if this is a full object response (has all required fields)
          // When breadcrumbs = ["state"], server may send only state data, not full object
          const isFullObjectResponse = isFullObjectDetected && (
            currentBreadcrumbs.length === 0 ||
            (data._cacheKey !== undefined && data._renderer !== undefined && data.children !== undefined)
          );

          if (isFullObjectResponse) {
            // Always set fullObjDetails with full object data (for HSViewProperties)
            // This ensures HSViewProperties always has complete data regardless of breadcrumbs
            setFullObjDetails(data);

            // For mainScene, set hsObjDetails to show properties in table (but don't show state)
            if (isMainScene) {
              // Set hsObjDetails with mainScene data, but exclude state since it's not an HS view
              const mainSceneData = { ...data };
              delete mainSceneData.state; // Remove state since mainScene doesn't have HS view state
              setHsObjDetails(mainSceneData);
            } else if (
              currentBreadcrumbs.length === 1 &&
              currentBreadcrumbs[0] === "state"
            ) {
              // When breadcrumbs = ["state"], data might be only state or full object
              // If data has state property, use it; otherwise data itself is state
              const stateData = (data.state !== undefined && typeof data.state === "object")
                ? (data.state as Record<string, unknown>)
                : (data as Record<string, unknown>);
              if (
                stateData &&
                typeof stateData === "object" &&
                Object.keys(stateData).length > 0
              ) {
                setHsObjDetails(stateData);
              }
            } else if (currentBreadcrumbs.length === 0) {
              setHsObjDetails(data);
            }
          } else {
            // Not a full object response - might be state-only data when breadcrumbs = ["state"]
            // Don't update fullObjDetails if we already have full object for this element
            const currentFullObjDetails = useElementPropertiesStore.getState().fullObjDetails;
            const isSameElement = currentFullObjDetails && (
              (currentFullObjDetails._hid && data._hid && currentFullObjDetails._hid === data._hid) ||
              (currentFullObjDetails.id && data.id && currentFullObjDetails.id === data.id) ||
              // If data is state-only, check if it matches current fullObjDetails
              (currentFullObjDetails._hid && data.id && currentFullObjDetails._hid === data.id)
            );

            // Only update fullObjDetails if we don't have full object for this element yet
            // This ensures HSViewProperties always has complete data even when breadcrumbs = ["state"]
            if (!isSameElement) {
              setFullObjDetails(data);
            }

            // Still update hsObjDetails based on breadcrumbs
            if (
              currentBreadcrumbs.length === 1 &&
              currentBreadcrumbs[0] === "state"
            ) {
              // When breadcrumbs = ["state"], data is state-only
              const stateData = data as Record<string, unknown>;
              setHsObjDetails(stateData);
            } else {
              setHsObjDetails(data);
            }
          }
          setHasStateAvailable(
            data.state &&
              typeof data.state === "object" &&
              Object.keys(data.state).length > 0
          );
          setIsLoading(false);

          if (
            parsedMessage &&
            typeof parsedMessage === "object" &&
            "errorsData" in parsedMessage
          ) {
            setErrors(parsedMessage.errorsData as ErrorComponentType[]);
          }
          break;
        }
      }
    };

    // ===============================
    // SGNode messages
    // ===============================

    const handleSGNodeMessage = (parsedData: WebSocketMessage) => {
      console.debug('[Hosanna Extension] Hook: Handling SGNode message', {
        command: parsedData.command,
      });
      switch (parsedData.command) {
        case WebSocketMessageEnum.GetSGViews: {
          console.debug('[Hosanna Extension] Hook: Processing GetSGViews response');
          const parsedMessage = handleParseSocketMessage(parsedData.message);
          if (parsedMessage && typeof parsedMessage === "object") {
            // Handle both old format (direct tree) and new format ({ data, errorsData })
            const treeData =
              "data" in parsedMessage ? parsedMessage.data : parsedMessage;
            if (treeData) {
              setSGNodeTree(treeData as ShortTreeNodeType);
              console.debug('[Hosanna Extension] Hook: SGNode tree updated');
              const pending = useNavStore.getState().pendingGoToFocusedView;
              if (pending?.panel === 'sg') {
                const targetHid = pending._hid ?? pending.id ?? '';
                if (targetHid) {
                  setSGSelectedId(targetHid);
                  setSGSelectedHid(targetHid);
                  useNavStore.getState().setRequestScrollToSelection('sg');
                }
                useNavStore.getState().setPendingGoToFocusedView(null);
              } else {
                // Sync HS selection to SG when user switched from HS to SG tab
                // Tree is refreshed first (setSGNodeTree above), then we find the component
                const activeTab = useNavStore.getState().activeTab;
                if (activeTab === NavTab.SGNode) {
                  const hsHid = useHosannaStore.getState().selectedHid ?? useHosannaStore.getState().selectedId;
                  const sgHid = findSgNodeHidForHsSelection(treeData as ShortTreeNodeType, hsHid);
                  if (sgHid) {
                    setSGSelectedId(sgHid);
                    setSGSelectedHid(sgHid);
                    // Defer scroll request so tree has time to render and expand path to selected node.
                    // 400ms gives useTreeExpansion time to expand ancestors before scroll runs.
                    setTimeout(() => {
                      useNavStore.getState().setRequestScrollToSelection('sg');
                    }, 400);
                  }
                }
              }
            }
            if ("errorsData" in parsedMessage) {
              setErrors(parsedMessage.errorsData as ErrorComponentType[]);
              console.debug('[Hosanna Extension] Hook: SGNode errors data updated');
            }
          }
          break;
        }

        case WebSocketMessageEnum.SetSGFields: {
          setTimeout(() => {
            if (parsedData.command === WebSocketMessageEnum.SetSGFields) {
              sendMessageToServer(WebSocketMessageEnum.GetSGViews);
              // Also refresh current element details to update Element Errors component
              let currentSelectedId = useSGNodeStore.getState().selectedId;
              if (currentSelectedId) {
                // Resolve path:... to _hid when possible; backend also supports path: as fallback
                if (currentSelectedId.startsWith("path:")) {
                  const path = currentSelectedId.slice(5);
                  const node = findNodeByPath(useSGNodeStore.getState().tree, path);
                  currentSelectedId = node?._hid ?? node?.id ?? currentSelectedId;
                }
                sendMessageToServer(
                  WebSocketMessageEnum.GetSGViewById,
                  {
                    id: currentSelectedId,
                    _hid: currentSelectedId?.startsWith("path:") ? undefined : currentSelectedId,
                    path: "",
                    isFullObject: true,
                  }
                );
              }
            }
          }, 100);
          break;
        }

        case WebSocketMessageEnum.GetSGViewById: {
          const parsedMessage = JSON.parse(parsedData.message);
          const isFullObject = parsedMessage.isFullObject;
          const data = parsedMessage.data || parsedMessage;

          if (isFullObject) {
            updateFullObjDetailsIfEmpty(data);
            setSgObjDetails(data);
          } else {
            setSgObjDetails(data);
          }
          setHasStateAvailable(
            data.state &&
              typeof data.state === "object" &&
              Object.keys(data.state).length > 0
          );

          if (
            parsedMessage &&
            typeof parsedMessage === "object" &&
            "errorsData" in parsedMessage
          ) {
            setErrors(parsedMessage.errorsData as ErrorComponentType[]);
          }
          break;
        }

        case WebSocketMessageEnum.FindSGNodeForHosannaView: {
          const parsedMessage = JSON.parse(parsedData.message);
          const data = parsedMessage.data || parsedMessage;

          setSgObjDetails(data);
          setHasStateAvailable(
            data.state &&
              typeof data.state === "object" &&
              Object.keys(data.state).length > 0
          );

          if (
            parsedMessage &&
            typeof parsedMessage === "object" &&
            "errorsData" in parsedMessage
          ) {
            setErrors(parsedMessage.errorsData as ErrorComponentType[]);
          }
          break;
        }
      }
    };

    // ===============================
    // Collection View messages
    // ===============================
    const handleCollectionViewMessage = (parsedData: WebSocketMessage) => {
      switch (parsedData.command) {
        case WebSocketMessageEnum.GetCollectionView: {
          const parsedMessage = JSON.parse(parsedData.message);
          const treeData = Array.isArray(parsedMessage) ? parsedMessage : (parsedMessage?.data ?? parsedMessage);
          const cvArray = Array.isArray(treeData) ? treeData : (treeData?.data ?? []);
          setCollectionViews(cvArray);
          const pendingHid = useCollectionViewsStore.getState().pendingSelectHid;
          if (pendingHid) {
            setPendingSelectHid(null);
            const cvElement = findCVElementByHid(cvArray, pendingHid);
            if (cvElement) {
              // Use pendingHid when it matches tree format (frag_*) so useTreeAutoScroll finds tree-node-frag_XXX.
              // Fragment nodes use tree-node-frag_146; cvElement._hid may be fragment_5 (ViewFragmentProvider id).
              const idForTree =
                pendingHid?.startsWith('frag_')
                  ? pendingHid
                  : ((cvElement as { id?: string }).id ?? (cvElement as { _hid?: string })._hid) ?? pendingHid;
              if (idForTree) {
                setCollectionViewSelectedElement(
                  cvElement as CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement
                );
                setCollectionViewSelectedId(idForTree);
                setCollectionViewSelectedHid(idForTree);
                useNavStore.getState().setRequestScrollToSelection('cv');
              }
            }
          }
          const pending = useNavStore.getState().pendingGoToFocusedView;
          if (pending?.panel === 'cv') {
            useNavStore.getState().setPendingGoToFocusedView(null);
            const lookupId = pending.id?.startsWith('frag_') ? pending.id : (pending._hid ?? pending.id ?? '');
            if (lookupId) {
              const cvElement = findCVElementByHid(cvArray, lookupId);
              if (cvElement) {
                const idForTree =
                  pending.id?.startsWith('frag_')
                    ? pending.id
                    : ((cvElement as { id?: string }).id ?? (cvElement as { _hid?: string })._hid) ?? lookupId;
                if (idForTree) {
                  setCollectionViewSelectedElement(
                    cvElement as CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement
                  );
                  setCollectionViewSelectedId(idForTree);
                  setCollectionViewSelectedHid(idForTree);
                  useNavStore.getState().setRequestScrollToSelection('cv');
                }
              }
            }
          }
          break;
        }
        case WebSocketMessageEnum.GetCollectionViewDetails: {
          const parsedMessage = JSON.parse(parsedData.message);
          const isFullObject = parsedMessage.isFullObject;
          const data = parsedMessage.data || parsedMessage;

          if (data && typeof data === "object") {
            const dataObj = data as Record<string, unknown>;
            const elementHid = dataObj._hid as string | undefined;
            const currentSelectedHid =
              useCollectionViewsStore.getState().selectedHid;
            const currentSelectedElement =
              useCollectionViewsStore.getState().selectedElement;

            // Response may have _hid as fragment_N or dbg_XX; CV tree uses frag_*.
            // Keep frag_* for selectedId/selectedHid so tree highlight stays (tree-node-frag_XXX).
            const incomingHid = elementHid && typeof elementHid === "string" ? elementHid : null;
            const currentIsFrag = currentSelectedHid != null && String(currentSelectedHid).indexOf("frag_") === 0;
            const incomingIsFrag = incomingHid != null && String(incomingHid).indexOf("frag_") === 0;
            const effectiveHid =
              currentIsFrag && !incomingIsFrag
                ? currentSelectedHid
                : incomingHid ?? currentSelectedHid;

            // Stale response guard: responses can arrive out of order. If this response
            // is for a different element than the current selection, ignore it to avoid
            // overwriting user selection and causing GetCollectionViewDetails loops.
            // When currentSelectedHid is null (nothing selected yet), do not reject — otherwise
            // effectiveHid !== null always and we never apply the first selection.
            if (
              currentSelectedHid != null &&
              effectiveHid != null &&
              effectiveHid !== currentSelectedHid
            ) {
              break;
            }

            const collectionViews =
              useCollectionViewsStore.getState().collectionViews;
            let treeElement = null;

            if (collectionViews && effectiveHid) {
              treeElement = findCVElementByHid(collectionViews, effectiveHid);
            }

            // Prioritize server data as base, combine with tree data for breadcrumbs
            const selectedElementToSet = {
              ...dataObj,
              _hid: effectiveHid || currentSelectedElement?._hid,
              isFragmentChild: true,
              ...treeElement,
            } as unknown as
              | CollectionViewItem
              | CollectionViewRowType
              | CollectionViewRowCellType
              | FragmentElement
              | ViewElement;

            // Compare key fields to avoid unnecessary re-renders
            const currentElementData = currentSelectedElement as Record<
              string,
              unknown
            >;
            const newElementData = selectedElementToSet as Record<
              string,
              unknown
            >;
            const isSameElement =
              currentSelectedElement &&
              currentElementData._hid === newElementData._hid;

            if (!isSameElement) {
              setCollectionViewSelectedElement(selectedElementToSet);
            }
            // Do NOT request scroll here - it causes loops when clicking between cells.
            // Tree clicks already handle their own scroll via useTreeAutoScroll.
            // Only HighlightElementByHid flow (app click) should trigger scroll, and it
            // does so via the pendingSelectHid path in GetCollectionView handler.
          }

          // Remap id to match tree format (frag_*) when current selection is frag_*
          // This ensures properties panel shows consistent id with tree selection
          const currentSelectedHidForDetails = useCollectionViewsStore.getState().selectedHid;
          const dataForDetails = { ...data, isFragmentChild: true };
          if (currentSelectedHidForDetails && String(currentSelectedHidForDetails).indexOf('frag_') === 0) {
            (dataForDetails as Record<string, unknown>).id = currentSelectedHidForDetails;
          }
          setCvObjDetails(dataForDetails);

          if (isFullObject) {
            updateFullObjDetailsIfEmpty(data);
          }
          setHasStateAvailable(
            data.state &&
              typeof data.state === "object" &&
              Object.keys(data.state).length > 0
          );
          break;
        }

        case WebSocketMessageEnum.GetCollectionViewDetailsByIndex: {
          const parsedMessage = JSON.parse(parsedData.message);
          // Server sends data directly for GetCollectionViewDetailsByIndex (not wrapped in {data: ...})
          const data = parsedMessage;
          setObjDetails(data);
          setHasStateAvailable(
            data.state &&
              typeof data.state === "object" &&
              Object.keys(data.state).length > 0
          );

          const currentActiveTab = useNavStore.getState().activeTab;
          if (currentActiveTab === NavTab.CollectionView) {
            setCvObjDetails(data);
          } else {
            setObjDetails(data);
          }
          break;
        }
      }
    };

    // ===============================
    // IoC messages
    // ===============================

    const handleIoCMessage = (parsedData: WebSocketMessage) => {
      switch (parsedData.command) {
        case WebSocketMessageEnum.GetIOC: {
          const parsedMessage = JSON.parse(parsedData.message);

          setIoCList(parsedMessage);
          break;
        }

        case WebSocketMessageEnum.GetInstancePool: {
          const parsedMessage = JSON.parse(parsedData.message) as IGetInstancePoolResponse;
          if (parsedMessage && typeof parsedMessage === "object" && parsedMessage.instancePool != null) {
            useInstancePoolStore.getState().setData(parsedMessage);
          } else {
            const props = Array.isArray(parsedMessage?.properties) ? parsedMessage.properties : [];
            useInstancePoolStore.getState().setProperties(props);
          }
          break;
        }

        case WebSocketMessageEnum.GetDeviceInfo: {
          try {
            const parsedMessage = JSON.parse(parsedData.message) as IGetDeviceInfoResponse;
            if (parsedMessage && typeof parsedMessage === "object") {
              useDeviceStore.getState().setDeviceInfo(parsedMessage);
            } else {
              useDeviceStore.getState().setError("Invalid device info response");
            }
          } catch (e) {
            useDeviceStore.getState().setError(e instanceof Error ? e.message : String(e));
          }
          break;
        }

        case WebSocketMessageEnum.GetIoCDetails: {
          const parsedMessage = JSON.parse(parsedData.message);
          const isFullObject = parsedMessage.isFullObject;
          const data = parsedMessage.data || parsedMessage;

          if (isFullObject) {
            updateFullObjDetailsIfEmpty(data);
          } else {
            setIocObjDetails(data);
          }
          setHasStateAvailable(
            data.state &&
              typeof data.state === "object" &&
              Object.keys(data.state).length > 0
          );
          setIsLoading(false);
          break;
        }
      }
    };

    // ===============================
    // Highlight messages
    // ===============================

    const handleInspectMessage = (parsedData: WebSocketMessage) => {
      switch (parsedData.command) {
        case WebSocketMessageEnum.SelectItem: {
          const currentActiveTab = useNavStore.getState().activeTab;
          if (currentActiveTab === NavTab.Registry) {
            // Ignore element selection when Registry panel is active
            break;
          }
          const parsedMessage = JSON.parse(parsedData.message);
          const elementHid = parsedMessage._hid;

          if (!elementHid) break;

          switch (currentActiveTab) {
            case NavTab.Hosanna: {
              setHosannaSelectedId(elementHid);
              setHosannaSelectedHid(elementHid);
              const sgTree = useSGNodeStore.getState().tree;
              if (sgTree) {
                const mappedSGNode = findSgNodeByHidOrId(sgTree, elementHid);
                const sgKey =
                  mappedSGNode != null
                    ? (mappedSGNode._hid ?? mappedSGNode.id ?? null)
                    : null;
                if (sgKey) {
                  setSGSelectedId(sgKey);
                  setSGSelectedHid(mappedSGNode?._hid ?? mappedSGNode?.id ?? sgKey);
                }
              }
              useNavStore.getState().setRequestScrollToSelection('hs');
              break;
            }
            case NavTab.SGNode: {
              const sgTree = useSGNodeStore.getState().tree;
              const mappedNode = findSgNodeByHidOrId(sgTree, elementHid);
              const sgKey =
                mappedNode != null
                  ? (mappedNode._hid ?? mappedNode.id ?? null)
                  : elementHid;
              if (sgKey) {
                setSGSelectedId(sgKey);
                setSGSelectedHid(mappedNode?._hid ?? mappedNode?.id ?? sgKey);
              }
              const hsTree = useHosannaStore.getState().tree;
              if (hsTree) {
                const node =
                  findNodeByField(hsTree, '_hid', elementHid) ??
                  findNodeByField(hsTree, 'id', elementHid);
                if (node?._hid) {
                  setHosannaSelectedId(node._hid);
                  setHosannaSelectedHid(node._hid);
                }
              }
              useNavStore.getState().setRequestScrollToSelection('sg');
              break;
            }
            case NavTab.CollectionView: {
              const collectionViews = useCollectionViewsStore.getState().collectionViews;
              if (collectionViews?.length) {
                const cvElement = findCVElementByHid(collectionViews, elementHid);
                if (cvElement) {
                  const idForTree = (cvElement as { id?: string }).id?.indexOf('frag_') === 0
                    ? (cvElement as { id?: string }).id
                    : (cvElement as { _hid?: string })._hid;
                  if (idForTree) {
                    setCollectionViewSelectedElement(cvElement as CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement);
                    setCollectionViewSelectedId(idForTree);
                    setCollectionViewSelectedHid(idForTree);
                    useNavStore.getState().setRequestScrollToSelection('cv');
                  }
                }
              }
              break;
            }
            default: {
              setHosannaSelectedId(elementHid);
              setHosannaSelectedHid(elementHid);
              break;
            }
          }
          break;
        }

        case WebSocketMessageEnum.HighlightItemSelect: {
          const currentActiveTab = useNavStore.getState().activeTab;
          if (currentActiveTab === NavTab.Registry) {
            // Ignore element selection when Registry panel is active
            break;
          }
          const parsedMessage = JSON.parse(parsedData.message);
          const elementHid = parsedMessage._hid ?? parsedMessage.id;

          if (!elementHid) break;

          switch (currentActiveTab) {
            case NavTab.Hosanna: {
              setHosannaSelectedId(elementHid);
              setHosannaSelectedHid(elementHid);
              useNavStore.getState().setRequestScrollToSelection('hs');
              if (elementHid) {
                sendMessageToServer(
                  WebSocketMessageEnum.GetHsViewByHid,
                  {
                    _hid: elementHid,
                    path: "",
                    isFullObject: true,
                  }
                );
              }
              break;
            }
            case NavTab.SGNode: {
              const sgTree = useSGNodeStore.getState().tree;
              const mappedNode = findSgNodeByHidOrId(sgTree, elementHid);
              const sgKey =
                mappedNode != null
                  ? (mappedNode._hid ?? mappedNode.id ?? null)
                  : elementHid;
              if (sgKey) {
                setSGSelectedId(sgKey);
                setSGSelectedHid(mappedNode?._hid ?? mappedNode?.id ?? sgKey);
              }
              const hsTree = useHosannaStore.getState().tree;
              if (hsTree) {
                const node =
                  findNodeByField(hsTree, '_hid', elementHid) ??
                  findNodeByField(hsTree, 'id', elementHid);
                if (node?._hid) {
                  setHosannaSelectedId(node._hid);
                  setHosannaSelectedHid(node._hid);
                }
              }
              useNavStore.getState().setRequestScrollToSelection('sg');
              if (elementHid) {
                sendMessageToServer(
                  WebSocketMessageEnum.GetSGViewById,
                  {
                    id: elementHid,
                    path: "",
                    isFullObject: true,
                  }
                );
              }
              break;
            }
            case NavTab.CollectionView: {
              const collectionViews = useCollectionViewsStore.getState().collectionViews;
              if (collectionViews?.length) {
                const cvElement = findCVElementByHid(collectionViews, elementHid);
                if (cvElement) {
                  const idForTree = (cvElement as { id?: string }).id?.indexOf('frag_') === 0
                    ? (cvElement as { id?: string }).id
                    : (cvElement as { _hid?: string })._hid;
                  if (idForTree) {
                    setCollectionViewSelectedElement(cvElement as CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement);
                    setCollectionViewSelectedId(idForTree);
                    setCollectionViewSelectedHid(idForTree);
                    useNavStore.getState().setRequestScrollToSelection('cv');
                  }
                }
              }
              break;
            }
            default: {
              setHosannaSelectedId(elementHid);
              setHosannaSelectedHid(elementHid);
              break;
            }
          }
          break;
        }

        case WebSocketMessageEnum.HighlightElementByHid: {
          const parsedMessage = JSON.parse(parsedData.message);
          const elementHid = parsedMessage._hid;
          const elementId = parsedMessage.id;
          const scrollToNode = parsedMessage.scrollToNode === true;
          const payloadActiveTab = parsedMessage.activeTab;
          const currentActiveTab = useNavStore.getState().activeTab;

          // Note: Do not skip the whole handler on { success: true } acks — Collection View tab still needs
          // case NavTab.CollectionView (e.g. after hover highlight). Hosanna tab is protected by requiring
          // elementHid before CollectionViewView fallback and by if (!targetHid) break.

          const isCvScroll =
            scrollToNode &&
            (payloadActiveTab === "CV" || payloadActiveTab === "CollectionView" || payloadActiveTab === NavTab.CollectionView);
          const tabToUse = isCvScroll ? NavTab.CollectionView : currentActiveTab;
          if (isCvScroll) {
            useNavStore.getState().setActiveTab(NavTab.CollectionView);
          }

          switch (tabToUse) {
            case NavTab.Hosanna: {
              const HosannaTree = useHosannaStore.getState().tree;

              const matchedNode = HosannaTree && elementHid
                ? findNodeByField(HosannaTree, "_hid", elementHid) ??
                  findNodeByField(HosannaTree, "id", elementHid)
                : null;

              let targetHid = elementHid;

              if (matchedNode?._hid) {
                targetHid = matchedNode._hid;
              }

              // Only fall back to CollectionViewView when the app sent a concrete _hid that is not in the HS tree snapshot.
              if (!matchedNode && HosannaTree && elementHid) {
                const findCollectionViewInTree = (node: ShortTreeNodeType): ShortTreeNodeType | null => {
                  if (node.label === 'CollectionViewView') {
                    return node;
                  }

                  if (node.children && Array.isArray(node.children)) {
                    for (const child of node.children) {
                      const found = findCollectionViewInTree(child);
                      if (found) return found;
                    }
                  }
                  return null;
                };

              const collectionViewNode = findCollectionViewInTree(HosannaTree);
              if (collectionViewNode?._hid) {
                targetHid = collectionViewNode._hid;
              }
            }

            // Validate targetHid before using it
            if (!targetHid) {
              break;
            }

            sendMessageToServer(
              WebSocketMessageEnum.GetHsViewByHid,
              {
                _hid: targetHid,
                path: "",
                isFullObject: true,
              }
            );
            setHosannaSelectedId(targetHid); // for tree navigation
            setHosannaSelectedHid(targetHid);

              if (targetHid) {
                const sgTree = useSGNodeStore.getState().tree;
                const mappedSGNode = findSgNodeByHidOrId(sgTree, targetHid);
                const sgKey =
                  mappedSGNode != null
                    ? (mappedSGNode._hid ?? mappedSGNode.id ?? null)
                    : null;
                if (sgKey) {
                  setSGSelectedId(sgKey);
                  setSGSelectedHid(mappedSGNode?._hid ?? mappedSGNode?.id ?? sgKey);
                }
              }
              // Request scroll to the newly selected element (from app click)
              useNavStore.getState().setRequestScrollToSelection('hs');
              break;
            }

            case NavTab.CollectionView: {
              // When scrollToNode: prefer fragmentId (frag_<cellHid>) for tree selection, then id, then _hid
              // CV tree uses frag_* ids for fragment nodes under cells
              const fragmentId = parsedMessage.fragmentId;
              const cvTreeHid =
                typeof parsedMessage.cvTreeHid === 'string' ? parsedMessage.cvTreeHid : undefined;
              const hasCvSelectionPayload =
                scrollToNode ||
                (fragmentId != null && String(fragmentId) !== '') ||
                (cvTreeHid != null && cvTreeHid !== '') ||
                (elementHid != null && elementHid !== '') ||
                (elementId != null && elementId !== '');
              // HighlightElementByHid ack from app is { success: true } with no _hid — do not clear
              // pendingSelectHid or spam GetCollectionView / GetCollectionViewDetails (breaks fragment hover/click).
              if (!hasCvSelectionPayload) {
                break;
              }
              const cvSelectId =
                scrollToNode && fragmentId != null ? fragmentId
                : scrollToNode && elementId != null ? elementId
                : (fragmentId != null && String(fragmentId) !== '' ? fragmentId : null) ??
                  (cvTreeHid != null && cvTreeHid !== '' ? cvTreeHid : null) ??
                  (elementHid != null && elementHid !== '' ? elementHid : null) ??
                  null;
              setPendingSelectHid(cvSelectId);
              sendMessageToServer(WebSocketMessageEnum.GetCollectionView);

              const collectionViews =
                useCollectionViewsStore.getState().collectionViews;

              // Remote debug requires string _hid; scrollToNode alone can leave fragmentId/elementId/_hid empty.
              const rawDetailsHid =
                parsedMessage.fragmentId ?? elementId ?? elementHid ?? cvSelectId;
              const detailsHidStr =
                rawDetailsHid != null && String(rawDetailsHid) !== ''
                  ? String(rawDetailsHid)
                  : undefined;

              if (!collectionViews || collectionViews.length === 0) {
                if (detailsHidStr) {
                  sendMessageToServer(
                    WebSocketMessageEnum.GetCollectionViewDetails,
                    {
                      _hid: detailsHidStr,
                      path: "",
                      isFullObject: true,
                      fragmentId: parsedMessage.fragmentId,
                    }
                  );
                }
                useNavStore.getState().setRequestScrollToSelection("cv");
                break;
              }
              if (detailsHidStr) {
                sendMessageToServer(
                  WebSocketMessageEnum.GetCollectionViewDetails,
                  {
                    _hid: detailsHidStr,
                    path: "",
                    isFullObject: true,
                    fragmentId: parsedMessage.fragmentId,
                  }
                );
              }
              useNavStore.getState().setRequestScrollToSelection("cv");
              break;
            }

            case NavTab.SGNode: {
              const sgTree = useSGNodeStore.getState().tree;
              const typeStr = typeof parsedMessage.type === 'string' ? parsedMessage.type : '';
              const hidStr =
                elementHid != null && elementHid !== '' ? String(elementHid) : '';
              const idStr =
                elementId != null && elementId !== '' ? String(elementId) : '';

              const mappedNode = hidStr ? findSgNodeByHidOrId(sgTree, hidStr) : null;
              const sgKey =
                mappedNode != null
                  ? (mappedNode._hid ?? mappedNode.id ?? null)
                  : hidStr || null;

              if (sgKey) {
                setSGSelectedId(sgKey);
                setSGSelectedHid(mappedNode?._hid ?? mappedNode?.id ?? sgKey);
              }

              const HosannaTree = useHosannaStore.getState().tree;
              let hsMatchHid: string | null = null;
              if (HosannaTree && hidStr) {
                const node =
                  findNodeByField(HosannaTree, '_hid', hidStr) ??
                  findNodeByField(HosannaTree, 'id', hidStr);
                hsMatchHid = node?._hid ?? null;
              }

              // FindSGNodeForHosannaView expects a Hosanna logical _hid (getSubViewByHid). SG scene ids (_sg_*) are not Hosanna views — use GetSGViewById (same as HighlightItemSelect).
              const isSgSceneGraphId = hidStr.startsWith('_sg_');
              const useGetSgViewById =
                typeStr === 'SG' || isSgSceneGraphId || hsMatchHid == null;

              if (hidStr || idStr) {
                if (useGetSgViewById) {
                  const idForSg = idStr || hidStr;
                  sendMessageToServer(WebSocketMessageEnum.GetSGViewById, {
                    id: idForSg,
                    ...(hidStr ? { _hid: hidStr } : {}),
                    path: '',
                    isFullObject: true,
                  });
                } else {
                  sendMessageToServer(WebSocketMessageEnum.FindSGNodeForHosannaView, {
                    _hid: hsMatchHid ?? hidStr,
                    path: '',
                    isFullObject: true,
                  });
                }
              }

              if (HosannaTree && hsMatchHid) {
                setHosannaSelectedId(hsMatchHid);
                setHosannaSelectedHid(hsMatchHid);
              }

              useNavStore.getState().setRequestScrollToSelection('sg');
              break;
            }

            case NavTab.Registry: {
              // Ignore element selection when Registry panel is active
              break;
            }

            default: {
              break;
            }
          }
          break;
        }
      }
    };

    // ===============================
    // Registry messages
    // ===============================

    const handleRegistryMessage = (parsedData: WebSocketMessage) => {
      switch (parsedData.command) {
        case WebSocketMessageEnum.GetRegistry: {
          let wire: unknown;
          try {
            wire =
              typeof parsedData.message === "string"
                ? JSON.parse(parsedData.message)
                : parsedData.message;
          } catch {
            wire = null;
          }
          const rows = normalizeRegistryNodesFromWire(wire);
          setRegistry(rows);
          setIsLoading(false);
          break;
        }

        case WebSocketMessageEnum.UpdateRegistry: {
          const parsedMessage = JSON.parse(parsedData.message);
          const { key, value } = parsedMessage;
          useRegistryStore.getState().updateRegistryItem(key, value);
          break;
        }

        case WebSocketMessageEnum.AddRegistryItem: {
          const parsedMessage = JSON.parse(parsedData.message);
          const { key, value } = parsedMessage;
          useRegistryStore.getState().addRegistryItem(key, value);
          break;
        }

        case WebSocketMessageEnum.RemoveRegistry: {
          const parsedMessage = JSON.parse(parsedData.message);
          const { key } = parsedMessage;
          useRegistryStore.getState().removeRegistryItem(key);
          break;
        }

        case WebSocketMessageEnum.ClearRegistry: {
          useRegistryStore.getState().clearRegistry();
          break;
        }
      }
    };

    // ===============================
    // Text to speech messages
    // ===============================

    const handleTextToSpeechMessage = (parsedData: WebSocketMessage) => {
      switch (parsedData.command) {
        case WebSocketMessageEnum.GetTextToSpeech: {
          if (!parsedData.message) {
            console.warn(parsedData);
            return;
          }
          const parsedMessage = JSON.parse(parsedData.message);
          setTextToSpeechData(parsedMessage);
          break;
        }
      }
    };

    // ===============================
    // Fragment messages
    // ===============================

    const handleFragmentMessage = (parsedData: WebSocketMessage) => {
      switch (parsedData.command) {
        case WebSocketMessageEnum.GetFragment: {
          const EMPTY: Parameters<typeof setFragmentData>[0] = {
            fragmentCounts: { total: 0, availableFragmentsById: {}, createdFragmentsById: {} },
            fragments: [],
          };
          let payload = EMPTY;
          try {
            const parsedMessage = JSON.parse(parsedData.message);
            if (
              parsedMessage &&
              typeof parsedMessage === 'object' &&
              'fragmentCounts' in parsedMessage &&
              'fragments' in parsedMessage &&
              !('error' in parsedMessage)
            ) {
              payload = parsedMessage;
            }

          } catch {
            /* use empty on parse error */
          }
          setFragmentData(payload);
          break;
        }

        case WebSocketMessageEnum.GetFragmentChildMappedProperties: {
          const parsedMessage = JSON.parse(parsedData.message);
          setMappedProperties(parsedMessage);
          break;
        }
      }
    };

    // ===============================
    // Focus manager messages
    // ===============================

    const handleFocusManagerMessage = (parsedData: WebSocketMessage) => {
      switch (parsedData.command) {
        case WebSocketMessageEnum.GetFocusedView: {
          const parsedMessage = JSON.parse(parsedData.message);
          setFocusedView(parsedMessage);
          const panel = useNavStore.getState().pendingGoToFocusedViewPanel;
          if (panel) {
            useNavStore.getState().setPendingGoToFocusedViewPanel(null);
            const _hid = parsedMessage._hid ?? null;
            const id = parsedMessage.id ?? null;
            if (_hid || id) {
              useNavStore.getState().setPendingGoToFocusedView({ panel, _hid, id });
              if (panel === 'hs') sendMessageToServer(WebSocketMessageEnum.GetHsViews);
              else if (panel === 'sg') sendMessageToServer(WebSocketMessageEnum.GetSGViews);
              else if (panel === 'cv') sendMessageToServer(WebSocketMessageEnum.GetCollectionView);
            }
          }
        }
      }
    };

    // ===============================
    // Error messages
    // ===============================

    const handleSetError = (parsedData: WebSocketMessage) => {
      switch (parsedData.command) {
        // server error
        case WebSocketMessageEnum.ServerError: {
          const msg = parsedData.message;
          const normalized =
            typeof msg === 'string' && /^(web|device) client not connected$/i.test(msg.trim())
              ? 'No client connected'
              : msg;
          if (normalized === 'No client connected') {
            useConnectionStore.getState().setAppNotConnected(true);
            // Don't toast - connection status shown by indicator next to App button
          } else {
            toast.error(normalized);
          }
          break;
        }
        case WebSocketMessageEnum.SetError: {
          const parsedMessage = JSON.parse(parsedData.message) as Record<string, unknown>;
          const raw =
            parsedMessage.error ??
            parsedMessage.message ??
            parsedMessage.msg ??
            parsedMessage.text;
          const display =
            raw !== undefined && raw !== null
              ? typeof raw === "string"
                ? raw
                : JSON.stringify(raw)
              : JSON.stringify(parsedMessage);
          toastSetErrorDeduped(display);
        }
      }
    };

    // ===============================
    // Logs messages
    // ===============================

    const handleSendLogs = (parsedData: WebSocketMessage) => {
      if (parsedData.command === WebSocketMessageEnum.SendLogs) {
        const logAppId = parsedData.appId;

        try {
          // Try to parse as JSON to get structured log data
          const parsedMessage = JSON.parse(parsedData.message);

          // Extract log level, message, and data from structured data
          let message = "";
          let level: "debug" | "info" | "warn" | "error" | undefined;
          let data: unknown = undefined;

          if (typeof parsedMessage === "object" && parsedMessage !== null) {
            message = parsedMessage.message || parsedMessage.msg || parsedMessage.text || "";
            level = parsedMessage.level || "info";
            data = parsedMessage.data; // Extract data if present
            if (!message && !data) {
              message = JSON.stringify(parsedMessage);
            }
          } else {
            // Fallback for non-object messages
            message = parsedData.message;
            level = "info";
          }

          useLogsStore.getState().addLog(message, level, data, logAppId);
          recordPlatformWarning(message, logAppId);
        } catch {
          // If not JSON, treat as plain text
          useLogsStore.getState().addLog(parsedData.message, "info", undefined, logAppId);
          recordPlatformWarning(parsedData.message, logAppId);
        }
      }
    };

    const handleDiagnosticsMessage = (parsedData: WebSocketMessage) => {
      if (!isDiagnosticsResponseCommand(parsedData.command)) return;
      try {
        const parsedMessage = parsedData.message ? JSON.parse(parsedData.message) : null;
        useDiagnosticsStore.getState().setDiagnosticResponse(parsedData.command, parsedMessage);
      } catch {
        useDiagnosticsStore.getState().setDiagnosticResponse(parsedData.command, parsedData.message);
      }
    };

    // ===============================
    // Styles messages
    // ===============================

    const handleStylesMessage = (parsedData: WebSocketMessage) => {
      if (parsedData.command === WebSocketMessageEnum.GetStyles) {
        try {
          const parsedMessage = JSON.parse(parsedData.message) as {
            keys?: Array<{ path: string; type: string }>;
            tree?: unknown;
          };
          const keys = Array.isArray(parsedMessage.keys) ? parsedMessage.keys : [];
          const rawTree = parsedMessage.tree;
          const stylesTree =
            rawTree != null && typeof rawTree === 'object' && !Array.isArray(rawTree)
              ? (rawTree as Record<string, unknown>)
              : null;
          useStylesStore.getState().setStyleKeys(keys, stylesTree);
        } catch {
          useStylesStore.getState().setStyleKeys([], null);
        }
      }
    };

    const handleGameDebugMessage = (parsedData: WebSocketMessage) => {
      if (parsedData.command !== WebSocketMessageEnum.GetGameDebugState) return;
      try {
        useGameDebugStore.getState().setStateResponse(JSON.parse(parsedData.message));
      } catch (error) {
        useGameDebugStore.getState().setError(String(error));
      }
    };

    // ===============================
    // File system messages
    // ===============================

    const handleFileSystemMessage = (parsedData: WebSocketMessage) => {
      const store = useFileSystemStore.getState();
      try {
        switch (parsedData.command) {
          case WebSocketMessageEnum.GetFileSystemTree:
            store.setTreeResponse(JSON.parse(parsedData.message) as IGetFileSystemTreeResponse);
            break;
          case WebSocketMessageEnum.GetFileSystemEntry:
            store.setEntryResponse(JSON.parse(parsedData.message) as IGetFileSystemEntryResponse);
            break;
          case WebSocketMessageEnum.ReadFileSystemFile:
            store.setPreviewResponse(JSON.parse(parsedData.message) as IReadFileSystemFileResponse);
            break;
          case WebSocketMessageEnum.RenameFileSystemEntry:
          case WebSocketMessageEnum.DeleteFileSystemEntry:
            store.setMutationResponse(JSON.parse(parsedData.message) as IFileSystemMutationResponse);
            break;
          default:
            break;
        }
      } catch (error) {
        store.setError(String(error));
      }
    };

    // ===============================
    // Connection messages
    // ===============================

    const handleConnectionMessage = (parsedData: WebSocketMessage) => {
      if (parsedData.command === WebSocketMessageEnum.RokuConnected) {
        useStylesStore.getState().clearCache();
        useFileSystemStore.getState().clear();
        clearPkgAssetsCache();
        try {
          const parsedMessage = JSON.parse(parsedData.message);
          if (parsedMessage?.sourcePath && typeof parsedMessage.sourcePath === 'string') {
            useSettingsStore.getState().setProjectSourcePath(parsedMessage.sourcePath);
          }
        } catch {
          // ignore parse errors
        }
      }
    };

    const functions = [
      handleHosannaMessage,
      handleSGNodeMessage,
      handleCollectionViewMessage,
      handleSetError,
      handleIoCMessage,
      handleInspectMessage,
      handleRegistryMessage,
      handleTextToSpeechMessage,
      handleSendLogs,
      handleFragmentMessage,
      handleFocusManagerMessage,
      handleConnectionMessage,
      handleStylesMessage,
      handleGameDebugMessage,
      handleFileSystemMessage,
      handleDiagnosticsMessage,
    ];

    console.debug('[Hosanna Extension] Hook: Registering message handlers', {
      handlerCount: functions.length,
      handlers: [
        'handleHosannaMessage',
        'handleSGNodeMessage',
        'handleCollectionViewMessage',
        'handleSetError',
        'handleIoCMessage',
        'handleInspectMessage',
        'handleRegistryMessage',
        'handleTextToSpeechMessage',
        'handleSendLogs',
        'handleFragmentMessage',
        'handleFocusManagerMessage',
        'handleConnectionMessage',
        'handleStylesMessage',
        'handleGameDebugMessage',
        'handleFileSystemMessage',
        'handleDiagnosticsMessage',
      ],
    });

    functions.forEach((func) => subscribers.add(func));

    console.debug('[Hosanna Extension] Hook: Message handlers registered', {
      totalSubscribers: subscribers.size,
    });

    return () => {
      console.info('[Hosanna Extension] Hook: Cleaning up useWebSocket hook');
      console.debug('[Hosanna Extension] Hook: Removing message handlers', {
        handlerCount: functions.length,
      });
      functions.forEach((func) => subscribers.delete(func));
      console.debug('[Hosanna Extension] Hook: Cleanup complete', {
        remainingSubscribers: subscribers.size,
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let prev = [...useDebuggerHiddenStore.getState().hiddenRootIds];
    return useDebuggerHiddenStore.subscribe((state) => {
      const ids = state.hiddenRootIds;
      if (
        ids.length === prev.length &&
        ids.every((v, i) => v === prev[i])
      ) {
        return;
      }
      prev = [...ids];
      sendDebuggerHiddenSubtreesSync();
    });
  }, []);
}
