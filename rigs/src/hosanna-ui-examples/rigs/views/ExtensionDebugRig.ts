// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ExtensionDebugRigViewStruct, ExtensionDebugRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ExtensionDebugRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ExtensionDebugRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ExtensionDebugRig-generated-struct';
export { ExtensionDebugRigViewStruct, ExtensionDebugRig };

import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { TextInput, TextInputType, TextInputEvent } from '@hs-src/hosanna-ui/views/controls/TextInput';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { ScrollView, ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('ExtensionDebugRig')
export class ExtensionDebugRigView extends BaseExampleScreenView<ExtensionDebugRigState> {
  @state inputValue = '';

  protected override getViews(): ViewStruct<ViewState>[] {
    const columnSpacing = 40;

    const column1 = VGroup([
      Label({ text: 'Column 1', color: '#ffffff' }).height(36),
      Spacer({ height: 12 }),
      Rectangle({ color: '#333366', width: 280, height: 60 }),
      Spacer({ height: 12 }),
      Button({ text: 'Button A' }).width(200).height(48),
      Spacer({ height: 12 }),
      Group([
        Label({ text: 'Grouped label', color: '#aaffaa' }).height(32),
        Rectangle({ color: '#226622', width: 260, height: 40 }),
      ]),
      Spacer({ height: 12 }),
      Image({
        imageUri: 'pkg:/assets/images/icons/eye@res.png',
        width: 120,
        height: 120,
      }),
      Spacer({ height: 12 }),
      TextInput({
        placeholderText: 'Input 1',
        inputType: TextInputType.Text,
        text: this.inputValue,
        onTextChange: (e: TextInputEvent) => this.setState({ inputValue: e.text }),
      }).width(260).height(56),
    ]).itemSpacing(8);

    const column2 = VGroup([
      Label({ text: 'Column 2', color: '#ffffff' }).height(36),
      Spacer({ height: 12 }),
      Group([
        Label({ text: 'Group: title', color: '#ffaa88' }).height(28),
        Button({ text: 'Inside group' }).width(180).height(44),
        Rectangle({ color: '#664422', width: 240, height: 50 }),
      ]),
      Spacer({ height: 12 }),
      Label({ text: 'Standalone label', color: '#ffffff' }).height(32),
      Spacer({ height: 12 }),
      Rectangle({ color: '#444477', width: 280, height: 70 }),
      Spacer({ height: 12 }),
      Image({
        imageUri: 'pkg:/assets/images/icons/information-solid@res.png',
        width: 80,
        height: 80,
      }),
      Spacer({ height: 12 }),
      Button({ text: 'Button B' }).width(220).height(48),
    ]).itemSpacing(8);

    // Column 3: no VGroup — each component positioned with translation (explicit Y for BrightScript)
    const col3Gap = 12;
    const col3Y0 = 0;
    const col3Y1 = col3Y0 + 36 + col3Gap;
    const col3Y2 = col3Y1 + 50 + col3Gap;
    const col3Y3 = col3Y2 + 48 + col3Gap;
    const col3Y4 = col3Y3 + 28 + col3Gap;
    const innerGroupHeight = 28 + 45 + 40;
    const col3Y5 = col3Y4 + innerGroupHeight + col3Gap;
    const col3Y6 = col3Y5 + 56 + col3Gap;
    const column3 = Group([
      Label({ text: 'Column 3', color: '#ffffff' }).height(36).position(0, col3Y0),
      Rectangle({ color: '#663333', width: 260, height: 50 }).position(0, col3Y1),
      Button({ text: 'Button C' }).width(200).height(48).position(0, col3Y2),
      Label({ text: 'Non-grouped', color: '#aaccff' }).height(28).position(0, col3Y3),
      Group([
        Label({ text: 'Grouped block', color: '#ffccaa' }).height(28),
        Rectangle({ color: '#553322', width: 240, height: 45 }),
        Button({ text: 'Group btn' }).width(160).height(40),
      ]).position(0, col3Y4),
      TextInput({
        placeholderText: 'Input 2',
        inputType: TextInputType.Text,
        text: '',
        onTextChange: () => { },
      }).width(260).height(56).position(0, col3Y5),
      Image({
        imageUri: 'pkg:/assets/images/icons/close@res.png',
        width: 64,
        height: 64,
      }).position(0, col3Y6),
    ]).width(280).height(col3Y6 + 64);

    const threeColumns = HGroup([
      column1,
      Spacer({ width: columnSpacing }),
      column2,
      Spacer({ width: columnSpacing }),
      column3,
    ]).itemSpacing(0);

    // Root-level elements outside VGroup/HGroup/ScrollView — positioned with translation only
    const rootX1 = 80;
    const rootX2 = 400;
    const rootX3 = 720;
    const rootYTop = 40;
    const rootYMid = 900;
    const rootGap = 16;

    return [
      Rectangle({ color: '#1a1a2e', width: 1920, height: 1080 }),
      ScrollView([
        VGroup([
          Label({
            text: 'Extension Debug Rig — labels, posters, buttons, inputs, rectangles (grouped & non-grouped)',
            color: '#ffffff',
          }).height(48),
          Spacer({ height: 24 }),
          threeColumns,
        ]).itemSpacing(16),
      ])
        .horizontalAlignment(ScrollHorizontalAlignment.None)
        .verticalAlignment(ScrollVerticalAlignment.Floating)
        .viewportWidth(1200)
        .viewportHeight(800),
      // Standalone root children (no group, no scroll) — for extension hierarchy debugging
      Label({ text: 'Root label 1', color: '#ffffaa' }).height(32).position(rootX1, rootYTop),
      Rectangle({ color: '#335533', width: 140, height: 44 }).position(rootX1, rootYTop + 32 + rootGap),
      Button({ text: 'Root Btn' }).width(120).height(40).position(rootX2, rootYTop),
      Image({
        imageUri: 'pkg:/assets/images/icons/close@res.png',
        width: 48,
        height: 48,
      }).position(rootX2 + 130, rootYTop),
      Label({ text: 'Root label 2', color: '#aaffff' }).height(28).position(rootX3, rootYTop),
      TextInput({
        placeholderText: 'Root input',
        inputType: TextInputType.Text,
        text: '',
        onTextChange: () => { },
      }).width(200).height(48).position(rootX1, rootYMid),
      Rectangle({ color: '#553333', width: 180, height: 50 }).position(rootX2, rootYMid),
    ];
  }
}
