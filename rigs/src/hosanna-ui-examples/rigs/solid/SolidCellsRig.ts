// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SolidCellsRig, SolidCellsRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/solid/SolidCellsRig-generated-struct';
export { SolidCellsRig, SolidCellsRigViewStruct };

import { Cells } from '@hs-generated/solid/Cells';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ICollectionViewFocusIndicatorAppearance, RowFocusAnimationStrategy, VerticalFocusAnimationType, type ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { mountSolidCollection, type SolidCellTemplate } from '@hs-src/hosanna-solid/SolidCollectionView';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

type Place = { id: string; title: string; art: string };

function places(id: string, template: string, height: number): ICollectionViewDataSourceRow<unknown, Place> {
  const items: Place[] = [];
  for (let i = 0; i < 32; i++) {
    const city = i % 2 === 0 ? 'Paris' : 'London';
    items.push({ id: id + i, title: city, art: 'pkg:/assets/images/rigs/' + city.toLowerCase() + '.jpg' });
  }
  return {
    id, data: {}, items,
    settings: {
      rowType: 'HorizontalRow', cellSettingsKey: template, cellSize: [320, height], height, spacing: 24,
      contentOffset: [0, 0], screenPosition: [0, 0], viewportWidth: 1680, floatingFocusAreaWidth: 1680,
      focusSettings: { horizAnimSettings: RowFocusAnimationStrategy.Floating, canLongPress: true },
    },
  };
}

@view('SolidCellsRig')
export class SolidCellsRigView extends BaseExampleScreenView<ViewState> {
  @state summary = '';
  private start?: number;

  override onFirstAppear(): void {
    super.onFirstAppear();
    this.start = AppUtils.setTimer(() => { if (this.isPresented) this.openAlbum(); }, 1);
  }

  override onUnmount(): void {
    if (this.start !== undefined) AppUtils.clearInterval(this.start);
    super.onUnmount();
  }

  private openAlbum(): void {
    const photos = places('A', 'photo', 260);
    const dataSource = new CollectionViewDataSource([photos, places('B', 'stamp', 180)]);
    const counters: Record<string, number> = { mount: 0, release: 0, subscribe: 0, unsubscribe: 0, focus: 0, late: 0 };
    const request: { settle?: (title: string) => void } = {};
    const report = (stage: string) => {
      const pool = this.instancePool.getPoolCounts().SolidCell;
      this.summary = `Mounted ${counters.mount - counters.release}   Subscriptions ${counters.subscribe - counters.unsubscribe}   Stale ${counters.late}`;
      console.info('[SolidCells]', stage, this.summary, 'mounts', counters.mount, 'pool', pool?.total, 'idle', pool?.free);
    };
    this.present(SolidScreen({
      id: 'albumScreen',
      component: screen => Cells({
        ...screen,
        name: screen.launchArgs.contentId ?? 'TRIP',
        count: (event: string) => {
          counters[event]++;
          if (event === 'release' && counters.mount === counters.release) report('released');
          if (event === 'late') report('stale');
        },
        load: () => new Promise<string>((resolveTitle: (title: string) => void) => { request.settle = resolveTitle; }),
        revise: () => {
          report('before');
          const updated = { ...photos.items[0], title: 'Paris II' };
          dataSource.updateItem('A', 0, updated, true);
          report('revised');
        },
        mount: (templates: Record<string, SolidCellTemplate<Place>>, selected: (id: string) => void) => mountSolidCollection<Place>({
          id: 'solidPlaces', dataSource, rowSpacing: 130, viewportWidth: 1680, viewportHeight: 600,
          floatingFocusAreaHeight: 600, verticalFocusAnimationType: VerticalFocusAnimationType.Floating,
          focusIndicatorAppearance: ICollectionViewFocusIndicatorAppearance.None,
          translation: [120, 225], clippingRect: [0, 0, 1680, 600],
          onItemSelected: event => {
            const item = dataSource.getRow(event.rowIndex)?.items[event.itemIndex ?? -1];
            if (!item) return;
            selected(item.id);
            const settle = request.settle;
            if (settle && item.id !== 'A0') {
              request.settle = undefined;
              settle('Stale A0 result');
              report('settled');
            }
            report('selected ' + item.id);
          },
        }, templates),
      }),
    }), { animated: false });
  }

  protected override getViews() {
    return [
      Rectangle({ width: 1920, height: 1080, color: '#091521' }).canReceiveFocus(false),
      Label({ text: 'HOSANNA   /   SOLID CELLS RELEASED', color: '#83F2C9' }).translation([380, 336]),
      Label({ id: 'albumSummary', text: this.summary }).translation([380, 433]),
      Button({ id: 'openAlbum', text: 'Open fresh album', width: 440, height: 76, onClick: () => this.openAlbum() })
        .translation([380, 555]).isInitialFocus(),
    ];
  }
}
