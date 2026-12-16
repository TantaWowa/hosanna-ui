import { CollectionView, type CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';

const sections = ['The solar system', 'Star clusters', 'Nebulae', 'Deep space', 'The Milky Way', 'Observatories'];
const topics = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];

@view('LiveScreen')
export class LiveScreenView extends BaseView<ViewState> {
  @state heading = 'Loading from Task';
  @state selection = '';
  private source = new CollectionViewDataSource([]);

  constructor() {
    super();
    const rows = [];
    for (let r = 0; r < sections.length; r++) {
      const items = [];
      for (let i = 0; i < 40; i++) {
        const number = i + 1;
        items.push({
          id: `sky-${r}-${i}`,
          title: r === 0 && i < topics.length ? topics[i] : `Field ${number}`,
          code: `0${r + 1}   /   ${number < 10 ? '0' : ''}${number}`,
        });
      }
      rows.push({ id: `section-${r}`, settingsKey: 'rows.sky', data: { label: sections[r] }, items });
    }
    this.source.appendRows(rows, undefined, true);
  }

  collection(): CollectionViewView | undefined {
    return this.getSubView<CollectionViewView>('sky');
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({ id: 'title', text: this.heading, width: 800, height: 64, color: '#D8F3FC' }).translation([88, 48]),
      Label({ id: 'selection', text: this.selection, width: 700, height: 64, color: '#79DDCE' }).translation([1080, 48]),
      CollectionView({
        id: 'sky', dataSource: this.source, viewportWidth: 1920, viewportHeight: 900,
        onItemSelected: event => { this.selection = `Selected   /   ${event.rowIndex + 1}.${(event.itemIndex ?? 0) + 1}`; },
      }).isInitialFocus().translation([0, 126]).clippingRect([0, 0, 1920, 900]),
    ];
  }
}
