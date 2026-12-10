import type { FC } from 'react';
import { useFocusManagerStore } from '../../store/focusManger-store';
import { useNavStore } from '../../store/nav-store';
import { NavTab } from '../../types/store';
import type { CollectionViewItem, CollectionViewRowType, CollectionViewRowCellType, FragmentElement, ViewElement } from '../../types/store';
import { useHosannaStore } from '../../store/hosanna-store';
import { useSGNodeStore } from '../../store/sgnode-store';
import { useCollectionViewsStore } from '../../store/collectionViews-store';
import { findCVElementByHid } from '../../utils';

type FocusedViewProps = {};

const FocusedView: FC<FocusedViewProps> = () => {
  const focusedView = useFocusManagerStore((state) => state.focusedView);
  const activeTab = useNavStore((state) => state.activeTab);
  const setRequestScrollToSelection = useNavStore((state) => state.setRequestScrollToSelection);
  const setSelectedHosannaId = useHosannaStore((state) => state.setSelectedId);
  const setSelectedSGId = useSGNodeStore((state) => state.setSelectedId);
  const setCollectionSelectedElement = useCollectionViewsStore((state) => state.setSelectedElement);
  const setCollectionSelectedId = useCollectionViewsStore((state) => state.setSelectedId);
  const setCollectionSelectedHid = useCollectionViewsStore((state) => state.setSelectedHid);

  const shownId = focusedView?._hid ?? focusedView?.id ?? '';

  const handleNavigate = () => {
    if (activeTab === NavTab.Hosanna && focusedView?._hid) {
      setSelectedHosannaId(focusedView._hid);
      setRequestScrollToSelection('hs');
    } else if (activeTab === NavTab.SGNode && focusedView?._hid) {
      setSelectedSGId(focusedView._hid);
      setRequestScrollToSelection('sg');
    } else if (activeTab === NavTab.CollectionView && (focusedView?._hid || focusedView?.id)) {
      const { collectionViews } = useCollectionViewsStore.getState();
      const targetId = (focusedView?.id?.indexOf('frag_') === 0 ? focusedView.id : focusedView._hid) ?? focusedView._hid ?? focusedView.id ?? '';
      const element = findCVElementByHid(collectionViews ?? null, targetId);
      if (element) {
        const idForTree = (element as { id?: string }).id?.indexOf('frag_') === 0
          ? (element as { id?: string }).id
          : (element as { _hid?: string })._hid;
        const elementToSet = idForTree ? { ...element, _hid: idForTree } : element;
        setCollectionSelectedElement(elementToSet as CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement);
        if (idForTree) {
          setCollectionSelectedId(idForTree);
          setCollectionSelectedHid(idForTree);
        }
        setRequestScrollToSelection('cv');
      }
    }
  };

  if (!focusedView) return null;

  if (activeTab === NavTab.CollectionView) {
    const { collectionViews } = useCollectionViewsStore.getState();
    if (!collectionViews || collectionViews.length === 0) {
      return null;
    }
  }

  return (
    <>
      <p className="text-gray-300 ">Focused View:</p>
      <button className=" text-blue-400 py-1 underline cursor-pointer hover:text-blue-300" onClick={handleNavigate}>
        {focusedView?.name} ({shownId})
      </button>
    </>
  );
};

export default FocusedView;
