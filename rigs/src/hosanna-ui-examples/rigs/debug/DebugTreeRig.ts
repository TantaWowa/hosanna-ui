// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DebugTreeRigViewStruct, DebugTreeRig } from '@hs-generated/hosanna-ui-examples/rigs/debug/DebugTreeRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DebugTreeRigState } from '@hs-generated/hosanna-ui-examples/rigs/debug/DebugTreeRig-generated-struct';
export { DebugTreeRigViewStruct, DebugTreeRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { printHSTree, printSGTree, printCVTree, type IAppDebugContext } from '@hs-src/hosanna-ui/lib/app-debug-utils';

/** Global associative array for app access (BaseApp sets GetGlobalAA().app = this) */
interface IGlobalAA {
  app?: IAppDebugContext;
  __hs_container?: { app?: IAppDebugContext };
}
declare function GetGlobalAA(): IGlobalAA | undefined;

/**
 * DebugTreeRig - Test rig for printHSTree, printSGTree, and printCVTree.
 * Contains a CollectionView, HGroups, buttons, and buttons to invoke each print function.
 */
@view('DebugTreeRig')
export class DebugTreeRigView extends BaseExampleScreenView<DebugTreeRigState> {
  @state private dataSource1 = new CollectionViewDataSource([]);
  @state private dataSource2 = new CollectionViewDataSource([]);

  constructor() {
    super();
    const rows1: ICollectionViewDataSourceRow[] = [];
    rows1.push(this.makeRow('row1'));
    rows1.push(this.makeRow('row2'));
    this.dataSource1.appendRows(rows1, undefined, true);

    const rows2: ICollectionViewDataSourceRow[] = [];
    rows2.push(this.makeRow('cv2-rowA'));
    rows2.push(this.makeRow('cv2-rowB'));
    this.dataSource2.appendRows(rows2, undefined, true);
  }

  private makeRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(6);
    return {
      id,
      settingsKey: 'rows.regular',
      items,
      data: { label: id },
    };
  }

  private makeItems(count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({
        id: `item-${i}`,
        title: `Item ${i}`,
        imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`,
      });
    }
    return items;
  }

  private getApp(): IAppDebugContext | undefined {
    const globalAA = GetGlobalAA();
    return globalAA?.app ?? globalAA?.__hs_container?.app;
  }

  private onPrintHSTree(): void {
    const app = this.getApp();
    printHSTree(app, { full: true });
  }

  private onPrintSGTree(): void {
    const app = this.getApp();
    printSGTree(app, { full: true });
  }

  private onPrintCVTree(): void {
    const app = this.getApp();
    printCVTree(undefined, app, { full: true });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Debug Tree Rig — print HSTree, SGTree, CVTree', color: '#ffffff' }).height(40),
        Spacer({ height: 16 }),
        HGroup([
          Button({ text: 'printHSTree' }).width(200).height(48).onClick(() => this.onPrintHSTree()),
          Button({ text: 'printSGTree' }).width(200).height(48).onClick(() => this.onPrintSGTree()),
          Button({ text: 'printCVTree' }).width(200).height(48).onClick(() => this.onPrintCVTree()),
        ]).itemSpacing(16),
        Spacer({ height: 24 }),
        Label({ text: 'CollectionView 1 (id: debugTreeCV1):', color: '#aaaaaa' }).height(28),
        Spacer({ height: 8 }),
        CollectionView({ id: 'debugTreeCV1' })
          .translation([0, 0])
          .dataSource(this.dataSource1),
        Spacer({ height: 24 }),
        Label({ text: 'CollectionView 2 (id: debugTreeCV2):', color: '#aaaaaa' }).height(28),
        Spacer({ height: 8 }),
        CollectionView({ id: 'debugTreeCV2' })
          .translation([0, 0])
          .dataSource(this.dataSource2),
      ]).itemSpacing(8),
    ];
  }
}
