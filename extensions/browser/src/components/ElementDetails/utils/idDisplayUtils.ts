import { NavTab } from "../../../types/store";
import { findNodeByField } from "../../../utils";
import { useHosannaStore } from "../../../store/hosanna-store";

/**
 * Converts HID to original ID for display in Hosanna tab, or returns element.id for CollectionView
 */
export const getDisplayId = (id: string, tabType: NavTab, element?: Record<string, unknown> | null): string => {
  if (tabType === NavTab.Hosanna) {
    const HosannaTree = useHosannaStore.getState().tree;
    const selectedElement = HosannaTree ? findNodeByField(HosannaTree, '_hid', id) : null;
    return selectedElement?.id || id;
  }
  if (tabType === NavTab.CollectionView && element?.id) {
    return String(element.id);
  }
  return id;
};

/**
 * Converts HID to original ID for parent display
 */
export const getDisplayParentId = (parentId: string, tabType: NavTab): string => {
  if (tabType === NavTab.Hosanna) {
    const HosannaTree = useHosannaStore.getState().tree;
    const parentElement = HosannaTree ? findNodeByField(HosannaTree, '_hid', parentId) : null;
    return parentElement?.id || parentId;
  }
  return parentId;
};

/**
 * Returns the appropriate panel title based on element type
 */
export const getPanelTitle = (elementType?: string): string => {
  switch (elementType) {
    case "row":
      return "Row Properties Panel";
    case "cell":
      return "Cell Properties Panel";
    case "fragment":
      return "Fragment Properties Panel";
    case "fragment-view":
      return "Fragment View Properties Panel";
    default:
      return "Details";
  }
};
