// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DynamicCellRigViewStruct, DynamicCellRig } from '@hs-generated/hosanna-ui-examples/rigs/list/DynamicCellRig-generated-struct';

import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup, ISGNLabel, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';


export { DynamicCellRigViewStruct, DynamicCellRig }
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { IInstancePool, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { DynamicCell } from '@hs-src/hosanna-list/DynamicCell';
import { IBaseCollectionViewRow, ICollectionViewDataSourceRow, CollectionViewRowFocusStrategy } from '@hs-src/hosanna-list/CollectionViewAPI';
import { RowState } from '@hs-src/hosanna-list/CollectionViewAPI';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * DynamicCellRig - Test rig for DynamicCell component lifecycle and state management
 *
 * Goal: Demonstrate and test DynamicCell behavior including cell creation, state transitions,
 * data binding, and view status changes (Normal, Focused, Selected, FocusSelected, Disabled, Error).
 *
 * Examined Features:
 * - DynamicCell creation and configuration with mock row data
 * - Cell state transitions through all ViewStatus values
 * - Data binding and updates (switching between data objects)
 * - Cell lifecycle management and instance pool integration
 * - Focus and selection state handling
 * - Cell rendering with different data sources
 *
 * Expected Behavior:
 * - Cells should render correctly with provided data (posterUrl, name)
 * - State transitions should update cell appearance appropriately
 * - Data updates should reflect immediately in cell content
 * - Focus and selection states should be visually distinct
 * - Cells should properly integrate with instance pool for reuse
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface DynamicCellRigState extends ViewState { }

@view('DynamicCellRig')
export class DynamicCellRigView extends BaseExampleScreenView<DynamicCellRigState> {
  @inject() instancePool!: IInstancePool;
  private data = {
    id: '1',
    posterUrl: 'pkg:/assets/images/rigs/paris.jpg',
    name: 'Paris',
  };
  private data2 = {
    id: '2',
    posterUrl: 'pkg:/assets/images/rigs/london.jpg',
    name: 'London',
  };

  private activeData = this.data;

  private cell1!: DynamicCell;
  private cell2!: DynamicCell;
  private cell3!: DynamicCell;
  private states: ViewStatus[] = [ViewStatus.Normal, ViewStatus.Focused, ViewStatus.Selected, ViewStatus.FocusSelected, ViewStatus.Disabled, ViewStatus.Error];
  private activeStateIndex = 0;
  private label!: ISGNLabel;
  containerGroup!: ISGNGroup;

  constructor() {
    super();
  }

  protected override createRenderer(): ISGNGroup {
    return this.createViews();
  }

  createViews() {
    if (this.containerGroup) {
      return this.containerGroup;
    }
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    this.containerGroup = group;
    const blueRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    group.appendChild(blueRectangle);
    blueRectangle.color = '#0000FF';
    blueRectangle.width = 1920;
    blueRectangle.height = 1080;
    blueRectangle.translation = [0, 0];
    // hs:exclude-from-platform roku
    blueRectangle.render();

    this.label = CreateObject<ISGNLabel>('roSGNode', 'Label');
    this.label.text = 'Dynamic Cell Rig';
    this.label.translation = [800, 100];
    group.appendChild(this.label);

    this.createCells();
    return group;
  }

  private createMockRow(): IBaseCollectionViewRow {
    return {
      content: this.createMockRowContent(),
      index: 0,
      id: '0',
      renderedListPosition: 0,
      lastRenderedY: 0,
      targetIndex: 0,
      focusedIndex: 0,
      selectedIndex: -1,
      showSelectedStyles: false,
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
      isOnScreen: true,
      calculatedHeight: 480,
      viewportWidth: 1920,
      floatingFocusAreaWidth: 1920,
      rowState: RowState.Ready,
      container: this.containerGroup,
      overlaysContainer: this.containerGroup,
      canPeekInto: false,
      peekAheadHeight: 0,
      cellSize: [240, 120],
      numCols: 1,
      cellPadding: 15,
      headerHeight: 0,
      xOffset: 0,
      screenYPosition: 0,
      headerSettings: {},
      focusSettings: {},
      loadingCellStyleKey: 'cells.regular',
      cellSettingsKey: 'cells.regular',
      tabGroupSelector: false,
      tabGroupName: '',
      parentTabGroupName: '',
      sectionName: '',
      parentSectionName: '',
      sectionHeader: false,
      clippingRect: [0, 0, 0, 0],
      getFocusInfo: mockRowGetFocusInfo,
      getCellForIndex: mockRowGetCellForIndex,
      getCellWidthForIndex: mockRowGetCellWidthForIndex,
      updateConfiguration: mockRowUpdateConfiguration,
      updateCellsViewStatus: mockRowUpdateCellsViewStatus
    };
  }
  private createMockRowContent(): ICollectionViewDataSourceRow<Record<string, unknown>, IIdentifiable> {
    return {
      settings: {
        cellSize: [240, 120],
        cellSettingsKey: 'cells.dynamicCellRigCell',
      },
      items: [this.data, this.data2],
      id: '1',
      index: 0,
      data: {},
    };
  }

  private createCells() {
    this.cell1 = this.instancePool.get<DynamicCell>('cells.dynamicCellRigCell', DynamicCell)!;
    const row = this.createMockRow();
    const rowContent = row.content;
    this.cell1.setContent(row, rowContent.items[0]);
    // this.cell2 = this.instancePool.get<DynamicCell>('cells.dynamicCellRigCell', DynamicCell)!;
    // this.cell2.setContent(row, rowContent.items[1]);
    // this.cell3 = this.instancePool.get<DynamicCell>('cells.dynamicCellRigCell', DynamicCell)!;
    // this.cell3.setContent(row, rowContent.items[2]);

    this.cell1.renderAt(0, 200);
    // this.cell2.renderAt(300, 200);
    // this.cell3.renderAt(600, 200);

    console.info(`finished initializing styles`);
  }

  onInputEvent(keyEvent: HsInputEvent): void {
    console.info('DynamicCellRigView onInputEvent', keyEvent.key, keyEvent.keyState);
    switch (keyEvent.key) {
      case Key.Left:
        console.info('applying data 2');
        this.label.text = 'Dynamic Cell Rig: Data 2';
        this.cell1.setContent(this.createMockRow(), this.data2);
        break;
      case Key.Right:
        console.info('applying data 1');
        this.label.text = 'Dynamic Cell Rig: Data 1';
        this.cell1.setContent(this.createMockRow(), this.data);
        break;
      case Key.Up:
        this.activeStateIndex = (this.activeStateIndex + 1) % this.states.length;
        console.info('changed state to', this.states[this.activeStateIndex]);
        this.label.text = `State: ${this.states[this.activeStateIndex]}`;
        this.cell1.applyViewStatus(this.states[this.activeStateIndex]);
        break;
      case Key.Down:
        this.activeStateIndex = (this.activeStateIndex - 1 + this.states.length) % this.states.length;
        this.label.text = `State: ${this.states[this.activeStateIndex]}`;
        console.info('changed state to', this.states[this.activeStateIndex]);
        this.cell1.applyViewStatus(this.states[this.activeStateIndex]);
        break;
      default:
        break;
    }
    super.onInputEvent(keyEvent);
  }
}

// HS-1135: interface METHOD members must be backed by named function
// declarations (or class methods), not arrow functions — on Roku arrows
// become closure objects while method call sites emit direct calls.
function mockRowGetFocusInfo(): undefined {
  return undefined;
}
function mockRowGetCellForIndex(): undefined {
  return undefined;
}
function mockRowGetCellWidthForIndex(): number {
  return 240;
}
function mockRowUpdateConfiguration(): undefined {
  return undefined;
}
function mockRowUpdateCellsViewStatus(_prevIndex: number, _newIndex: number): undefined {
  return undefined;
}
