import { type FC, useState, useEffect } from 'react';
import { useErrorsStore } from '../../store/errors-store';
import { type ErrorComponentType } from '../../types/store';
import { useHosannaStore } from '../../store/hosanna-store';
import { useSGNodeStore } from '../../store/sgnode-store';
import { useElementPropertiesStore } from '../../store/elementProperties-store';
import { useCollectionViewsStore } from '../../store/collectionViews-store';
import { useNavStore } from '../../store/nav-store';
import type { ScrollRequestPanel } from '../../store/nav-store';
import { NavTab } from '../../types/store';
import { sendMessageToServer } from '../../utils/socketUtils';
import { WebSocketMessageEnum } from '../../types';

type ErrorsBlockProps = {};

/** Returns true when the error matches the given node id (by _hid or, on SG, renderer_hid). */
function errorMatchesNode(error: ErrorComponentType, nodeId: string | null): boolean {
  if (nodeId == null) return false;
  return error._hid === nodeId || (error.renderer_hid != null && error.renderer_hid === nodeId);
}

const ErrorsBlock: FC<ErrorsBlockProps> = () => {
  const errors = useErrorsStore((state) => state.errors);
  const showErrorsPanel = useErrorsStore((state) => state.showErrorsPanel);
  const removeError = useErrorsStore((state) => state.removeError);
  const clearErrors = useErrorsStore((state) => state.clearErrors);
  const setErrorsDismissed = useErrorsStore((state) => state.setErrorsDismissed);
  const setShowErrorsPanel = useErrorsStore((state) => state.setShowErrorsPanel);

  const hsObjDetails = useElementPropertiesStore((state) => state.hsObjDetails);
  const sgObjDetails = useElementPropertiesStore((state) => state.sgObjDetails);
  const setHsObjDetails = useElementPropertiesStore((state) => state.setHsObjDetails);
  const setSgObjDetails = useElementPropertiesStore((state) => state.setSgObjDetails);

  const activeTab = useNavStore((state) => state.activeTab);
  const hosannaSelectedId = useHosannaStore((state) => state.selectedId);
  const hosannaSelectedHid = useHosannaStore((state) => state.selectedHid);
  const sgSelectedId = useSGNodeStore((state) => state.selectedId);
  const sgSelectedHid = useSGNodeStore((state) => state.selectedHid);
  const setHosannaSelectedId = useHosannaStore((state) => state.setSelectedId);
  const setSGSelectedId = useSGNodeStore((state) => state.setSelectedId);
  const setSGSelectedHid = useSGNodeStore((state) => state.setSelectedHid);
  const setHosannaSelectedHid = useHosannaStore((state) => state.setSelectedHid);
  const setRequestScrollToSelection = useNavStore((state) => state.setRequestScrollToSelection);
  const setCVSelectedId = useCollectionViewsStore((state) => state.setSelectedId);
  const setCVSelectedHid = useCollectionViewsStore((state) => state.setSelectedHid);

  const selectedNodeId =
    activeTab === NavTab.SGNode ? (sgSelectedHid ?? sgSelectedId) : (hosannaSelectedHid ?? hosannaSelectedId);

  const [currentErrorIndex, setCurrentErrorIndex] = useState(() => {
    const idx = errors.findIndex((e) => errorMatchesNode(e, selectedNodeId));
    return idx >= 0 ? idx : 0;
  });

  useEffect(() => {
    if (errors.length === 0) {
      setCurrentErrorIndex(0);
      return;
    }
    const idx = errors.findIndex((e) => errorMatchesNode(e, selectedNodeId));
    if (idx >= 0) {
      setCurrentErrorIndex(idx);
    } else {
      setCurrentErrorIndex((prev) => (prev >= errors.length ? errors.length - 1 : prev));
    }
  }, [errors, selectedNodeId]);

  const handlePrevError = () => {
    if (errors.length === 0) return;
    const newIndex = currentErrorIndex > 0 ? currentErrorIndex - 1 : errors.length - 1;
    setCurrentErrorIndex(newIndex);
    navigateToError(errors[newIndex]);
  };

  const handleNextError = () => {
    if (errors.length === 0) return;
    const newIndex = currentErrorIndex < errors.length - 1 ? currentErrorIndex + 1 : 0;
    setCurrentErrorIndex(newIndex);
    navigateToError(errors[newIndex]);
  };

  const navigateToError = (error: ErrorComponentType) => {
    const hid = error._hid;
    // SG tree nodes can be keyed by renderer_hid (SG node id) when not bound to a view
    const sgId =
      activeTab === NavTab.SGNode && error.renderer_hid != null ? error.renderer_hid : hid;

    setHosannaSelectedId(hid);
    setHosannaSelectedHid(hid);
    setSGSelectedId(sgId);
    setSGSelectedHid(sgId);
    setCVSelectedId(hid);
    setCVSelectedHid(hid);

    const panelByTab: Partial<Record<NavTab, ScrollRequestPanel>> = {
      [NavTab.Hosanna]: 'hs',
      [NavTab.SGNode]: 'sg',
      [NavTab.CollectionView]: 'cv',
    };
    const panel = panelByTab[activeTab];
    if (panel) {
      setRequestScrollToSelection(panel);
    }
  };

  const clearAllErrorsHandler = () => {
    clearErrors();
    setErrorsDismissed(false);
    setShowErrorsPanel(false);
    if (hsObjDetails && hsObjDetails.errors) {
      setHsObjDetails({ ...hsObjDetails, errors: [] });
    }
    if (sgObjDetails && sgObjDetails.errors) {
      setSgObjDetails({ ...sgObjDetails, errors: [] });
    }
  };

  const refreshErrorsHandler = () => {
    setErrorsDismissed(false);
    setShowErrorsPanel(true);
    sendMessageToServer(WebSocketMessageEnum.GetHsViews);
    sendMessageToServer(WebSocketMessageEnum.GetSGViews);
  };

  const dismissCurrentErrorHandler = () => {
    const currentError = errors[currentErrorIndex];
    if (!currentError) return;

    removeError(currentError._hid);

    if (hsObjDetails && hsObjDetails.errors && Array.isArray(hsObjDetails.errors)) {
      const currentHid = hsObjDetails._hid;
      if (currentHid === currentError._hid) {
        setHsObjDetails({ ...hsObjDetails, errors: [] });
      }
    }

    if (sgObjDetails && sgObjDetails.errors && Array.isArray(sgObjDetails.errors)) {
      const currentHid = sgObjDetails._hid;
      const matchesError =
        currentHid === currentError._hid ||
        (currentError.renderer_hid != null && currentError.renderer_hid === currentHid);
      if (matchesError) {
        setSgObjDetails({ ...sgObjDetails, errors: [] });
      }
    }
  };

  if (errors.length === 0) return null;
  if (!showErrorsPanel) return null;

  return (
    <div className="top-10 my-4 p-4 bg-red-900/70 border border-red-500/80 rounded-xl w-full shadow-lg shadow-red-900/40">
      {/* Responsive layout based on container width */}
      <div className="flex flex-col gap-3">
        {/* Top row: Icon + Errors info + Navigation */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="w-8 h-8 bg-red-600/50 border border-red-500 rounded-md flex items-center justify-center">
              <span className="text-red-200 text-lg">⚠</span>
            </div>
            <span className="text-red-50 font-semibold">Errors</span>
            <span className="text-red-100 text-sm font-medium bg-red-850/80 px-3 py-1 rounded-md border border-red-400/60">
              {currentErrorIndex + 1} / {errors.length}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={handlePrevError}
              className="w-8 h-8 bg-gray-800/90 text-red-200 rounded-md hover:bg-gray-700/90 hover:text-red-200 disabled:opacity-50 transition-all duration-200 border border-gray-600/60 hover:border-red-400/60 cursor-pointer flex items-center justify-center"
              disabled={errors.length === 0}
              title="Previous Error"
            >
              ↑
            </button>
            <button
              onClick={handleNextError}
              className="w-8 h-8 bg-gray-800/90 text-red-200 rounded-md hover:bg-gray-700/90 hover:text-red-200 disabled:opacity-50 transition-all duration-200 border border-gray-600/60 hover:border-red-400/60 cursor-pointer flex items-center justify-center"
              disabled={errors.length === 0}
              title="Next Error"
            >
              ↓
            </button>
          </div>
        </div>

        {/* Bottom row: Action buttons - always below */}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end sm:flex-wrap">
          <button
            onClick={dismissCurrentErrorHandler}
            className="px-3 py-2 bg-gray-800/80 text-red-200 rounded-md hover:bg-gray-700/80 hover:text-red-200 disabled:opacity-50 transition-all duration-200 border border-gray-600/50 hover:border-red-400/50 cursor-pointer text-xs font-medium whitespace-nowrap"
            title="Dismiss this error from the list"
          >
            Dismiss
          </button>
          <button
            onClick={clearAllErrorsHandler}
            className="px-3 py-2 bg-gray-800/80 text-red-200 rounded-md hover:bg-gray-700/80 hover:text-red-200 disabled:opacity-50 transition-all duration-200 border border-gray-600/50 hover:border-red-400/50 cursor-pointer text-xs font-medium whitespace-nowrap"
            title="Clear all errors"
          >
            Clear All
          </button>
          <button
            onClick={refreshErrorsHandler}
            className="px-3 py-2 bg-gray-800/80 text-red-200 rounded-md hover:bg-gray-700/80 hover:text-red-200 disabled:opacity-50 transition-all duration-200 border border-gray-600/50 hover:border-red-400/50 cursor-pointer text-xs font-medium whitespace-nowrap"
            title="Re-fetch trees to repopulate errors from the app"
          >
            Refresh
          </button>
        </div>
      </div>
    </div>
  );
};

export default ErrorsBlock;
