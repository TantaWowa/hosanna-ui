// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FragmentComputedEditorViewStruct, FragmentComputedEditor } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentComputedEditor-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { FragmentComputedEditorState } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentComputedEditor-generated-struct';
export { FragmentComputedEditorViewStruct, FragmentComputedEditor };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { AppConfig, ComputedFunctionName, ComputedValue, IComputedVariable } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IComboBoxItem, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { GroupFocusEntryStrategy } from '@hs-src/hosanna-ui/views/groups/GroupFocusEntryStrategy';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { FragmentView } from '@hs-src/hosanna-ui/views/controls/FragmentView';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { TextInput, TextInputEvent, TextInputType } from '@hs-src/hosanna-ui/views/controls/TextInput';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SGHorizontalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { evaluateFragmentComputed } from '@hs-src/hosanna-ui/lib/FragmentComputed';
import {
  cloneComputedRigFixture,
  createDefaultComputedVariable,
  getComputedPropertyBindings,
  IComputedPropertyBinding,
  IComputedRigFixture,
  setComputedPropertyBinding,
} from './ViewFragmentComputedFixtures';

const ROW_HEIGHT = 38;
const SMALL_FONT = 'pkg:/assets/fonts/Poppins-Regular.ttf, 14';
const CONTROL_HEIGHT = 30;
const PANEL_WIDTH = 1710;
const COMPUTED_SCROLLER_HEIGHT = 174;
const BINDING_SCROLLER_HEIGHT = 136;

@view('FragmentComputedEditor')
export class FragmentComputedEditorView extends BaseView<FragmentComputedEditorState> {
  @state fixture?: IComputedRigFixture;
  @state fixtures?: IComputedRigFixture[];
  @state fixtureIndex = 0;
  @state isSelected = false;

  @state private fragmentWidth = 640;
  @state private fragmentHeight = 260;
  @state private priority = 3;
  @state private styleVersion = 0;
  @state private computedStyleKey = '';
  @state private exportText = '';
  @state private fragmentFocused = false;

  private editableFixture?: IComputedRigFixture;
  private currentFragmentJson = '';

  protected override getViews(): ViewStruct<ViewState>[] {
    this.ensureEditableFixture();
    return [
      VGroup([
        Group([
          FragmentView({
            id: 'computedRigFragmentPreview',
            fragmentStyleKey: this.computedStyleKey,
            itemContent: this.getPreviewData(),
            width: this.fragmentWidth,
            height: this.fragmentHeight,
            viewStatus: this.fragmentFocused ? ViewStatus.Focused : ViewStatus.Normal,
          }),
          this.summaryPanel().translation([980, 0]),
        ]).width(1760).height(370),
        Group([
          Rectangle({ width: 1760, height: 500, color: '#10172a', opacity: this.isSelected ? 0.94 : 0.55 }),
          VGroup([
            HGroup([
              this.fixtureCombo(),
              Label({ text: 'W', width: 22, height: CONTROL_HEIGHT, fontKey: SMALL_FONT, color: '#b9c6e8' }),
              this.numberInput('computedFragmentWidth', this.fragmentWidth, 78, (value) => this.setFragmentSize(value, this.fragmentHeight)),
              Label({ text: 'H', width: 22, height: CONTROL_HEIGHT, fontKey: SMALL_FONT, color: '#b9c6e8' }),
              this.numberInput('computedFragmentHeight', this.fragmentHeight, 78, (value) => this.setFragmentSize(this.fragmentWidth, value)),
              Label({ text: 'Priority', width: 58, height: CONTROL_HEIGHT, fontKey: SMALL_FONT, color: '#b9c6e8' }),
              this.numberInput('computedPriority', this.priority, 60, (value) => this.setPriority(value)),
              this.rigButton(this.fragmentFocused ? 'Focus On' : 'Focus Off', () => this.toggleFocus()),
              this.rigButton('Export', () => this.exportFixture()),
            ]).itemSpacing(8).focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
            this.computedHeader(),
            this.computedScroller(),
            this.addComputedRow(),
            this.bindingHeader(),
            this.bindingScroller(),
            Label({
              id: `computedRigJson${this.fixtureIndex}`,
              text: this.exportText ? this.exportText.slice(0, 900) : '',
              width: PANEL_WIDTH,
              height: 52,
              fontKey: SMALL_FONT,
              color: '#ffffff',
              wrap: true,
            }),
          ]).translation([24, 18]).width(PANEL_WIDTH).itemSpacing(8),
        ]),
      ])
        .width(1760)
        .height(900)
        .hidden(!this.isSelected),
    ];
  }

  private summaryPanel(): ViewStruct<ViewState> {
    return Group([
      Rectangle({ width: 720, height: 330, color: '#17202a', opacity: 0.86 }),
      VGroup([
        Label({ text: 'Resolved Values', width: 680, height: 26, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff' }),
        Label({
          text: this.formatComputedSummary(),
          width: 680,
          height: 286,
          fontKey: SMALL_FONT,
          color: '#dce7ff',
          wrap: true,
        }),
      ]).translation([20, 18]).itemSpacing(6),
    ]).width(720).height(330);
  }

  private fixtureCombo(): ViewStruct<ViewState> {
    return ComboBox({
      id: 'computedFixtureComboBox',
      selectedIndex: this.fixtureIndex,
      width: 360,
      height: CONTROL_HEIGHT,
      placeholder: 'Fixture',
      items: this.getFixtureItems(),
      styleKey: 'controls.ComboBox.default',
      isDropdownOpen: false,
      buttonTitleFontKey: SMALL_FONT,
      color: '#ffffff',
      backgroundColor: '#244064',
      horizPadding: { left: 8, right: 8 },
      maxVisibleItems: 8,
    }).onSelectionChange((event: ComboBoxEvent) => {
      this.selectFixture(event.index);
    });
  }

  private rigButton(text: string, onClick: () => void): ViewStruct<ViewState> {
    return Button({ text, width: 96, height: CONTROL_HEIGHT, titleFontKey: SMALL_FONT, horizontalAlignment: SGHorizontalAlignment.Center }).onClick(onClick);
  }

  private computedHeader(): ViewStruct<ViewState> {
    return HGroup([
      this.headerLabel('Name', 150),
      this.headerLabel('Fn', 130),
      this.headerLabel('Args', 620),
      this.headerLabel('Value', 170),
      this.headerLabel('', 190),
    ]).itemSpacing(6);
  }

  private bindingHeader(): ViewStruct<ViewState> {
    return HGroup([
      this.headerLabel('Section', 92),
      this.headerLabel('View', 150),
      this.headerLabel('Property', 120),
      this.headerLabel('Uses', 250),
      this.headerLabel('Resolved', 220),
    ]).itemSpacing(6);
  }

  private headerLabel(text: string, width: number): ViewStruct<ViewState> {
    return Label({ text, width, height: 22, fontKey: SMALL_FONT, color: '#b9c6e8' });
  }

  private computedScroller(): ViewStruct<ViewState> {
    return Group([
      ScrollView([
        VGroup(this.getComputedRows())
          .itemSpacing(6)
          .focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
      ])
        .id(`computedOnlyScroller${this.fixtureIndex}`)
        .width(PANEL_WIDTH)
        .height(COMPUTED_SCROLLER_HEIGHT)
        .viewportWidth(PANEL_WIDTH)
        .viewportHeight(COMPUTED_SCROLLER_HEIGHT)
        .animationDuration(120),
    ])
      .width(PANEL_WIDTH)
      .height(COMPUTED_SCROLLER_HEIGHT)
      .clippingRect([0, 0, PANEL_WIDTH, COMPUTED_SCROLLER_HEIGHT]);
  }

  private bindingScroller(): ViewStruct<ViewState> {
    return Group([
      ScrollView([
        VGroup(this.getBindingRows())
          .itemSpacing(6)
          .focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
      ])
        .id(`computedBindingScroller${this.fixtureIndex}`)
        .width(PANEL_WIDTH)
        .height(BINDING_SCROLLER_HEIGHT)
        .viewportWidth(PANEL_WIDTH)
        .viewportHeight(BINDING_SCROLLER_HEIGHT)
        .animationDuration(120),
    ])
      .width(PANEL_WIDTH)
      .height(BINDING_SCROLLER_HEIGHT)
      .clippingRect([0, 0, PANEL_WIDTH, BINDING_SCROLLER_HEIGHT]);
  }

  private getComputedRows(): ViewStruct<ViewState>[] {
    const computed = this.ensureComputed();
    const values = this.getComputedValues();
    const rows: ViewStruct<ViewState>[] = [];
    for (let i = 0; i < computed.length; i++) {
      rows.push(this.computedRow(computed[i], i, values[computed[i].name]));
    }
    return rows;
  }

  private computedRow(variable: IComputedVariable, index: number, value: ComputedValue | undefined): ViewStruct<ViewState> {
    return HGroup([
      this.textInput(`computedOnly${index}Name`, variable.name, 150, (text) => {
        variable.name = text;
        this.updateFragment();
      }),
      this.combo(`computedOnly${index}Fn`, this.computedFunctionItems(), this.itemIndex(this.computedFunctionItems(), variable.fn), 130, (selected) => {
        variable.fn = selected as ComputedFunctionName;
        variable.args = this.defaultArgsForComputedFunction(variable.fn as ComputedFunctionName);
        this.updateFragment();
      }),
      this.textInput(`computedOnly${index}Args`, this.formatComputedArgs(variable.args), 620, (text) => {
        variable.args = this.parseComputedArgs(text);
        this.updateFragment();
      }),
      Label({
        text: value === undefined ? 'unresolved' : String(value),
        width: 170,
        height: CONTROL_HEIGHT,
        fontKey: SMALL_FONT,
        color: value === undefined ? '#ffb4a8' : '#dfe7ff',
      }),
      HGroup([
        this.smallButton('^', () => this.moveComputed(index, -1)),
        this.smallButton('v', () => this.moveComputed(index, 1)),
        this.smallButton('Del', () => this.removeComputed(index)),
      ]).itemSpacing(4).focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
    ])
      .itemSpacing(6)
      .focusEntryStrategy(GroupFocusEntryStrategy.Nearest)
      .height(ROW_HEIGHT);
  }

  private getBindingRows(): ViewStruct<ViewState>[] {
    const bindings = getComputedPropertyBindings(this.getFixture().style);
    const values = this.getComputedValues();
    const rows: ViewStruct<ViewState>[] = [];
    for (let i = 0; i < bindings.length; i++) {
      rows.push(this.bindingRow(bindings[i], i, values));
    }
    return rows;
  }

  private bindingRow(binding: IComputedPropertyBinding, index: number, values: Record<string, ComputedValue | undefined>): ViewStruct<ViewState> {
    const resolved = values[this.refName(binding.value)];
    return HGroup([
      Label({ text: binding.section, width: 92, height: CONTROL_HEIGHT, fontKey: SMALL_FONT, color: '#dfe7ff' }),
      Label({ text: binding.viewId, width: 150, height: CONTROL_HEIGHT, fontKey: SMALL_FONT, color: '#dfe7ff' }),
      Label({ text: binding.property, width: 120, height: CONTROL_HEIGHT, fontKey: SMALL_FONT, color: '#dfe7ff' }),
      this.combo(`computedBinding${index}`, this.computedRefItems(), this.itemIndex(this.computedRefItems(), binding.value), 250, (selected) => {
        setComputedPropertyBinding(this.getFixture().style, binding, selected);
        this.updateFragment();
      }),
      Label({
        text: resolved === undefined ? 'unresolved' : String(resolved),
        width: 220,
        height: CONTROL_HEIGHT,
        fontKey: SMALL_FONT,
        color: resolved === undefined ? '#ffb4a8' : '#dfe7ff',
      }),
    ])
      .itemSpacing(6)
      .focusEntryStrategy(GroupFocusEntryStrategy.Nearest)
      .height(ROW_HEIGHT);
  }

  private addComputedRow(): ViewStruct<ViewState> {
    return HGroup([
      Button({ text: '+ computed', width: 120, height: CONTROL_HEIGHT, titleFontKey: SMALL_FONT, horizontalAlignment: SGHorizontalAlignment.Center })
        .onClick(() => this.addComputed()),
    ]).height(34).focusEntryStrategy(GroupFocusEntryStrategy.Nearest);
  }

  private combo(id: string, items: IComboBoxItem[], selectedIndex: number, width: number, onChange: (value: string) => void): ViewStruct<ViewState> {
    return ComboBox({
      id,
      selectedIndex,
      width,
      height: CONTROL_HEIGHT,
      items,
      styleKey: 'controls.ComboBox.default',
      isDropdownOpen: false,
      buttonTitleFontKey: SMALL_FONT,
      color: '#ffffff',
      backgroundColor: '#244064',
      horizPadding: { left: 8, right: 4 },
      maxVisibleItems: 8,
    }).onSelectionChange((event: ComboBoxEvent) => {
      const item = items[event.index];
      onChange(String(item?.value ?? ''));
    });
  }

  private numberInput(id: string, value: number, width: number, onChange: (value: number) => void): ViewStruct<ViewState> {
    return TextInput({
      id,
      text: String(value),
      width,
      height: CONTROL_HEIGHT,
      inputType: TextInputType.Number,
      titleFontKey: SMALL_FONT,
      color: '#ffffff',
      backgroundColor: '#1f2e48',
      horizPadding: { left: 8, right: 8 },
    }).onTextChange((event: TextInputEvent) => {
      if (!this.isCompleteNumberText(event.text)) return;
      onChange(parseFloat(event.text) || 0);
    });
  }

  private textInput(id: string, value: string, width: number, onChange: (value: string) => void): ViewStruct<ViewState> {
    return TextInput({
      id,
      text: value,
      width,
      height: CONTROL_HEIGHT,
      inputType: TextInputType.Text,
      titleFontKey: SMALL_FONT,
      color: '#ffffff',
      backgroundColor: '#1f2e48',
      horizPadding: { left: 8, right: 8 },
    }).onTextChange((event: TextInputEvent) => {
      onChange(event.text);
    });
  }

  private smallButton(text: string, onClick: () => void): ViewStruct<ViewState> {
    return Button({ text, width: text === 'Del' ? 58 : 40, height: CONTROL_HEIGHT, titleFontKey: SMALL_FONT, horizontalAlignment: SGHorizontalAlignment.Center }).onClick(onClick);
  }

  private computedFunctionItems(): IComboBoxItem[] {
    return this.toItems([
      ComputedFunctionName.Compare,
      ComputedFunctionName.Select,
      ComputedFunctionName.Clamp,
      ComputedFunctionName.Min,
      ComputedFunctionName.Max,
      ComputedFunctionName.Multiply,
      ComputedFunctionName.Add,
      ComputedFunctionName.Subtract,
      ComputedFunctionName.Divide,
    ]);
  }

  private computedRefItems(): IComboBoxItem[] {
    const computed = this.ensureComputed();
    const refs: string[] = [];
    for (let i = 0; i < computed.length; i++) {
      refs.push(`computed.${computed[i].name}`);
    }
    return this.toItems(refs);
  }

  private getFixtureItems(): IComboBoxItem[] {
    const fixtures = this.fixtures;
    if (fixtures && fixtures.length > 0) {
      return fixtures.map((fixture, index) => ({ label: fixture.name, value: `${index}` }));
    }
    return [{ label: this.fixture?.name ?? 'Fixture', value: '0' }];
  }

  private toItems(values: string[]): IComboBoxItem[] {
    return values.map((value) => ({ label: value || 'None', value }));
  }

  private itemIndex(items: IComboBoxItem[], value: string): number {
    const index = items.findIndex((item) => item.value === value);
    return Math.max(0, index);
  }

  private defaultArgsForComputedFunction(fn: ComputedFunctionName): ComputedValue[] {
    if (fn === ComputedFunctionName.Compare) return ['cell.width', 'gt', 400];
    if (fn === ComputedFunctionName.Select) return ['focus', true, false];
    if (fn === ComputedFunctionName.Clamp) return ['cell.width', 120, 600];
    if (fn === ComputedFunctionName.Subtract || fn === ComputedFunctionName.Divide) return ['cell.width', 2];
    return ['cell.width', 2];
  }

  private ensureEditableFixture(): void {
    const sourceFixture = this.getSourceFixture();
    if (!sourceFixture) return;
    if (!this.editableFixture || this.editableFixture.name !== sourceFixture.name) {
      this.editableFixture = cloneComputedRigFixture(sourceFixture);
      this.fragmentWidth = this.editableFixture.style.width;
      this.fragmentHeight = this.editableFixture.style.height;
      this.priority = this.numberValue(this.editableFixture.data.priority, 3);
      this.updateFragment();
    } else if (!this.computedStyleKey) {
      this.updateFragment();
    }
  }

  private getFixture(): IComputedRigFixture {
    if (!this.editableFixture) {
      this.editableFixture = cloneComputedRigFixture(this.getSourceFixture()!);
      this.fragmentWidth = this.editableFixture.style.width;
      this.fragmentHeight = this.editableFixture.style.height;
      this.priority = this.numberValue(this.editableFixture.data.priority, 3);
      this.updateFragment();
    }
    return this.editableFixture;
  }

  private getSourceFixture(): IComputedRigFixture | undefined {
    const fixtures = this.fixtures;
    if (fixtures && fixtures.length > 0) {
      const index = Math.max(0, Math.min(this.fixtureIndex, fixtures.length - 1));
      if (index !== this.fixtureIndex) {
        this.fixtureIndex = index;
      }
      return fixtures[index];
    }
    return this.fixture;
  }

  private selectFixture(index: number): void {
    this.fixtureIndex = Math.max(0, index);
    this.editableFixture = undefined;
    this.computedStyleKey = '';
    this.currentFragmentJson = '';
    this.exportText = '';
    this.ensureEditableFixture();
  }

  private setFragmentSize(width: number, height: number): void {
    this.fragmentWidth = Math.max(160, width);
    this.fragmentHeight = Math.max(120, height);
    const style = this.getFixture().style;
    style.width = this.fragmentWidth;
    style.height = this.fragmentHeight;
    this.updateFragment();
  }

  private setPriority(value: number): void {
    this.priority = Math.max(1, Math.min(5, Math.round(value)));
    this.getFixture().data.priority = this.priority;
    this.updateFragment();
  }

  private toggleFocus(): void {
    this.fragmentFocused = !this.fragmentFocused;
    this.updateFragment();
  }

  private exportFixture(): void {
    this.exportText = this.currentFragmentJson;
    console.info('[FragmentComputedEditor] Exported fragment JSON:', this.exportText);
    this.updateFragment();
  }

  private updateFragment(): void {
    if (!this.editableFixture) return;
    const nextVersion = this.styleVersion + 1;
    const key = `computedRig.${this.fixtureIndex}.${nextVersion}`;
    const fragmentJson = this.createFragmentJsonBlob();
    this.styleVersion = nextVersion;
    this.currentFragmentJson = JSON.stringify(fragmentJson);
    (this.appConfig as AppConfig).set(key, fragmentJson as unknown as Record<string, unknown>, false);
    (this.appConfig as AppConfig).resetCache();
    this.computedStyleKey = key;
  }

  private createFragmentJsonBlob(): Record<string, unknown> {
    const style = JSON.parse(JSON.stringify(this.editableFixture!.style)) as Record<string, unknown>;
    style.width = this.fragmentWidth;
    style.height = this.fragmentHeight;
    return style;
  }

  private ensureComputed(): IComputedVariable[] {
    const fixture = this.getFixture();
    const dataMap = fixture.style._dataMap;
    if (!dataMap) {
      fixture.style._dataMap = { view: {}, data: {}, fn: {}, computed: [] };
    } else if (!dataMap.computed) {
      dataMap.computed = [];
    }
    return fixture.style._dataMap!.computed!;
  }

  private addComputed(): void {
    const computed = this.ensureComputed();
    computed.push(createDefaultComputedVariable(computed.length));
    this.updateFragment();
  }

  private removeComputed(index: number): void {
    const computed = this.ensureComputed();
    if (computed.length === 0) return;
    computed.splice(index, 1);
    this.updateFragment();
  }

  private moveComputed(index: number, direction: number): void {
    const computed = this.ensureComputed();
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= computed.length) return;
    const current = computed[index];
    computed[index] = computed[nextIndex];
    computed[nextIndex] = current;
    this.updateFragment();
  }

  private getComputedValues(): Record<string, ComputedValue | undefined> {
    try {
      return evaluateFragmentComputed(this.getFixture().style._dataMap?.computed, this.getPreviewData(), undefined, {
        cellWidth: this.fragmentWidth,
        cellHeight: this.fragmentHeight,
        viewStatus: this.fragmentFocused ? ViewStatus.Focused : ViewStatus.Normal,
      });
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  private getPreviewData(): Record<string, unknown> {
    const data = { ...this.getFixture().data };
    data.priority = this.priority;
    return data;
  }

  private formatComputedSummary(): string {
    const values = this.getComputedValues();
    const computed = this.ensureComputed();
    const lines: string[] = [];
    lines.push(`cell.width = ${this.fragmentWidth}`);
    lines.push(`cell.height = ${this.fragmentHeight}`);
    lines.push(`focus = ${this.fragmentFocused ? 1 : 0}`);
    lines.push(`data.priority = ${this.priority}`);
    for (let i = 0; i < computed.length; i++) {
      const variable = computed[i];
      lines.push(`${variable.name} = ${String(values[variable.name])}`);
    }
    return lines.join('\n');
  }

  private formatComputedArgs(args: ComputedValue[]): string {
    return args.map((arg) => typeof arg === 'string' ? arg : String(arg)).join(', ');
  }

  private parseComputedArgs(text: string): ComputedValue[] {
    if (!text.trim()) return [];
    const parts = text.split(',');
    const args: ComputedValue[] = [];
    for (const part of parts) {
      const value = part.trim();
      if (value === 'true') {
        args.push(true);
      } else if (value === 'false') {
        args.push(false);
      } else if (this.isCompleteNumberText(value)) {
        args.push(parseFloat(value) || 0);
      } else {
        args.push(value);
      }
    }
    return args;
  }

  private refName(ref: string): string {
    return ref.startsWith('computed.') ? ref.slice('computed.'.length) : ref;
  }

  private isCompleteNumberText(text: string): boolean {
    return /^-?(\d+|\d+\.\d*|\.\d+)$/.test(text);
  }

  private numberValue(value: unknown, fallback: number): number {
    return typeof value === 'number' && !isNaN(value) ? value : fallback;
  }
}
