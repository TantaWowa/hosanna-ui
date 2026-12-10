// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FragmentConstraintEditorViewStruct, FragmentConstraintEditor } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentConstraintEditor-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { FragmentConstraintEditorState } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentConstraintEditor-generated-struct';
export { FragmentConstraintEditorViewStruct, FragmentConstraintEditor };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { AppConfig, ComputedFunctionName, ComputedValue, ConstraintAspectRatioSourceDimension, ConstraintEdge, ConstraintFunctionName, ConstraintProperty, IComputedVariable, IConstraintRule } from '@hs-src/hosanna-ui/views/lib/AppConfig';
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
import { cloneConstraintRigFixture, createDefaultConstraint, IConstraintRigFixture } from './ViewFragmentConstraintFixtures';
import { FragmentViewEditor } from './FragmentViewEditor';
import { createInlineConstraintExpression, parseConstraintArg, ParsedConstraintArg, ParsedConstraintOptions, splitConstraintArgs } from '@hs-src/hosanna-ui/views/lib/utils';
import { evaluateFragmentComputed } from '@hs-src/hosanna-ui/lib/FragmentComputed';

const RULE_ROW_HEIGHT = 38;
const SMALL_FONT = 'pkg:/assets/fonts/Poppins-Regular.ttf, 14';
const CONTROL_HEIGHT = 30;
const RULE_PANEL_WIDTH = 1710;
const RULE_SCROLLER_HEIGHT = 174;
const VIEW_EDITOR_WIDTH = 500;

type ConstraintArg = ParsedConstraintArg;
type FragmentViewStyle = Record<string, unknown>;
type ConstraintField = ConstraintProperty.X | ConstraintProperty.Y | ConstraintProperty.Width | ConstraintProperty.Height | 'translation';

interface EditableConstraintRule {
  rule: IConstraintRule;
  inlineBinding?: InlineConstraintBinding;
}

interface InlineConstraintBinding {
  viewStyle: FragmentViewStyle;
  field: ConstraintField;
  translationIndex?: 0 | 1;
  rule: IConstraintRule;
}

@view('FragmentConstraintEditor')
export class FragmentConstraintEditorView extends BaseView<FragmentConstraintEditorState> {
  @state fixture?: IConstraintRigFixture;
  @state fixtures?: IConstraintRigFixture[];
  @state fixtureIndex = 0;
  @state isSelected = false;

  @state private fragmentWidth = 820;
  @state private fragmentHeight = 300;
  @state private styleVersion = 0;
  @state private constraintStyleKey = '';
  @state private currentFragmentJson = '';
  @state private exportText = '';
  @state private fragmentFocused = false;

  private editableFixture?: IConstraintRigFixture;

  protected override getViews(): ViewStruct<ViewState>[] {
    this.ensureEditableFixture();
    const fixture = this.getFixture();
    // Do not bind a fixed structural height when auto-height is driven by contentHeightAnchorViewId:
    // reconciliation would keep resetting FragmentView height (often 0 from the fixture), undoing the solved size.
    const useAutoFragmentHeight = Boolean(fixture.style.contentHeightAnchorViewId);

    return [
      VGroup([
        Group([
          FragmentView({
            id: 'constraintRigFragmentPreview',
            fragmentStyleKey: this.constraintStyleKey,
            itemContent: fixture.data,
            width: this.fragmentWidth,
            ...(useAutoFragmentHeight ? {} : { height: this.fragmentHeight }),
            viewStatus: this.fragmentFocused ? ViewStatus.Focused : ViewStatus.Normal,
          }),
          Group([
            Rectangle({ width: VIEW_EDITOR_WIDTH, height: 370, color: '#10172a', opacity: 0.78 }),
            this.fragmentViewEditor(),
          ]).translation([1230, 0]).width(VIEW_EDITOR_WIDTH).height(370),
        ]).width(1760).height(455),
        Group([
          Rectangle({ width: 1760, height: 420, color: '#10172a', opacity: this.isSelected ? 0.94 : 0.55 }),
          VGroup([
            HGroup([
              this.fixtureCombo(),
              Label({ text: 'W', width: 22, height: CONTROL_HEIGHT, fontKey: SMALL_FONT, color: '#b9c6e8' }),
              this.numberInput('fragmentWidth', this.fragmentWidth, 78, (value) => this.setFragmentSize(value, this.fragmentHeight)),
              Label({ text: 'H', width: 22, height: CONTROL_HEIGHT, fontKey: SMALL_FONT, color: '#b9c6e8' }),
              this.numberInput('fragmentHeight', this.fragmentHeight, 78, (value) => this.setFragmentSize(this.fragmentWidth, value)),
              this.rigButton(this.fragmentFocused ? 'Focus On' : 'Focus Off', () => this.toggleFocus()),
              this.rigButton('Export', () => this.exportFixture()),
            ]).itemSpacing(8).focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
            this.contentHeightAnchorRow(),
            this.computedHeader(),
            this.computedScroller(),
            this.addComputedRow(),
            this.ruleHeader(),
            this.ruleScroller(),
            this.addRuleRow(),
            Label({
              id: `constraintRigJson${this.fixtureIndex}`,
              text: this.exportText ? this.exportText.slice(0, 900) : '',
              width: RULE_PANEL_WIDTH,
              height: 58,
              fontKey: SMALL_FONT,
              color: '#ffffff',
              wrap: true,
            }),
          ]).translation([24, 18]).width(RULE_PANEL_WIDTH).itemSpacing(8),
        ]),
      ])
        .width(1760)
        .height(900)
        .hidden(!this.isSelected),
    ];
  }

  private fixtureCombo(): ViewStruct<ViewState> {
    return ComboBox({
      id: 'constraintFixtureComboBox',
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

  private heightAnchorComboItems(): IComboBoxItem[] {
    return [{ label: '(none — fixed H)', value: '' }, ...this.toItems(this.getViewIds())];
  }

  private contentHeightAnchorRow(): ViewStruct<ViewState> {
    const style = this.getFixture().style;
    const current = style.contentHeightAnchorViewId ?? '';
    return HGroup([
      Label({
        text: 'Cell height anchor',
        width: 168,
        height: CONTROL_HEIGHT,
        fontKey: SMALL_FONT,
        color: '#b9c6e8',
      }),
      ComboBox({
        id: `fragmentContentHeightAnchor${this.fixtureIndex}`,
        selectedIndex: this.itemIndex(this.heightAnchorComboItems(), current),
        width: 280,
        height: CONTROL_HEIGHT,
        placeholder: 'view id',
        items: this.heightAnchorComboItems(),
        styleKey: 'controls.ComboBox.default',
        isDropdownOpen: false,
        buttonTitleFontKey: SMALL_FONT,
        color: '#ffffff',
        backgroundColor: '#244064',
        horizPadding: { left: 8, right: 8 },
        maxVisibleItems: 12,
      }).onSelectionChange((event: ComboBoxEvent) => {
        const item = this.heightAnchorComboItems()[event.index];
        const v = String(item?.value ?? '');
        if (v) {
          style.contentHeightAnchorViewId = v;
        } else {
          delete style.contentHeightAnchorViewId;
        }
        this.updateFragment();
      }),
    ])
      .itemSpacing(8)
      .focusEntryStrategy(GroupFocusEntryStrategy.Nearest);
  }

  private ruleHeader(): ViewStruct<ViewState> {
    return HGroup([
      this.headerLabel('View', 150),
      this.headerLabel('Prop', 92),
      this.headerLabel('Fn', 130),
      this.headerLabel('Args', 560),
      this.headerLabel('Pri / Min / Max', 210),
      this.headerLabel('', 190),
    ]).itemSpacing(6);
  }

  private computedHeader(): ViewStruct<ViewState> {
    return HGroup([
      this.headerLabel('Computed', 150),
      this.headerLabel('Fn', 130),
      this.headerLabel('Args', 560),
      this.headerLabel('Value', 170),
      this.headerLabel('', 190),
    ]).itemSpacing(6);
  }

  private headerLabel(text: string, width: number): ViewStruct<ViewState> {
    return Label({ text, width, height: 22, fontKey: SMALL_FONT, color: '#b9c6e8' });
  }

  private getRuleRows(): ViewStruct<ViewState>[] {
    const constraints = this.getEditableConstraintRules();
    const rows: ViewStruct<ViewState>[] = [];
    for (let i = 0; i < constraints.length; i++) {
      rows.push(this.ruleRow(constraints[i], i));
    }
    return rows;
  }

  private ruleScroller(): ViewStruct<ViewState> {
    return Group([
      ScrollView([
        VGroup(this.getRuleRows())
          .itemSpacing(6)
          .focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
      ])
        .id(`constraintRuleScroller${this.fixtureIndex}`)
        .width(RULE_PANEL_WIDTH)
        .height(RULE_SCROLLER_HEIGHT)
        .viewportWidth(RULE_PANEL_WIDTH)
        .viewportHeight(RULE_SCROLLER_HEIGHT)
        .animationDuration(120),
    ])
      .width(RULE_PANEL_WIDTH)
      .height(RULE_SCROLLER_HEIGHT)
      .clippingRect([0, 0, RULE_PANEL_WIDTH, RULE_SCROLLER_HEIGHT]);
  }

  private computedScroller(): ViewStruct<ViewState> {
    return Group([
      ScrollView([
        VGroup(this.getComputedRows())
          .itemSpacing(6)
          .focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
      ])
        .id(`computedScroller${this.fixtureIndex}`)
        .width(RULE_PANEL_WIDTH)
        .height(84)
        .viewportWidth(RULE_PANEL_WIDTH)
        .viewportHeight(84)
        .animationDuration(120),
    ])
      .width(RULE_PANEL_WIDTH)
      .height(84)
      .clippingRect([0, 0, RULE_PANEL_WIDTH, 84]);
  }

  private getComputedRows(): ViewStruct<ViewState>[] {
    const computed = this.ensureComputed();
    const rows: ViewStruct<ViewState>[] = [];
    const values = this.getComputedValues();
    for (let i = 0; i < computed.length; i++) {
      rows.push(this.computedRow(computed[i], i, values[computed[i].name]));
    }
    return rows;
  }

  private computedRow(variable: IComputedVariable, index: number, value: ComputedValue | undefined): ViewStruct<ViewState> {
    return HGroup([
      this.textInput(`computed${index}Name`, variable.name, 150, (text) => {
        variable.name = text;
        this.updateFragment();
      }),
      this.combo(`computed${index}Fn`, this.computedFunctionItems(), this.itemIndex(this.computedFunctionItems(), variable.fn), 130, (selected) => {
        variable.fn = selected as ComputedFunctionName;
        variable.args = this.defaultArgsForComputedFunction(variable.fn as ComputedFunctionName);
        this.updateFragment();
      }),
      this.textInput(`computed${index}Args`, this.formatComputedArgs(variable.args), 560, (text) => {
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
      .height(RULE_ROW_HEIGHT);
  }

  private ruleRow(editableRule: EditableConstraintRule, index: number): ViewStruct<ViewState> {
    const rule = editableRule.rule;
    return HGroup([
      this.combo(`rule${index}View`, this.viewItems(), this.itemIndex(this.viewItems(), rule.viewId), 150, (selected) => {
        rule.viewId = selected;
        this.updateRule(editableRule);
      }),
      this.combo(`rule${index}Prop`, this.propertyItems(), this.itemIndex(this.propertyItems(), rule.property), 92, (selected) => {
        rule.property = selected as ConstraintProperty;
        this.updateRule(editableRule);
      }),
      this.combo(`rule${index}Fn`, this.functionItems(), this.itemIndex(this.functionItems(), rule.fn), 130, (selected) => {
        const selectedFunction = selected as ConstraintFunctionName;
        rule.fn = selectedFunction;
        rule.args = this.defaultArgsForFunction(selectedFunction);
        this.updateRule(editableRule);
      }),
      HGroup(this.argControls(editableRule, index)).itemSpacing(4).focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
      HGroup(this.optionControls(editableRule, index)).itemSpacing(4).focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
      HGroup([
        this.smallButton('^', () => this.moveConstraint(index, -1)),
        this.smallButton('v', () => this.moveConstraint(index, 1)),
        this.smallButton('Del', () => this.removeConstraint(index)),
      ]).itemSpacing(4).focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
    ])
      .itemSpacing(6)
      .focusEntryStrategy(GroupFocusEntryStrategy.Nearest)
      .height(RULE_ROW_HEIGHT);
  }

  private argControls(editableRule: EditableConstraintRule, ruleIndex: number): ViewStruct<ViewState>[] {
    const rule = editableRule.rule;
    const controls: ViewStruct<ViewState>[] = [];
    for (let i = 0; i < rule.args.length; i++) {
      const arg = rule.args[i];
      const ruleFunction = rule.fn as ConstraintFunctionName;
      if (this.isEdgeArg(ruleFunction, i)) {
        controls.push(this.combo(`rule${ruleIndex}Arg${i}`, this.edgeItems(), this.itemIndex(this.edgeItems(), String(arg)), 104, (selected) => {
          rule.args[i] = selected;
          this.updateRule(editableRule);
        }));
      } else if (this.isAspectRatioSourceArg(ruleFunction, i)) {
        controls.push(this.combo(`rule${ruleIndex}Arg${i}`, this.aspectRatioSourceItems(), this.itemIndex(this.aspectRatioSourceItems(), String(arg)), 122, (selected) => {
          rule.args[i] = selected;
          this.updateRule(editableRule);
        }));
      } else if (typeof arg === 'number') {
        controls.push(this.numberInput(`rule${ruleIndex}Arg${i}`, arg, 66, (value) => {
          rule.args[i] = value;
          this.updateRule(editableRule);
        }));
      } else {
        controls.push(this.combo(`rule${ruleIndex}Arg${i}`, this.referenceItems(), this.itemIndex(this.referenceItems(), String(arg)), 138, (selected) => {
          rule.args[i] = selected;
          this.updateRule(editableRule);
        }));
      }
    }
    return controls;
  }

  private optionControls(editableRule: EditableConstraintRule, ruleIndex: number): ViewStruct<ViewState>[] {
    const rule = editableRule.rule;
    return [
      this.optionalNumberInput(`rule${ruleIndex}Priority`, rule.options?.priority, 66, (value) => {
        this.setConstraintOption(rule, 'priority', value);
        this.updateRule(editableRule);
      }),
      this.optionalNumberInput(`rule${ruleIndex}Min`, rule.options?.min, 66, (value) => {
        this.setConstraintOption(rule, 'min', value);
        this.updateRule(editableRule);
      }),
      this.optionalNumberInput(`rule${ruleIndex}Max`, rule.options?.max, 66, (value) => {
        this.setConstraintOption(rule, 'max', value);
        this.updateRule(editableRule);
      }),
    ];
  }

  private addRuleRow(): ViewStruct<ViewState> {
    return HGroup([
      Button({ text: '+', width: 46, height: CONTROL_HEIGHT, titleFontKey: SMALL_FONT, horizontalAlignment: SGHorizontalAlignment.Center })
        .onClick(() => this.addConstraint()),
    ]).height(34).focusEntryStrategy(GroupFocusEntryStrategy.Nearest);
  }

  private combo(id: string, items: IComboBoxItem[], selectedIndex: number, width: number, onChange: (value: string) => void, height = CONTROL_HEIGHT): ViewStruct<ViewState> {
    return ComboBox({
      id,
      selectedIndex,
      width,
      height,
      items,
      styleKey: 'controls.ComboBox.default',
      isDropdownOpen: false,
      buttonTitleFontKey: SMALL_FONT,
      color: '#ffffff',
      backgroundColor: '#244064',
      horizPadding: { left: 8, right: 4 },
      maxVisibleItems: 6,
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

  private optionalNumberInput(id: string, value: number | undefined, width: number, onChange: (value: number | undefined) => void): ViewStruct<ViewState> {
    return TextInput({
      id,
      text: value === undefined ? '' : String(value),
      width,
      height: CONTROL_HEIGHT,
      inputType: TextInputType.Text,
      titleFontKey: SMALL_FONT,
      color: '#ffffff',
      backgroundColor: '#1f2e48',
      horizPadding: { left: 8, right: 8 },
    }).onTextChange((event: TextInputEvent) => {
      if (event.text.trim() === '') {
        onChange(undefined);
        return;
      }
      if (!this.isCompleteNumberText(event.text)) return;
      onChange(parseFloat(event.text) || 0);
    });
  }

  private isCompleteNumberText(text: string): boolean {
    return /^-?(\d+|\d+\.\d*|\.\d+)$/.test(text);
  }

  private smallButton(text: string, onClick: () => void): ViewStruct<ViewState> {
    return Button({ text, width: text === 'Del' ? 58 : 40, height: CONTROL_HEIGHT, titleFontKey: SMALL_FONT, horizontalAlignment: SGHorizontalAlignment.Center }).onClick(onClick);
  }

  private fragmentViewEditor(): ViewStruct<ViewState> {
    return Group([
      FragmentViewEditor({
        id: `fragmentViewEditor${this.fixtureIndex}`,
        fixture: this.getFixture(),
        onChange: () => this.updateFragment(),
      }),
    ]).width(VIEW_EDITOR_WIDTH).height(390);
  }

  private viewItems(): IComboBoxItem[] {
    return this.toItems(this.getViewIds());
  }

  private propertyItems(): IComboBoxItem[] {
    return this.toItems([ConstraintProperty.X, ConstraintProperty.Y, ConstraintProperty.Width, ConstraintProperty.Height]);
  }

  private functionItems(): IComboBoxItem[] {
    return this.toItems([
      ConstraintFunctionName.Pin,
      ConstraintFunctionName.FillX,
      ConstraintFunctionName.FillY,
      ConstraintFunctionName.Inset,
      ConstraintFunctionName.AspectRatio,
      ConstraintFunctionName.MatchSize,
      ConstraintFunctionName.MatchFrame,
    ]);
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

  private edgeItems(): IComboBoxItem[] {
    return this.toItems([
      ConstraintEdge.Left,
      ConstraintEdge.Right,
      ConstraintEdge.Top,
      ConstraintEdge.Bottom,
      ConstraintEdge.CenterX,
      ConstraintEdge.CenterY,
    ]);
  }

  private aspectRatioSourceItems(): IComboBoxItem[] {
    return [
      { label: 'None', value: '' },
      { label: ConstraintAspectRatioSourceDimension.Width, value: ConstraintAspectRatioSourceDimension.Width },
      { label: ConstraintAspectRatioSourceDimension.Height, value: ConstraintAspectRatioSourceDimension.Height },
    ];
  }

  private referenceItems(): IComboBoxItem[] {
    const refs = ['cell'];
    const viewIds = this.getViewIds();
    for (const viewId of viewIds) {
      refs.push(viewId);
    }
    return [{ label: 'None', value: '' }, ...this.toItems(refs)];
  }

  private getViewIds(): string[] {
    const baseViews = this.getFixture().style.views?.base;
    const ids: string[] = [];
    if (Array.isArray(baseViews)) {
      for (const view of baseViews) {
        const id = (view as { id?: string }).id;
        if (id) ids.push(id);
      }
    }
    return ids;
  }

  private getFixtureItems(): IComboBoxItem[] {
    const fixtures = this.fixtures;
    if (fixtures && fixtures.length > 0) {
      return fixtures.map((fixture, index) => ({
        label: fixture.name,
        value: `${index}`,
      }));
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

  private isEdgeArg(fn: ConstraintFunctionName, argIndex: number): boolean {
    if (fn === ConstraintFunctionName.Pin) return argIndex === 1 || argIndex === 2;
    if (fn === ConstraintFunctionName.FillX || fn === ConstraintFunctionName.FillY) return argIndex === 1 || argIndex === 3;
    return false;
  }

  private isAspectRatioSourceArg(fn: ConstraintFunctionName, argIndex: number): boolean {
    return fn === ConstraintFunctionName.AspectRatio && argIndex === 1;
  }

  private defaultArgsForFunction(fn: ConstraintFunctionName): Array<number | string> {
    if (fn === ConstraintFunctionName.FillX) return ['cell', 'left', 'cell', 'right', 0, 0];
    if (fn === ConstraintFunctionName.FillY) return ['cell', 'top', 'cell', 'bottom', 0, 0];
    if (fn === ConstraintFunctionName.Inset) return ['cell', 0, 0, 0, 0];
    if (fn === ConstraintFunctionName.AspectRatio) return [1.7777777778, ''];
    if (fn === ConstraintFunctionName.MatchSize) return ['cell'];
    if (fn === ConstraintFunctionName.MatchFrame) return ['cell', 0, 0, 0, 0];
    return ['cell', 'left', 'left', 0];
  }

  private defaultArgsForComputedFunction(fn: ComputedFunctionName): ComputedValue[] {
    if (fn === ComputedFunctionName.Compare) return ['cell.width', 'gt', 600];
    if (fn === ComputedFunctionName.Select) return ['focus', 1, 0];
    if (fn === ComputedFunctionName.Clamp) return ['cell.width', 240, 720];
    if (fn === ComputedFunctionName.Subtract || fn === ComputedFunctionName.Divide) return ['cell.width', 2];
    return ['cell.width', 2];
  }

  private addComputedRow(): ViewStruct<ViewState> {
    return HGroup([
      Button({ text: '+ computed', width: 120, height: CONTROL_HEIGHT, titleFontKey: SMALL_FONT, horizontalAlignment: SGHorizontalAlignment.Center })
        .onClick(() => this.addComputed()),
    ]).height(34).focusEntryStrategy(GroupFocusEntryStrategy.Nearest);
  }

  private ensureEditableFixture(): void {
    const sourceFixture = this.getSourceFixture();
    if (!sourceFixture) return;
    if (!this.editableFixture || this.editableFixture.name !== sourceFixture.name) {
      this.editableFixture = cloneConstraintRigFixture(sourceFixture);
      this.fragmentWidth = this.editableFixture.style.width;
      this.fragmentHeight = this.editableFixture.style.height;
      this.updateFragment();
    } else if (!this.constraintStyleKey) {
      this.updateFragment();
    }
  }

  private getFixture(): IConstraintRigFixture {
    if (!this.editableFixture) {
      this.editableFixture = cloneConstraintRigFixture(this.getSourceFixture()!);
      this.fragmentWidth = this.editableFixture.style.width;
      this.fragmentHeight = this.editableFixture.style.height;
      this.updateFragment();
    }
    return this.editableFixture;
  }

  private getSourceFixture(): IConstraintRigFixture | undefined {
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
    this.constraintStyleKey = '';
    this.currentFragmentJson = '';
    this.exportText = '';
    this.ensureEditableFixture();
  }

  private addConstraint(): void {
    if (this.isInlineConstraintFixture()) {
      this.addInlineConstraint(createDefaultConstraint());
    } else {
      const constraints = this.ensureConstraints();
      constraints.push(createDefaultConstraint());
    }
    this.updateFragment();
  }

  private removeConstraint(index: number): void {
    if (this.isInlineConstraintFixture()) {
      const binding = this.getInlineConstraintBindings()[index];
      if (!binding) return;
      this.clearInlineConstraintBinding(binding);
    } else {
      const constraints = this.ensureConstraints();
      if (constraints.length === 0) return;
      constraints.splice(index, 1);
    }
    this.updateFragment();
  }

  private moveConstraint(index: number, direction: number): void {
    if (this.isInlineConstraintFixture()) {
      return;
    }
    const constraints = this.ensureConstraints();
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= constraints.length) return;
    const current = constraints[index];
    constraints[index] = constraints[nextIndex];
    constraints[nextIndex] = current;
    this.updateFragment();
  }

  private setFragmentSize(width: number, height: number): void {
    this.fragmentWidth = Math.max(240, width);
    const useAutoHeight = Boolean(this.getFixture().style.contentHeightAnchorViewId);
    this.fragmentHeight = useAutoHeight ? Math.max(0, height) : Math.max(160, height);
    const style = this.getFixture().style;
    style.width = this.fragmentWidth;
    style.height = this.fragmentHeight;
    this.updateFragment();
  }

  private toggleFocus(): void {
    this.fragmentFocused = !this.fragmentFocused;
    this.updateFragment();
  }

  private exportFixture(): void {
    this.exportText = this.currentFragmentJson;
    console.info('[FragmentConstraintEditor] Exported fragment JSON:', this.exportText);
    this.updateFragment();
  }

  private updateFragment(): void {
    if (!this.editableFixture) return;
    const nextVersion = this.styleVersion + 1;
    const key = `constraintRig.${this.fixtureIndex}.${nextVersion}`;
    const fragmentJson = this.createFragmentJsonBlob();

    this.styleVersion = nextVersion;
    this.currentFragmentJson = JSON.stringify(fragmentJson);
    (this.appConfig as AppConfig).set(key, fragmentJson as unknown as Record<string, unknown>, false);
    (this.appConfig as AppConfig).resetCache();
    this.constraintStyleKey = key;
  }

  private createFragmentJsonBlob(): Record<string, unknown> {
    const style = JSON.parse(JSON.stringify(this.editableFixture!.style)) as Record<string, unknown>;
    style.width = this.fragmentWidth;
    style.height = this.fragmentHeight;
    return style;
  }

  private ensureConstraints(): IConstraintRule[] {
    const fixture = this.getFixture();
    const dataMap = fixture.style._dataMap;
    if (!dataMap) {
      fixture.style._dataMap = { view: {}, data: {}, fn: {}, constraints: [] };
    } else if (!dataMap.constraints) {
      dataMap.constraints = [];
    }
    return fixture.style._dataMap!.constraints!;
  }

  private getEditableConstraintRules(): EditableConstraintRule[] {
    if (this.isInlineConstraintFixture()) {
      return this.getInlineConstraintBindings().map((binding) => ({
        rule: binding.rule,
        inlineBinding: binding,
      }));
    }
    return this.ensureConstraints().map((rule) => ({ rule }));
  }

  private updateRule(editableRule: EditableConstraintRule): void {
    if (editableRule.inlineBinding) {
      this.setInlineConstraintBinding(editableRule.inlineBinding, editableRule.rule);
    }
    this.updateFragment();
  }

  private isInlineConstraintFixture(): boolean {
    const fixture = this.getFixture();
    if (fixture.style._dataMap?.constraints) {
      return false;
    }
    return this.getInlineConstraintBindings().length > 0;
  }

  private getInlineConstraintBindings(): InlineConstraintBinding[] {
    const baseViews = this.getBaseViewStyles();
    const bindings: InlineConstraintBinding[] = [];
    for (const viewStyle of baseViews) {
      const viewId = this.viewIdForStyle(viewStyle);
      if (!viewId) continue;
      this.addInlineConstraintBinding(bindings, viewStyle, viewId, ConstraintProperty.X);
      this.addInlineConstraintBinding(bindings, viewStyle, viewId, ConstraintProperty.Y);
      this.addInlineConstraintBinding(bindings, viewStyle, viewId, ConstraintProperty.Width);
      this.addInlineConstraintBinding(bindings, viewStyle, viewId, ConstraintProperty.Height);
      const translation = viewStyle.translation;
      if (Array.isArray(translation)) {
        this.addInlineConstraintBinding(bindings, viewStyle, viewId, 'translation', 0);
        this.addInlineConstraintBinding(bindings, viewStyle, viewId, 'translation', 1);
      }
    }
    return bindings;
  }

  private addInlineConstraintBinding(
    bindings: InlineConstraintBinding[],
    viewStyle: FragmentViewStyle,
    viewId: string,
    field: ConstraintField,
    translationIndex?: 0 | 1
  ): void {
    const value = field === 'translation'
      ? (Array.isArray(viewStyle.translation) ? viewStyle.translation[translationIndex ?? 0] : undefined)
      : viewStyle[field];
    if (!this.isConstraintExpression(value)) return;
    const fieldKey = field === 'translation'
      ? translationIndex === 0 ? 'translation.0' : 'translation.1'
      : field;
    const rule = this.parseInlineConstraintRule(value, fieldKey, viewId);
    if (!rule) return;
    bindings.push({ viewStyle, field, translationIndex, rule });
  }

  private getBaseViewStyles(): FragmentViewStyle[] {
    const baseViews = this.getFixture().style.views?.base;
    return Array.isArray(baseViews) ? baseViews as FragmentViewStyle[] : [];
  }

  private viewIdForStyle(viewStyle: FragmentViewStyle): string {
    return typeof viewStyle.id === 'string' ? viewStyle.id : '';
  }

  private isConstraintExpression(value: unknown): value is string {
    return typeof value === 'string' && /^\s*\{\{\s*constraint\.[\s\S]+\}\}\s*$/.test(value);
  }

  private parseInlineConstraintRule(value: string, fieldKey: string, viewId: string): IConstraintRule | undefined {
    const expression = value.trim().slice(2, -2).trim();
    if (!expression.startsWith('constraint.')) return undefined;
    const functionExpression = expression.slice('constraint.'.length);
    const openParenIndex = functionExpression.indexOf('(');
    const closeParenIndex = functionExpression.lastIndexOf(')');
    if (openParenIndex <= 0 || closeParenIndex !== functionExpression.length - 1) return undefined;

    const fn = functionExpression.slice(0, openParenIndex).trim() as ConstraintFunctionName;
    const argsString = functionExpression.slice(openParenIndex + 1, closeParenIndex);
    const args: ParsedConstraintArg[] = [];
    if (argsString.trim() !== '') {
      const rawArgs: string[] = splitConstraintArgs(argsString);
      for (const rawArg of rawArgs) {
        args.push(parseConstraintArg(rawArg));
      }
    }
    const parsed = this.extractInlineOptions(args);
    const constraintArgs = parsed.args;
    const property = this.inlineConstraintPropertyForField(fieldKey, fn);

    if (fn === ConstraintFunctionName.Pin) {
      const target = this.parseInlineEdgeRef(String(constraintArgs[1] ?? 'cell.left'));
      const rule = this.createRule(viewId, property, fn, [target.id, String(constraintArgs[0] ?? 'left'), target.edge, this.numberArg(constraintArgs, 2, 0)]);
      this.setInlineOptions(rule, parsed.options, constraintArgs[3]);
      return rule;
    }
    if (fn === ConstraintFunctionName.FillX || fn === ConstraintFunctionName.FillY) {
      const startDefault = fn === ConstraintFunctionName.FillX ? 'left' : 'top';
      const endDefault = fn === ConstraintFunctionName.FillX ? 'cell.right' : 'cell.bottom';
      const startTarget = this.parseInlineStartEdgeRef(String(constraintArgs[0] ?? startDefault), viewId);
      const endTarget = this.parseInlineEdgeRef(String(constraintArgs[1] ?? endDefault));
      const rule = this.createRule(viewId, property, fn, [startTarget.id, startTarget.edge, endTarget.id, endTarget.edge, this.numberArg(constraintArgs, 2, 0), this.numberArg(constraintArgs, 3, 0)]);
      this.setInlineOptions(rule, parsed.options, constraintArgs[4]);
      return rule;
    }
    if (fn === ConstraintFunctionName.Inset) {
      const rule = this.createRule(viewId, property, fn, [String(constraintArgs[0] ?? 'cell'), this.numberArg(constraintArgs, 1, 0), this.numberArg(constraintArgs, 2, 0), this.numberArg(constraintArgs, 3, 0), this.numberArg(constraintArgs, 4, 0)]);
      this.setInlineOptions(rule, parsed.options, constraintArgs[5]);
      return rule;
    }
    if (fn === ConstraintFunctionName.MatchSize) {
      const rule = this.createRule(viewId, property, fn, [String(constraintArgs[0] ?? 'cell')]);
      this.setInlineOptions(rule, parsed.options, constraintArgs[1]);
      return rule;
    }
    if (fn === ConstraintFunctionName.MatchFrame) {
      const rule = this.createRule(viewId, property, fn, [String(constraintArgs[0] ?? 'cell'), this.numberArg(constraintArgs, 1, 0), this.numberArg(constraintArgs, 2, 0), this.numberArg(constraintArgs, 3, 0), this.numberArg(constraintArgs, 4, 0)]);
      this.setInlineOptions(rule, parsed.options, constraintArgs[5]);
      return rule;
    }
    if (fn === ConstraintFunctionName.AspectRatio) {
      const ruleArgs: Array<number | string> = [this.numberArg(constraintArgs, 0, 1)];
      if (typeof constraintArgs[1] === 'string') {
        ruleArgs.push(constraintArgs[1]);
        const rule = this.createRule(viewId, property, fn, ruleArgs);
        this.setInlineOptions(rule, parsed.options, constraintArgs[2]);
        return rule;
      }
      const rule = this.createRule(viewId, property, fn, ruleArgs);
      this.setInlineOptions(rule, parsed.options, constraintArgs[1]);
      return rule;
    }
    return undefined;
  }

  private inlineConstraintPropertyForField(fieldKey: string, fn: ConstraintFunctionName): ConstraintProperty {
    if (fieldKey === 'translation.0' || fieldKey === ConstraintProperty.X) {
      return fn === ConstraintFunctionName.FillX ? ConstraintProperty.Width : ConstraintProperty.X;
    }
    if (fieldKey === 'translation.1' || fieldKey === ConstraintProperty.Y) {
      return fn === ConstraintFunctionName.FillY ? ConstraintProperty.Height : ConstraintProperty.Y;
    }
    if (fieldKey === ConstraintProperty.Width) return ConstraintProperty.Width;
    if (fieldKey === ConstraintProperty.Height) return ConstraintProperty.Height;
    return ConstraintProperty.X;
  }

  private parseInlineEdgeRef(ref: string): { id: string; edge: string } {
    const parts = ref.split('.');
    return {
      id: parts[0] || 'cell',
      edge: parts[1] || 'left',
    };
  }

  private parseInlineStartEdgeRef(ref: string, viewId: string): { id: string; edge: string } {
    if (ref.includes('.')) {
      return this.parseInlineEdgeRef(ref);
    }
    return { id: viewId, edge: ref };
  }

  private numberArg(args: ConstraintArg[], index: number, defaultValue: number): number {
    const arg = args[index];
    return typeof arg === 'number' && !isNaN(arg) ? arg : defaultValue;
  }

  private createRule(viewId: string, property: ConstraintProperty, fn: ConstraintFunctionName, args: Array<number | string>): IConstraintRule {
    return { viewId, property, fn, args };
  }

  private extractInlineOptions(args: ConstraintArg[]): { args: ConstraintArg[]; options?: ParsedConstraintOptions } {
    if (args.length === 0) {
      return { args };
    }
    const lastArg = args[args.length - 1];
    if (typeof lastArg !== 'object' || lastArg === null || Array.isArray(lastArg)) {
      return { args };
    }
    return { args: args.slice(0, args.length - 1), options: lastArg };
  }

  private setInlineOptions(rule: IConstraintRule, options: ParsedConstraintOptions | undefined, legacyPriority: unknown): void {
    if (options) {
      const nextOptions = {
        priority: this.optionNumber(options.priority),
        min: this.optionNumber(options.min),
        max: this.optionNumber(options.max),
      };
      if (nextOptions.priority !== undefined || nextOptions.min !== undefined || nextOptions.max !== undefined) {
        rule.options = nextOptions;
      }
    }
    if (typeof legacyPriority === 'number' && !isNaN(legacyPriority)) {
      if (!rule.options) {
        rule.options = {};
      }
      rule.options.priority = legacyPriority;
    }
  }

  private optionNumber(value: unknown): number | undefined {
    return typeof value === 'number' && !isNaN(value) ? value : undefined;
  }

  private setConstraintOption(rule: IConstraintRule, key: 'priority' | 'min' | 'max', value: number | undefined): void {
    if (value === undefined) {
      if (!rule.options) return;
      delete rule.options[key];
      if (rule.options.priority === undefined && rule.options.min === undefined && rule.options.max === undefined) {
        delete rule.options;
      }
      return;
    }
    if (!rule.options) {
      rule.options = {};
    }
    rule.options[key] = key === 'priority' ? Math.round(value) : value;
    this.reconcileConstraintBounds(rule, key);
  }

  private reconcileConstraintBounds(rule: IConstraintRule, changedKey: 'priority' | 'min' | 'max'): void {
    if (!rule.options || rule.options.min === undefined || rule.options.max === undefined || rule.options.min <= rule.options.max) {
      return;
    }
    if (changedKey === 'min') {
      rule.options.max = rule.options.min;
    } else if (changedKey === 'max') {
      rule.options.min = rule.options.max;
    }
  }

  private setInlineConstraintBinding(binding: InlineConstraintBinding, rule: IConstraintRule): void {
    this.clearInlineConstraintBinding(binding);
    this.addInlineConstraint(rule);
  }

  private addInlineConstraint(rule: IConstraintRule): void {
    const viewStyle = this.findInlineViewStyle(rule.viewId);
    if (!viewStyle) return;
    const expression = createInlineConstraintExpression(rule);
    if (!expression) return;
    if (rule.fn === ConstraintFunctionName.Inset || rule.property === ConstraintProperty.X) {
      this.setInlineTranslationConstraint(viewStyle, 0, expression);
    } else if (rule.property === ConstraintProperty.Y) {
      this.setInlineTranslationConstraint(viewStyle, 1, expression);
    } else {
      viewStyle[rule.property] = expression;
    }
  }

  private clearInlineConstraintBinding(binding: InlineConstraintBinding): void {
    if (binding.field === 'translation') {
      const translation = Array.isArray(binding.viewStyle.translation) ? [...binding.viewStyle.translation] : [0, 0];
      translation[binding.translationIndex ?? 0] = 0;
      binding.viewStyle.translation = translation;
      return;
    }
    delete binding.viewStyle[binding.field];
  }

  private findInlineViewStyle(viewId: string): FragmentViewStyle | undefined {
    return this.getBaseViewStyles().find((viewStyle) => this.viewIdForStyle(viewStyle) === viewId);
  }

  private setInlineTranslationConstraint(viewStyle: FragmentViewStyle, axis: 0 | 1, expression: string): void {
    const translation = Array.isArray(viewStyle.translation) ? [...viewStyle.translation] : [0, 0];
    translation[axis] = expression;
    viewStyle.translation = translation;
  }

  private ensureComputed(): IComputedVariable[] {
    const fixture = this.getFixture();
    const dataMap = fixture.style._dataMap;
    if (!dataMap) {
      fixture.style._dataMap = { view: {}, data: {}, fn: {}, constraints: [], computed: [] };
    } else if (!dataMap.computed) {
      dataMap.computed = [];
    }
    return fixture.style._dataMap!.computed!;
  }

  private addComputed(): void {
    const computed = this.ensureComputed();
    computed.push({ name: `value${computed.length + 1}`, fn: ComputedFunctionName.Add, args: ['cell.width', 0] });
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
      return evaluateFragmentComputed(this.getFixture().style._dataMap?.computed, this.getFixture().data, undefined, {
        cellWidth: this.fragmentWidth,
        cellHeight: this.fragmentHeight,
        viewStatus: this.fragmentFocused ? ViewStatus.Focused : ViewStatus.Normal,
      });
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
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

}
