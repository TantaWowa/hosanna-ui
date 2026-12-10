import { ActionManager } from '@hs-src/hosanna-ui/action/ActionManager';
import { ActionState } from '@hs-src/hosanna-ui/action/action-api';
import type { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { DetailsScreen } from '@hs-src/app/DetailsScreen';
import { PlayerScreen } from '@hs-src/app/PlayerScreen';
import { findCatalogItem } from '@hs-src/app/catalog';

/** One application entry point for catalog navigation and playback. */
export class StarterActionManager extends ActionManager {
  navigation?: NavControllerView;

  override handleDisplayAction(): void {
    const mediaId = this.action?.payload?.mediaId;
    if (typeof mediaId !== 'string' || !findCatalogItem(mediaId) || !this.navigation) {
      this.action?.setState(ActionState.Error);
      return;
    }
    this.navigation.push(DetailsScreen({ id: 'detailsScreen', mediaId }), false);
    this.action?.setState(ActionState.Completed);
  }

  override handlePlayAction(): void {
    const mediaId = this.action?.payload?.mediaId;
    if (typeof mediaId !== 'string' || !findCatalogItem(mediaId) || !this.navigation) {
      this.action?.setState(ActionState.Error);
      return;
    }
    this.navigation.push(PlayerScreen({ id: 'playerScreen', mediaId }), false);
    this.action?.setState(ActionState.Completed);
  }
}
