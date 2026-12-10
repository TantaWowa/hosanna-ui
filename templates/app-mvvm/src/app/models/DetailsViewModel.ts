import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsViewModel } from '@hs-src/hosanna-ui/hosanna-api';
import { observableField } from '@hs-src/hosanna-ui/lib/decorators';
import { catalog, findCatalogItem, type CatalogItem } from '@hs-src/app/catalog';

export class DetailsViewModel extends HsViewModel {
  @observableField item: CatalogItem = catalog[0];
  private playPreview?: (mediaId: string) => void;
  private closeDetails?: () => void;

  constructor(playPreview: (mediaId: string) => void, closeDetails: () => void) {
    super();
    this.playPreview = playPreview;
    this.closeDetails = closeDetails;
  }

  override start(context?: unknown): void {
    this.selectMedia(context);
  }

  override resume(context?: unknown): void {
    this.selectMedia(context);
  }

  play(): void {
    const playPreview = this.playPreview;
    if (playPreview) playPreview(this.item.id);
  }

  goBack(): void {
    const closeDetails = this.closeDetails;
    if (closeDetails) closeDetails();
  }

  override onKey(key: string, isPress: boolean): boolean {
    if (isPress && key === Key.Back) {
      this.goBack();
      return true;
    }
    return false;
  }

  override dispose(): void {
    this.playPreview = undefined;
    this.closeDetails = undefined;
    super.dispose();
  }

  private selectMedia(context?: unknown): void {
    const selection = context as { mediaId: string } | undefined;
    let item = catalog[0];
    if (selection) {
      const selected = findCatalogItem(selection.mediaId);
      if (selected) item = selected;
    }
    this.item = item;
  }
}
