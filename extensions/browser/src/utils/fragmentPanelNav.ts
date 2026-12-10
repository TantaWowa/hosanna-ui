import { WebSocketMessageEnum } from '../types';
import { useCollectionViewsStore } from '../store/collectionViews-store';
import { useNavStore } from '../store/nav-store';
import { NavTab, type FragmentType } from '../types/store';
import { navigateToTab } from './navHistory';
import { isWebSocketConnected, sendMessageToServer } from './socketUtils';

/**
 * Jump to Collection View tab and select the fragment node for this row (`frag_<cellHid>`),
 * matching Instance Pool "open in tab" behavior for HS/SG.
 */
export function navigateFragmentToCvTree(fragment: FragmentType): void {
  const cellHid = fragment.owner?._hid;
  if (!cellHid) return;
  const fragmentTreeId = `frag_${cellHid}`;
  useCollectionViewsStore.getState().setPendingSelectHid(fragmentTreeId);
  if (isWebSocketConnected()) {
    sendMessageToServer(WebSocketMessageEnum.GetCollectionView);
  }
  navigateToTab(NavTab.CollectionView);
  useNavStore.getState().setRequestScrollToSelection('cv');
}
