import { useCallback } from "react";
import { getWebSocket, sendMessageToServer } from "../../../utils/socketUtils";
import {
  CollectionViewElementType,
  WebSocketMessageEnum,
} from "../../../types";
import { NavTab } from "../../../types/store";
import { useElementPropertiesStore } from "../../../store/elementProperties-store";
import { useSGNodeStore } from "../../../store/sgnode-store";
import { findNodeByPath } from "../../../utils";
import { messageMapGetData, messageMapSetData } from "./constants";

interface UseWebSocketElementDataProps {
  type: NavTab;
  selectedId: string | null;
  element?: Record<string, unknown> | null;
  breadcrumbs: string[];
  objDetails?: Record<string, unknown> | null;
}

export function useWebSocketElementData({
  type,
  selectedId,
  element,
  breadcrumbs,
  objDetails,
}: UseWebSocketElementDataProps) {
  const ws = getWebSocket();
  const stringifyBreadcrumbs = breadcrumbs.join("|") || "";
  const isHosannaTab = type === NavTab.Hosanna;
  const isCollectionViewTab = type === NavTab.CollectionView;
  const isSGNodeTab = type === NavTab.SGNode;

  const handleGetData = useCallback(() => {
    if (!selectedId || ws.readyState !== WebSocket.OPEN) return;

    useElementPropertiesStore.setState({ loading: true });

    const message = messageMapGetData[type as keyof typeof messageMapGetData];

    // Use current breadcrumbs from store (they are cleared when element changes)
    const currentBreadcrumbs = useElementPropertiesStore.getState().breadcrumbs;
    const currentStringifyBreadcrumbs = currentBreadcrumbs.join("|") || "";

    if (element?.type === CollectionViewElementType.Row) {
      sendMessageToServer(
        WebSocketMessageEnum.GetCollectionViewDetailsByIndex,
        {
          index: element.index as number,
          path: currentStringifyBreadcrumbs,
          type: 'row',
        }
      );
      return;
    } else if (element?.type === CollectionViewElementType.Cell) {
      sendMessageToServer(
        WebSocketMessageEnum.GetCollectionViewDetailsByIndex,
        {
          index: element.index as number,
          rowIndex: element.rowIndex as number,
          path: currentStringifyBreadcrumbs,
          type: 'cell',
        }
      );
      return;
    } else if (element?.type === "collectionView") {
      // CollectionViewView is a Hosanna View, use GetCollectionViewDetails
      const fragmentId = (element as { parentFragmentHid?: string })?.parentFragmentHid;
      sendMessageToServer(WebSocketMessageEnum.GetCollectionViewDetails, {
        _hid: element._hid as string,
        path: currentStringifyBreadcrumbs,
        isFullObject: currentBreadcrumbs.length === 0,
        ...(fragmentId ? { fragmentId } : {}),
      });
      return;
    }

    let requestId = selectedId;
    if (isSGNodeTab && requestId?.startsWith("path:")) {
      const path = requestId.slice(5);
      const node = findNodeByPath(useSGNodeStore.getState().tree, path);
      requestId = node?._hid ?? node?.id ?? requestId;
    }
    const fragmentId = (element as { parentFragmentHid?: string })?.parentFragmentHid;

    if (message === WebSocketMessageEnum.GetHsViewByHid) {
      sendMessageToServer(WebSocketMessageEnum.GetHsViewByHid, {
        _hid: requestId,
        path: currentStringifyBreadcrumbs,
        isFullObject: currentBreadcrumbs.length === 0,
        ...(fragmentId ? { fragmentId } : {}),
      });
    } else if (message === WebSocketMessageEnum.GetSGViewById) {
      if (!requestId || requestId.startsWith("path:")) return;
      sendMessageToServer(WebSocketMessageEnum.GetSGViewById, {
        id: requestId,
        _hid: requestId,
        path: currentStringifyBreadcrumbs,
        isFullObject: currentBreadcrumbs.length === 0,
      });
    } else if (message === WebSocketMessageEnum.GetCollectionViewDetails) {
      sendMessageToServer(WebSocketMessageEnum.GetCollectionViewDetails, {
        _hid: requestId,
        path: currentStringifyBreadcrumbs,
        isFullObject: currentBreadcrumbs.length === 0,
        ...(fragmentId ? { fragmentId } : {}),
      });
    } else {
      sendMessageToServer(WebSocketMessageEnum.GetIoCDetails, {
        id: requestId,
        path: currentStringifyBreadcrumbs,
      });
    }
  }, [selectedId, type, element, ws.readyState, isSGNodeTab]);

  const handleGetFragmentChildMappedProperties = useCallback(() => {
    if (!element?._hid || ws.readyState !== WebSocket.OPEN) {
      return;
    }

    // Check if element is a fragment child (has fragment-related properties)
    // For Collection View elements, we need to check if they are inside cells with viewFragments
    const elementData = element as Record<string, unknown>;
    const isFragmentChild =
      element.type === "fragment" ||
      !!elementData.dataMap ||
      !!elementData.viewFragment ||
      (element.type === "view" &&
        String(elementData.constructor?.name || "").includes("Fragment")) ||
      elementData.isFragmentChild === true ||
      (type === NavTab.CollectionView && !!element._hid);

    if (isFragmentChild) {
      sendMessageToServer(
        WebSocketMessageEnum.GetFragmentChildMappedProperties,
        { _hid: element._hid as string }
      );
    }
  }, [element, ws.readyState, type]);

  const handleGetFullData = useCallback(() => {
    if (!selectedId || ws.readyState !== WebSocket.OPEN) return;

    const message = messageMapGetData[type as keyof typeof messageMapGetData];

    if (element?.type === CollectionViewElementType.Row) {
      sendMessageToServer(
        WebSocketMessageEnum.GetCollectionViewDetailsByIndex,
        {
          index: element.index as number,
          path: stringifyBreadcrumbs,
          type: 'row',
        }
      );
      return;
    } else if (element?.type === CollectionViewElementType.Cell) {
      sendMessageToServer(
        WebSocketMessageEnum.GetCollectionViewDetailsByIndex,
        {
          index: element.index as number,
          rowIndex: element.rowIndex as number,
          path: stringifyBreadcrumbs,
          type: 'cell',
        }
      );
      return;
    }

    // For Hosanna and CollectionView tabs: use HID for unique identification, for others: use selectedId as is
    const requestId = selectedId;
    const fullFragmentId = (element as { parentFragmentHid?: string })?.parentFragmentHid;

    if (message === WebSocketMessageEnum.GetHsViewByHid) {
      sendMessageToServer(WebSocketMessageEnum.GetHsViewByHid, {
        _hid: requestId,
        path: "",
        isFullObject: true,
        ...(fullFragmentId ? { fragmentId: fullFragmentId } : {}),
      });
    } else if (message === WebSocketMessageEnum.GetSGViewById) {
      sendMessageToServer(WebSocketMessageEnum.GetSGViewById, {
        id: requestId,
        _hid: requestId,
        path: "",
        isFullObject: true,
      });
    } else if (message === WebSocketMessageEnum.GetCollectionViewDetails) {
      sendMessageToServer(WebSocketMessageEnum.GetCollectionViewDetails, {
        _hid: requestId,
        path: "",
        isFullObject: true,
        ...(fullFragmentId ? { fragmentId: fullFragmentId } : {}),
      });
    } else {
      sendMessageToServer(WebSocketMessageEnum.GetIoCDetails, {
        id: requestId,
        path: "",
      });
    }
  }, [selectedId, type, element, stringifyBreadcrumbs, ws.readyState]);

  const updateElementField = useCallback(
    (field: string, value: unknown) => {
      if (!selectedId) return;
      const stringifyBreadcrumbs = breadcrumbs.join("|");

      const currentValue = objDetails?.[field];
      if (currentValue === value) return;

      // Optimistic update so the UI reflects the change immediately
      if (objDetails && typeof objDetails === 'object') {
        const next = { ...objDetails, [field]: value };
        if (isHosannaTab) {
          useElementPropertiesStore.getState().setHsObjDetails(next);
        } else if (isSGNodeTab) {
          useElementPropertiesStore.getState().setSgObjDetails(next);
        } else if (isCollectionViewTab) {
          useElementPropertiesStore.getState().setCvObjDetails(next);
        }
      }

      const messageType =
        messageMapSetData[type as keyof typeof messageMapSetData];

      if (element?.type === CollectionViewElementType.Row) {
        sendMessageToServer(
          WebSocketMessageEnum.SetCollectionViewFieldsByIndex,
          {
            index: element.index as number,
            path: stringifyBreadcrumbs,
            field,
            value,
            type: 'row',
          }
        );
        sendMessageToServer(
          WebSocketMessageEnum.GetCollectionViewDetailsByIndex,
          {
            index: element.index as number,
            path: stringifyBreadcrumbs,
            type: 'row',
          }
        );
        return;
      } else if (element?.type === CollectionViewElementType.Cell) {
        sendMessageToServer(
          WebSocketMessageEnum.SetCollectionViewFieldsByIndex,
          {
            index: element.index as number,
            rowIndex: element.rowIndex as number,
            path: stringifyBreadcrumbs,
            field,
            value,
            type: 'cell',
          }
        );
        sendMessageToServer(
          WebSocketMessageEnum.GetCollectionViewDetailsByIndex,
          {
            index: element.index as number,
            rowIndex: element.rowIndex as number,
            path: stringifyBreadcrumbs,
            type: 'cell',
          }
        );
        return;
      } else if (element?.type === "collectionView") {
        // CollectionViewView is a Hosanna View with _hid identifier
        sendMessageToServer(
          WebSocketMessageEnum.SetHSFields,
          {
            _hid: (element._hid || selectedId) as string,
            path: stringifyBreadcrumbs,
            field,
            value,
          }
        );
        const cvFragmentId = (element as { parentFragmentHid?: string })?.parentFragmentHid;
        sendMessageToServer(WebSocketMessageEnum.GetCollectionViewDetails, {
          _hid: (element._hid || selectedId) as string,
          path: stringifyBreadcrumbs,
          isFullObject: breadcrumbs.length === 0,
          ...(cvFragmentId ? { fragmentId: cvFragmentId } : {}),
        });
        return;
      }
      const requestId = selectedId;

      const isSGNodeInstance = isCollectionViewTab &&
      element?.type !== CollectionViewElementType.Row &&
      element?.type !== CollectionViewElementType.Cell &&
      element?.type !== "collectionView"

      // Check if current object is an SG node (e.g., font object nested in Hosanna view)
      const isCurrentObjectSGNode = objDetails && typeof objDetails === "object" && "_sgNodeType" in objDetails;

      const actualMessageType = isSGNodeInstance || isCurrentObjectSGNode
        ? WebSocketMessageEnum.SetSGFields
        : messageType;

      const identifierValue = actualMessageType === WebSocketMessageEnum.SetSGFields && isCollectionViewTab
        ? (objDetails?._id as string) || (element?.id as string) || requestId
        : requestId;

      if (actualMessageType === WebSocketMessageEnum.SetSGFields) {
        const sgHid = (objDetails as { _hid?: string })?._hid ?? requestId;
        sendMessageToServer(WebSocketMessageEnum.SetSGFields, {
          id: identifierValue,
          _hid: sgHid,
          path: stringifyBreadcrumbs,
          field,
          value,
        });
      } else if (actualMessageType === WebSocketMessageEnum.SetHSFields || actualMessageType === WebSocketMessageEnum.SetCollectionViewFields) {
        const fragmentId = (element as { parentFragmentHid?: string })?.parentFragmentHid;
        const hsPayload = {
          _hid: identifierValue,
          path: stringifyBreadcrumbs,
          field,
          value,
          ...(fragmentId ? { fragmentId } : {}),
        };
        sendMessageToServer(
          actualMessageType === WebSocketMessageEnum.SetCollectionViewFields
            ? WebSocketMessageEnum.SetCollectionViewFields
            : WebSocketMessageEnum.SetHSFields,
          hsPayload
        );
      } else {
        sendMessageToServer(WebSocketMessageEnum.SetIoCFields, {
          id: identifierValue,
          path: stringifyBreadcrumbs,
          field,
          value,
        });
      }

      const getDataMessage =
        messageMapGetData[type as keyof typeof messageMapGetData];

      // Add small delay to allow async error generation (e.g., image loading errors)
      setTimeout(() => {
        if (getDataMessage === WebSocketMessageEnum.GetHsViewByHid) {
          sendMessageToServer(WebSocketMessageEnum.GetHsViewByHid, { _hid: requestId, path: stringifyBreadcrumbs, isFullObject: breadcrumbs.length === 0 });
        } else if (getDataMessage === WebSocketMessageEnum.GetSGViewById) {
          sendMessageToServer(WebSocketMessageEnum.GetSGViewById, { id: requestId, _hid: requestId, path: stringifyBreadcrumbs, isFullObject: breadcrumbs.length === 0 });
        } else if (getDataMessage === WebSocketMessageEnum.GetCollectionViewDetails) {
          sendMessageToServer(WebSocketMessageEnum.GetCollectionViewDetails, { _hid: requestId, path: stringifyBreadcrumbs, isFullObject: breadcrumbs.length === 0 });
        } else {
          sendMessageToServer(WebSocketMessageEnum.GetIoCDetails, { id: requestId, path: stringifyBreadcrumbs });
        }
      }, 100);
    },
    [
      selectedId,
      type,
      element,
      breadcrumbs,
      objDetails,
      isHosannaTab,
      isCollectionViewTab,
      isSGNodeTab,
    ]
  );

  return {
    handleGetData,
    handleGetFullData,
    handleGetFragmentChildMappedProperties,
    updateElementField,
  };
}
