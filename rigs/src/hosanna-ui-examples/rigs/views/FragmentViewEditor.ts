// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FragmentViewEditorViewStruct, FragmentViewEditor } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentViewEditor-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { FragmentViewEditorState } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentViewEditor-generated-struct';
export { FragmentViewEditorViewStruct, FragmentViewEditor };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { TextInput, TextInputEvent, TextInputType } from '@hs-src/hosanna-ui/views/controls/TextInput';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { GroupFocusEntryStrategy } from '@hs-src/hosanna-ui/views/groups/GroupFocusEntryStrategy';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { IConstraintRigFixture } from './ViewFragmentConstraintFixtures';

const SMALL_FONT = 'pkg:/assets/fonts/Poppins-Regular.ttf, 14';
const CONTROL_HEIGHT = 30;
const ROW_HEIGHT = 38;

type FragmentChildViewEdit = {
  id?: string;
  translation?: number[];
  width?: number;
  height?: number;
};

@view('FragmentViewEditor')
export class FragmentViewEditorView extends BaseView<FragmentViewEditorState> {
  @state fixture?: IConstraintRigFixture;
  @state onChange?: () => void;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Views', width: 470, height: 22, fontKey: SMALL_FONT, color: '#ffffff' }),
        this.header(),
        this.viewScroller(),
      ])
        .width(500)
        .height(390)
        .itemSpacing(8),
    ];
  }

  private header(): ViewStruct<ViewState> {
    return HGroup([
      this.headerLabel('View', 150),
      this.headerLabel('X', 70),
      this.headerLabel('Y', 70),
      this.headerLabel('W', 76),
      this.headerLabel('H', 76),
    ]).itemSpacing(6);
  }

  private headerLabel(text: string, width: number): ViewStruct<ViewState> {
    return Label({ text, width, height: 22, fontKey: SMALL_FONT, color: '#b9c6e8' });
  }

  private viewScroller(): ViewStruct<ViewState> {
    return Group([
      ScrollView([
        VGroup(this.viewRows())
          .itemSpacing(6)
          .focusEntryStrategy(GroupFocusEntryStrategy.Nearest),
      ])
        .id('fragmentViewEditorScroller')
        .width(480)
        .height(298)
        .viewportWidth(480)
        .viewportHeight(298)
        .animationDuration(120),
    ])
      .width(480)
      .height(298)
      .clippingRect([0, 0, 480, 298]);
  }

  private viewRows(): ViewStruct<ViewState>[] {
    const views = this.getBaseViews();
    const rows: ViewStruct<ViewState>[] = [];
    for (let i = 0; i < views.length; i++) {
      rows.push(this.viewRow(views[i], i));
    }
    return rows;
  }

  private viewRow(viewStyle: FragmentChildViewEdit, index: number): ViewStruct<ViewState> {
    const translation = this.getTranslation(viewStyle);
    return HGroup([
      Label({
        text: viewStyle.id ?? `view${index}`,
        width: 150,
        height: CONTROL_HEIGHT,
        fontKey: SMALL_FONT,
        color: '#dfe7ff',
      }),
      this.numberInput(`fragmentView${index}X`, translation[0], 70, (value) => this.setTranslation(viewStyle, 0, value)),
      this.numberInput(`fragmentView${index}Y`, translation[1], 70, (value) => this.setTranslation(viewStyle, 1, value)),
      this.numberInput(`fragmentView${index}Width`, this.numberValue(viewStyle.width), 76, (value) => this.setSize(viewStyle, 'width', value)),
      this.numberInput(`fragmentView${index}Height`, this.numberValue(viewStyle.height), 76, (value) => this.setSize(viewStyle, 'height', value)),
    ])
      .itemSpacing(6)
      .focusEntryStrategy(GroupFocusEntryStrategy.Nearest)
      .height(ROW_HEIGHT);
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

  private isCompleteNumberText(text: string): boolean {
    return /^-?(\d+|\d+\.\d*|\.\d+)$/.test(text);
  }

  private getBaseViews(): FragmentChildViewEdit[] {
    const baseViews = this.fixture?.style.views?.base;
    if (Array.isArray(baseViews)) {
      return baseViews as FragmentChildViewEdit[];
    }
    return [];
  }

  private getTranslation(viewStyle: FragmentChildViewEdit): number[] {
    const translation = viewStyle.translation;
    if (Array.isArray(translation)) {
      return [
        this.numberValue(translation[0]),
        this.numberValue(translation[1]),
      ];
    }
    return [0, 0];
  }

  private setTranslation(viewStyle: FragmentChildViewEdit, index: number, value: number): void {
    const translation = this.getTranslation(viewStyle);
    translation[index] = value;
    viewStyle.translation = translation;
    this.onChange?.();
  }

  private setSize(viewStyle: FragmentChildViewEdit, key: 'width' | 'height', value: number): void {
    viewStyle[key] = Math.max(0, value);
    this.onChange?.();
  }

  private numberValue(value: unknown): number {
    return typeof value === 'number' && !isNaN(value) ? value : 0;
  }
}
