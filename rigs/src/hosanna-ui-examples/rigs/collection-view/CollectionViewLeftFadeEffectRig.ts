// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewLeftFadeEffectRigViewStruct, CollectionViewLeftFadeEffectRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewLeftFadeEffectRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewLeftFadeEffectRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewLeftFadeEffectRig-generated-struct';
export { CollectionViewLeftFadeEffectRigViewStruct, CollectionViewLeftFadeEffectRig };

import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { IBaseCollectionViewRow, ICollectionViewDataSourceRow, IRowCallbacksProvider, RenderEvent, RowCallbackType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseCollectionViewLayout } from '@hs-src/hosanna-list/BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '@hs-src/hosanna-list/BaseCollectionViewRow';

/**
 * CollectionViewLeftFadeEffectRig - Test rig for left-edge fade effect in horizontal rows
 *
 * Goal: Demonstrate and test fade effect overlays on the left edge of horizontal scroll
 * rows, providing visual indication of scrollable content and enhancing UX.
 *
 * Examined Features:
 * - Left fade effect overlay rendering
 * - Fade gradient application to horizontal rows
 * - Row callback integration for fade effect setup
 * - Overlay positioning and opacity management
 * - Fade effect with different row configurations
 * - Visual feedback for scrollable content
 *
 * Expected Behavior:
 * - Fade effect should appear on left edge of horizontal rows
 * - Gradient should transition smoothly from transparent to visible
 * - Fade should indicate scrollable content direction
 * - Effect should work with different row types and configurations
 * - Overlay should not interfere with focus or interaction
 * - Fade effect should update correctly during scrolling
 */
@view('CollectionViewLeftFadeEffectRig')
export class CollectionViewLeftFadeEffectRigView extends BaseExampleScreenView<CollectionViewLeftFadeEffectRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  @inject() rowCallbacksProvider!: IRowCallbacksProvider;

  constructor() {
    super();
    // Register OverlayHorizontalRow in instance pool
    // const instancePool = AppUtils.resolve<IInstancePool>('instancePool');
    // instancePool.prepopulate('OverlayHorizontalRow', OverlayHorizontalRow, 4);
    this.registerCallbacks();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeHCustomRow(`0-horz`));
    rows.push(this.makeHorizontalRow(`1-horz`));
    rows.push(this.makeHorizontalRow(`2-horz`, true));
    rows.push(this.makeHorizontalRow(`3-horz`));
    rows.push(this.makeHorizontalRow(`4-horz`));
    this.dataSource.appendRows(rows, undefined, true);
  }


  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'CollectionView Left Fade Effect' }),
        CollectionView({ id: 'collectionView' })
          .dataSource(this.dataSource)
      ])
    ];
  }

  private makeHCustomRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = [] as { id: string; title: string; imageUrl: string }[];
    return {
      id,
      settingsKey: 'rows.hero',
      items,
      data: { label: id },
    };
  }

  private makeHorizontalRow(id: string, floating: boolean = false): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(12);
    return {
      id,
      // settingsKey: floating ? 'rows.floating' : 'rows.regular',
      settingsKey: floating ? 'rows.leftFadeEffectFloating' : 'rows.leftFadeEffect',
      items,
      data: { label: id },
      callbacks: {
        onMount: ['addLeftFadeEffect'],
      }
    };
  }

  private makeItems(count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({ id: `item-${i}`, title: `Item ${i}`, imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360` });
    }
    return items;
  }

  private registerCallbacks(): void {
    // Callback that logs mount info and configures a left fade overlay effect for the row
    this.rowCallbacksProvider.registerRowCallback(
      RowCallbackType.OnMount,
      'addLeftFadeEffect',
      (row: IBaseCollectionViewRow, content: ICollectionViewDataSourceRow) => {
        console.info(`[Callback] Adding left fade effect for row ${row.id}, ${content.id}`);
        const baseRow = row as BaseCollectionViewRow<BaseCollectionViewLayout>;
        const rowLayout = baseRow.layout;

        const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
        rectangle.update({
          id: 'leftFadeEffectRectangle-' + content.id,
          width: Math.max(0, row.xOffset - row.cellPadding),
          height: row.cellSize[1],
          color: "#333333",
          opacity: 0,
        })
        row.overlaysContainer.appendChild(rectangle);

        const overlay = {
          renderer: rectangle,
          xOffset: 0,
          yOffset: row.headerHeight,
        };

        rowLayout.onRowRenderFinish = function (event: RenderEvent) {
          const renderer = overlay.renderer as ISGNRectangle;
          renderer.translation = [overlay.xOffset, overlay.yOffset + (event.position ?? 0)];
          renderer.opacity = Math.min(((event.virtualX ?? rowLayout.virtualPosition) - renderer.width) / renderer.width * 0.8, 0.8);
        };

        rowLayout.onReleaseFinish = function (layout: BaseCollectionViewLayout) {
          console.info(`[Callback] Releasing left fade effect for row ${row.id}, ${content.id}`);
          layout.nodePool.release(rectangle);
        };
      }
    );
  }
}
