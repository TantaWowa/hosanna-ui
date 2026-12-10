import { HsViewModel } from '@hs-src/hosanna-ui/hosanna-api';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { createBrowseRows, findCatalogItem } from '@hs-src/app/catalog';

export class BrowseViewModel extends HsViewModel {
  readonly dataSource = new CollectionViewDataSource(createBrowseRows());
  private openDetails?: (mediaId: string) => void;

  constructor(openDetails: (mediaId: string) => void) {
    super();
    this.openDetails = openDetails;
  }

  selectMedia(mediaId: string): void {
    const openDetails = this.openDetails;
    if (findCatalogItem(mediaId) && openDetails) openDetails(mediaId);
  }

  override dispose(): void {
    this.openDetails = undefined;
    super.dispose();
  }
}
