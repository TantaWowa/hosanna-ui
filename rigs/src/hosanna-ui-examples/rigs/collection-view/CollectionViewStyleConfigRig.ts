// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewStyleConfigRigViewStruct, CollectionViewStyleConfigRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewStyleConfigRig-generated-struct';

export { CollectionViewStyleConfigRigViewStruct, CollectionViewStyleConfigRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ICollectionViewDataSourceRow, ICollectionViewRowSettings } from '@hs-src/hosanna-list/CollectionViewAPI';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { TextInput } from '@hs-src/hosanna-ui/views/controls/TextInput';
import { TextEditBox } from '@hs-src/hosanna-ui/views/controls/TextEditBox';
import { IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IStyleDictionary } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { ComboBox } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';

/**
 * CollectionViewStyleConfigRig - Tool for configuring and testing CollectionView row and cell styles
 *
 * Goal: Enable rapid iteration on CollectionView style configurations by providing:
 * - Read-only style browser (lists available rows.* and cells.* keys from app.config.json)
 * - Row data builder with form-based editor
 * - JSON paste/import option
 * - Live CollectionView preview
 * - Code generator for exporting configured data
 *
 * Workflow:
 * 1. Edit app.config.json to define or modify row and cell styles
 * 2. Reload browser to pick up changes
 * 3. Use rig UI to configure test row data (settingsKey, tabGroupName, selectTriggers, etc.)
 * 4. See live preview in CollectionView
 * 5. Export generated code for use in actual application
 */
export interface CollectionViewStyleConfigRigState extends ViewState {
  rows: ICollectionViewDataSourceRow[];
  selectedRowIndex?: number;
  availableRowStyleKeys: string[];
  availableCellStyleKeys: string[];
  showJsonEditor: boolean;
  jsonEditorContent: string;
  // Per-row editor state
  editingRowId?: string;
  editingRowIdValue: string;
  editingRowSettingsKey: string;
  editingRowTabGroupName: string;
  editingRowSectionName: string;
  editingRowSelectTriggers: string;
  editingRowItemsJson: string;
  editingRowSettingsOverridesJson: string;
  // Generated code display
  generatedCode: string;
  showGeneratedCode: boolean;
}

@view('CollectionViewStyleConfigRig')
export class CollectionViewStyleConfigRigView extends BaseExampleScreenView<CollectionViewStyleConfigRigState> {
  @inject() appConfig!: IAppConfig;
  @state rows: ICollectionViewDataSourceRow[] = [];
  @state selectedRowIndex?: number = undefined;
  @state availableRowStyleKeys: string[] = [];
  @state availableCellStyleKeys: string[] = [];
  @state showJsonEditor = false;
  @state jsonEditorContent = '';
  @state editingRowIdValue = '';
  @state editingRowSettingsKey = '';
  @state editingRowTabGroupName = '';
  @state editingRowSectionName = '';
  @state editingRowSelectTriggers = '';
  @state editingRowItemsJson = '';
  @state editingRowSettingsOverridesJson = '';
  @state generatedCode = '';
  @state showGeneratedCode = false;

  private dataSource = new CollectionViewDataSource([]);
  private rowIdCounter = 0;

  constructor() {
    super();
    this.initializeStyleKeys();
    // Create a default row to start with
    this.addNewRow();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'CollectionView Style Configuration Rig', width: 800 })
          .translation([0, 50]),

        HGroup([
          // Left panel: Controls and editor
          VGroup([
            Label({ text: 'Controls', width: 400 }),
            HGroup([
              Button({ text: 'Add Row', width: 150 })
                .onClick(() => this.addNewRow()),
              Button({ text: 'Remove Selected', width: 150, isActive: this.selectedRowIndex != null })
                .onClick(() => this.removeSelectedRow()),
              Button({ text: this.showJsonEditor ? 'Show Form' : 'Show JSON', width: 150 })
                .onClick(() => {
                  this.showJsonEditor = !this.showJsonEditor;
                }),
            ]).itemSpacing(10),

            Button({ text: 'Export Code', width: 300 })
              .onClick(() => this.generateCode()),

            Button({ text: this.showGeneratedCode ? 'Hide Code' : 'Show Code', width: 300, isActive: this.generatedCode.length > 0 })
              .onClick(() => {
                this.showGeneratedCode = !this.showGeneratedCode;
              }),

            // Row list
            Label({ text: `Rows (${this.rows.length})`, width: 400 }),
            ...this.rows.map((row, index) =>
              Button({
                text: `${index}: ${row.id}${row.settingsKey ? ` (${row.settingsKey})` : ''}`,
                width: 400
              })
                .onClick(() => {
                  this.selectedRowIndex = index;
                  this.loadRowIntoEditor(row);
                })
            ),

            // Editor section
            this.showJsonEditor ? this.buildJsonEditor() : this.buildFormEditor(),
          ])
            .itemSpacing(10)
            .translation([0, 100]),

          // Right panel: CollectionView preview
          VGroup([
            Label({ text: 'Preview', width: 600 }),
            CollectionView({ id: 'collectionView' })
              .dataSource(this.dataSource)
              .scale([0.4, 0.4])
              .translation([0, 50])
          ])
            .translation([450, 100])
        ])
          .itemSpacing(20),

        // Generated code display
        ...(this.showGeneratedCode && this.generatedCode ? [
          VGroup([
            Label({ text: 'Generated Code:', width: 1200 }),
            TextEditBox({
              text: this.generatedCode,
              width: 1200,
              height: 300
            })
              .canReceiveFocus(false)
          ])
            .itemSpacing(10)
            .translation([0, 600])
        ] : [])
      ])
        .itemSpacing(15)
    ];
  }

  private initializeStyleKeys(): void {
    try {
      // Accessing private styles property for rig/debugging purposes
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const styles = (this.appConfig as any).styles as IStyleDictionary;
      if (styles) {
        this.availableRowStyleKeys = Object.keys(styles).filter(key => key.startsWith('rows.'));
        this.availableCellStyleKeys = Object.keys(styles).filter(key => key.startsWith('cells.'));
        console.info(`Found ${this.availableRowStyleKeys.length} row styles and ${this.availableCellStyleKeys.length} cell styles`);
      }
    } catch (error) {
      console.warn('Failed to enumerate style keys:', error);
      this.availableRowStyleKeys = [];
      this.availableCellStyleKeys = [];
    }
  }

  private buildFormEditor(): ViewStruct<ViewState> {
    const rowStyleItems: IComboBoxItem[] = [
      { label: '(none)', value: '' },
      ...this.availableRowStyleKeys.map(key => ({ label: key, value: key }))
    ];

    const selectedStyleIndex = this.editingRowSettingsKey
      // hs:disable-next-line HS-1054
      ? rowStyleItems.findIndex(item => item.value === this.editingRowSettingsKey)
      : 0;

    return VGroup([
      Label({ text: 'Row Editor', width: 400 }),

      HGroup([
        Label({ text: 'ID:', width: 150 }),
        TextInput({
          text: this.editingRowIdValue,
          width: 250,
          placeholderText: 'Row ID (required)'
        })
          .onTextChange((event) => {
            this.editingRowIdValue = event.text;
          })
      ]).itemSpacing(10),

      HGroup([
        Label({ text: 'Settings Key:', width: 150 }),
        ComboBox({
          items: rowStyleItems,
          selectedIndex: selectedStyleIndex >= 0 ? selectedStyleIndex : 0,
          width: 250,
          height: 50,
          placeholder: 'Select row style'
        })
          .onSelectionChange((event) => {
            const selectedItem = rowStyleItems[event.index];
            if (selectedItem) {
              this.editingRowSettingsKey = String(selectedItem.value || '');
            } else {
              this.editingRowSettingsKey = '';
            }
          })
      ]).itemSpacing(10),

      HGroup([
        Label({ text: 'Tab Group:', width: 150 }),
        TextInput({
          text: this.editingRowTabGroupName,
          width: 250,
          placeholderText: 'tabGroupName'
        })
          .onTextChange((event) => {
            this.editingRowTabGroupName = event.text;
          })
      ]).itemSpacing(10),

      HGroup([
        Label({ text: 'Section Name:', width: 150 }),
        TextInput({
          text: this.editingRowSectionName,
          width: 250,
          placeholderText: 'sectionName'
        })
          .onTextChange((event) => {
            this.editingRowSectionName = event.text;
          })
      ]).itemSpacing(10),

      HGroup([
        Label({ text: 'Select Triggers:', width: 150 }),
        TextInput({
          text: this.editingRowSelectTriggers,
          width: 250,
          placeholderText: 'Comma-separated (e.g., ds://selectTabItem:mainTabs)'
        })
          .onTextChange((event) => {
            this.editingRowSelectTriggers = event.text;
          })
      ]).itemSpacing(10),

      Label({ text: 'Items (JSON array):', width: 400 }),
      TextEditBox({
        id: 'itemsEditBox',
        text: this.editingRowItemsJson,
        width: 400,
        height: 100,
        hintText: '[{"id": "item1", "title": "Item 1", ...}]'
      }),

      Label({ text: 'Settings Overrides (JSON, optional):', width: 400 }),
      TextEditBox({
        id: 'overridesEditBox',
        text: this.editingRowSettingsOverridesJson,
        width: 400,
        height: 100,
        hintText: '{"height": 500, "spacing": 20, ...}'
      }),

      Button({ text: 'Save Row', width: 200, isActive: this.editingRowIdValue.length > 0 })
        .onClick(() => this.saveCurrentRow()),

      Button({ text: 'Clear Editor', width: 200 })
        .onClick(() => this.clearEditor())
    ])
      .itemSpacing(10);
  }

  private buildJsonEditor(): ViewStruct<ViewState> {
    return VGroup([
      Label({ text: 'JSON Editor', width: 400 }),
      Label({ text: 'Paste JSON array of rows:', width: 400 }),
      TextEditBox({
        text: this.jsonEditorContent,
        width: 400,
        height: 400,
        hintText: '[{"id": "row1", "settingsKey": "rows.regular", "items": [...]}, ...]'
      }),
      Button({ text: 'Import JSON', width: 200, isActive: this.jsonEditorContent.length > 0 })
        .onClick(() => this.importFromJson()),
      Button({ text: 'Export JSON', width: 200 })
        .onClick(() => this.exportToJson())
    ])
      .itemSpacing(10);
  }

  private addNewRow(): void {
    this.rowIdCounter++;
    const newRow: ICollectionViewDataSourceRow = {
      id: `row-${this.rowIdCounter}`,
      settingsKey: this.availableRowStyleKeys.length > 0 ? this.availableRowStyleKeys[0] : undefined,
      items: [
        {
          id: `item-${this.rowIdCounter}-1`,
          title: `Item 1`,
          imageUrl: 'https://via.assets.so/movie.png?id=1&q=95&w=360&h=360'
        } as IIdentifiable & { title: string; imageUrl: string }
      ],
      data: { label: `Row ${this.rowIdCounter}` }
    };

    this.rows = [...this.rows, newRow];
    this.selectedRowIndex = this.rows.length - 1;
    this.loadRowIntoEditor(newRow);
    this.updateDataSource();
  }

  private removeSelectedRow(): void {
    if (this.selectedRowIndex == null) return;

    const newRows = [...this.rows];
    newRows.splice(this.selectedRowIndex, 1);
    this.rows = newRows;
    this.selectedRowIndex = undefined;
    this.clearEditor();
    this.updateDataSource();
  }

  private loadRowIntoEditor(row: ICollectionViewDataSourceRow): void {
    this.editingRowIdValue = row.id;
    this.editingRowSettingsKey = row.settingsKey || '';
    this.editingRowTabGroupName = row.tabGroupName || '';
    this.editingRowSectionName = row.sectionName || '';
    const selectTriggers: unknown[] = row.selectTriggers ?? [];
    this.editingRowSelectTriggers = selectTriggers.join(', ');
    this.editingRowItemsJson = JSON.stringify(row.items || [], null);
    this.editingRowSettingsOverridesJson = row.settingsOverrides
      ? JSON.stringify(row.settingsOverrides)
      : '';
  }

  private saveCurrentRow(): void {
    if (!this.editingRowIdValue) return;

    // Read current text from TextEditBox views if they exist
    // Note: TextEditBox doesn't automatically sync text back to state,
    // so we read from the view's current state when saving
    const itemsEditBox = this.getSubView('itemsEditBox');
    const overridesEditBox = this.getSubView('overridesEditBox');

    let itemsJson = this.editingRowItemsJson;
    let overridesJson = this.editingRowSettingsOverridesJson;

    if (itemsEditBox) {
      // Accessing text property from TextEditBox view for rig/debugging purposes
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const viewText = (itemsEditBox as any).text;
      if (viewText != null) {
        itemsJson = viewText;
      }
    }
    if (overridesEditBox) {
      // Accessing text property from TextEditBox view for rig/debugging purposes
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const viewText = (overridesEditBox as any).text;
      if (viewText != null) {
        overridesJson = viewText;
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let items: any[] = [];
    try {
      if (itemsJson.trim()) {
        items = JSON.parse(itemsJson);
      }
    } catch (error) {
      console.warn('Failed to parse items JSON:', error);
      return;
    }

    let settingsOverrides: Partial<ICollectionViewRowSettings> | undefined = undefined;
    try {
      if (overridesJson.trim()) {
        settingsOverrides = JSON.parse(overridesJson);
      }
    } catch (error) {
      console.warn('Failed to parse settings overrides JSON:', error);
      return;
    }

    const selectTriggers = this.editingRowSelectTriggers
      .split(',')
      .map(s => s.trim())
      .filter(s => s.length > 0);

    const updatedRow: ICollectionViewDataSourceRow = {
      id: this.editingRowIdValue,
      settingsKey: this.editingRowSettingsKey || undefined,
      tabGroupName: this.editingRowTabGroupName || undefined,
      sectionName: this.editingRowSectionName || undefined,
      selectTriggers: selectTriggers.length > 0 ? selectTriggers : undefined,
      items: items,
      settingsOverrides: settingsOverrides,
      data: { label: this.editingRowIdValue }
    };

    if (this.selectedRowIndex != null) {
      const newRows = [...this.rows];
      newRows[this.selectedRowIndex] = updatedRow;
      this.rows = newRows;
    } else {
      this.rows = [...this.rows, updatedRow];
      this.selectedRowIndex = this.rows.length - 1;
    }

    this.updateDataSource();
  }

  private clearEditor(): void {
    this.editingRowIdValue = '';
    this.editingRowSettingsKey = '';
    this.editingRowTabGroupName = '';
    this.editingRowSectionName = '';
    this.editingRowSelectTriggers = '';
    this.editingRowItemsJson = '';
    this.editingRowSettingsOverridesJson = '';
    this.selectedRowIndex = undefined;
  }

  private updateDataSource(): void {
    // Resolve styles for each row
    const resolvedRows = this.rows.map(row => {
      const rowCopy = { ...row };
      this.appConfig.resolveRowStyle(rowCopy);
      return rowCopy;
    });

    this.dataSource = new CollectionViewDataSource(resolvedRows);
  }

  private importFromJson(): void {
    try {
      const parsed = JSON.parse(this.jsonEditorContent);
      if (Array.isArray(parsed)) {
        this.rows = parsed;
        this.selectedRowIndex = undefined;
        this.updateDataSource();
        console.info(`Imported ${parsed.length} rows from JSON`);
      } else {
        console.warn('JSON must be an array of rows');
      }
    } catch (error) {
      console.error('Failed to parse JSON:', error);
    }
  }

  private exportToJson(): void {
    this.jsonEditorContent = JSON.stringify(this.rows);
  }

  private generateCode(): void {

    const code = `// Generated CollectionView rows
export const testRows: ICollectionViewDataSourceRow[] = ${JSON.stringify(this.rows)};

// Usage example:
// const dataSource = new CollectionViewDataSource(testRows);
// collectionView.dataSource = dataSource;
`;
    this.generatedCode = code;
    this.showGeneratedCode = true;
    console.info('Code generated. Use "Show Code" button to view.');
  }
}
