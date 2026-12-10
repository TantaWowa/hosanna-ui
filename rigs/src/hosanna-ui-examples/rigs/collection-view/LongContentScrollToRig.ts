// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LongContentScrollToRigViewStruct, LongContentScrollToRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/LongContentScrollToRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { LongContentScrollToRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/LongContentScrollToRig-generated-struct';
export { LongContentScrollToRigViewStruct, LongContentScrollToRig };
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { CollectionView, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import type { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const ROW_COUNT = 31;
const JUMP_TARGETS = [0, 1, 3, 5, 10, 20, 30];
const COLLECTION_VIEW_ID = 'longContentScrollToCollectionView';
const ROW_ZERO_BUTTON_ID = 'longContentScrollToJumpRow0Button';

@view('LongContentScrollToRig')
export class LongContentScrollToRigView extends BaseExampleScreenView<LongContentScrollToRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    this.dataSource.appendRows(this.makeRows(), undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        HGroup([
          Label({
            text: 'jump to row:',
            width: 170,
            height: 48,
            color: '#ffffff',
            fontStyleKey: 'theme.fonts.text-bold-24',
          }),
          Label({
            text: 'Play toggles focus',
            width: 210,
            height: 48,
            color: '#c8d0d8',
            fontStyleKey: 'theme.fonts.text-regular-20',
          }),
          ...JUMP_TARGETS.map((rowIndex) => this.jumpButton(rowIndex)),
        ])
          .itemSpacing(12)
          .height(56)
          .onInputEvent((event) => this.toggleFocusOnPlay(event)),

        CollectionView({
          id: COLLECTION_VIEW_ID,
          dataSource: this.dataSource,
        })
          .isInitialFocus()
          .nextFocusMap({ up: ROW_ZERO_BUTTON_ID })
          .onInputEvent((event) => this.toggleFocusOnPlay(event)),
      ])
        .translation([60, 50])
        .itemSpacing(18),
    ];
  }

  override onInputEvent(event: HsInputEvent): void {
    if (this.toggleFocusOnPlay(event)) {
      return;
    }

    if (event.key === Key.Back && event.isKeyPress) {
      const collectionView = this.getCollectionView();
      if (collectionView?.isInFocusChain()) {
        if (collectionView.focusedIndices[0] !== 0) {
          collectionView.jumpToRow(0, 0, true);
        } else {
          this.setFocusedSubview(ROW_ZERO_BUTTON_ID);
        }
        return;
      }
    }
    super.onInputEvent(event);
  }

  private jumpButton(rowIndex: number): ViewStruct<ViewState> {
    return Button({
      id: rowIndex === 0 ? ROW_ZERO_BUTTON_ID : `longContentScrollToJumpRow${rowIndex}Button`,
      text: rowIndex.toString(),
      width: 88,
      height: 48,
      onClick: () => {
        this.getCollectionView()?.scrollToRow(rowIndex, 0, true);
      },
    })
      .nextFocusMap({ down: COLLECTION_VIEW_ID })
      .onInputEvent((event) => this.toggleFocusOnPlay(event));
  }

  private makeRows(): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }>[] {
    const rows: ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }>[] = [];
    for (let i = 0; i < ROW_COUNT; i++) {
      rows.push(this.makeRow(i));
    }
    return rows;
  }

  private makeRow(rowIndex: number): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const rowKind = this.getRowKind(rowIndex);
    const itemCount = rowKind === 'list' ? 4 : rowKind === 'grid' ? 12 : 10;
    return {
      id: `long-content-row-${rowIndex}`,
      settingsKey: rowKind === 'list' ? 'rows.list' : rowKind === 'grid' ? 'rows.grid' : 'rows.regular',
      items: this.makeItems(rowIndex, itemCount),
      data: { label: `Row ${rowIndex} ${rowKind}` },
    };
  }

  private getRowKind(rowIndex: number): 'regular' | 'grid' | 'list' {
    if (rowIndex !== 0 && rowIndex % 10 === 3) {
      return 'grid';
    }
    if (rowIndex !== 0 && rowIndex % 10 === 5) {
      return 'list';
    }
    return 'regular';
  }

  private makeItems(rowIndex: number, count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({
        id: `long-content-row-${rowIndex}-item-${i}`,
        title: `Row ${rowIndex} Item ${i}`,
        imageUrl: `https://via.assets.so/movie.png?id=${rowIndex}-${i}&q=95&w=360&h=360`,
      });
    }
    return items;
  }

  private getCollectionView(): CollectionViewView | undefined {
    return this.getSubView<CollectionViewView>(COLLECTION_VIEW_ID);
  }

  private toggleFocusOnPlay(event: HsInputEvent): boolean {
    if (event.key !== Key.Play || !event.isKeyPress) {
      return false;
    }

    const collectionView = this.getCollectionView();
    if (collectionView?.isInFocusChain()) {
      this.setFocusedSubview(ROW_ZERO_BUTTON_ID);
    } else if (this.isJumpButtonFocused()) {
      this.setFocusedSubview(COLLECTION_VIEW_ID);
    }
    return true;
  }

  private isJumpButtonFocused(): boolean {
    for (let i = 0; i < JUMP_TARGETS.length; i++) {
      const rowIndex = JUMP_TARGETS[i];
      const buttonId = rowIndex === 0 ? ROW_ZERO_BUTTON_ID : `longContentScrollToJumpRow${rowIndex}Button`;
      if (this.getSubView(buttonId)?.isInFocusChain()) {
        return true;
      }
    }
    return false;
  }
}
