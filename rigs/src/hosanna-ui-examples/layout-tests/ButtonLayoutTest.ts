// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ButtonLayoutTestViewStruct, ButtonLayoutTest } from '@hs-generated/hosanna-ui-examples/layout-tests/ButtonLayoutTest-generated-struct';

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

export { ButtonLayoutTestViewStruct, ButtonLayoutTest }
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button, ButtonEvent, ButtonView } from '@hs-src/hosanna-ui/views/controls/Button';
import { TextInput } from '@hs-src/hosanna-ui/views/controls/TextInput';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import type { IFocusable, INextFocusResolutionEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ButtonLayoutTestState extends ViewState {
}

@view('ButtonLayoutTest')
export class ButtonLayoutTestView extends BaseExampleScreenView<ButtonLayoutTestState> {

  private _width = 600;
  private _height = 400;
  private title: string = 'Keyboard Input';
  private message: string = 'Enter text using the keyboard below';
  private _padding = 20;

  @state focusId = 'keysGroup';

  private keyBlocks = [
    {
      rows: [
        {
          keys: [
            { label: '1', value: '1' },
            { label: '2', value: '2' },
            { label: '3', value: '3' },
          ]
        },
        {
          keys: [

            { label: '4', value: '4' },
            { label: '5', value: '5' },
            { label: '6', value: '6' },
          ],
        },
        {
          keys: [
            { label: '7', value: '7' },
            { label: '8', value: '8' },
            { label: '9', value: '9' }
          ],
        },
        {
          keys: [
            { label: '0', value: '0' },
          ],
        },
      ],
    },
    {
      rows: [
        {
          keys: [
            { label: 'Q', value: 'Q' },
            { label: 'W', value: 'W' },
            { label: 'E', value: 'E' },
            { label: 'R', value: 'R' },
            { label: 'T', value: 'T' },
            { label: 'Y', value: 'Y' },
            { label: 'U', value: 'U' },
            { label: 'I', value: 'I' },
            { label: 'O', value: 'O' },
            { label: 'P', value: 'P' },
          ],
        },
        {
          keys: [
            { label: 'A', value: 'A' },
            { label: 'S', value: 'S' },
            { label: 'D', value: 'D' },
            { label: 'F', value: 'F' },
            { label: 'G', value: 'G' },
            { label: 'H', value: 'H' },
            { label: 'J', value: 'J' },
            { label: 'K', value: 'K' },
            { label: 'L', value: 'L' },
          ],
        },
        {
          keys: [
            { label: 'Z', value: 'Z' },
            { label: 'X', value: 'X' },
            { label: 'C', value: 'C' },
            { label: 'V', value: 'V' },
            { label: 'B', value: 'B' },
            { label: 'N', value: 'N' },
            { label: 'M', value: 'M' },
          ],
        },
      ],
    },
  ];

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this._width;
    const height = this._height;
    const padding = this._padding;
    const keyWidth = 80;
    const keyHeight = 50;
    const keyBlockSpacing = 20;
    const keyBlocks = this.keyBlocks;

    return [
      Group([
        Rectangle({ includeInLayout: true }).size(width, height).color('#aaaaaaff'),
        VGroup([
          Label({ text: this.title }).size(width, 50),
          Rectangle({ includeInLayout: true })
            .size(width - 2 * padding, 1)
            .color('#333333'),
          Label({ text: this.message, includeInLayout: true, wrap: false }).size(width, 50),
          TextInput({ text: '', includeInLayout: true })
            .size(width, 50)
            .placeholderText('keyboard input')
            .backgroundColor('#ffffff33'),
          // .focusedBackgroundColor('#eeeeee'),
          (HGroup)(
            keyBlocks.map((keyBlock) =>
              VGroup(
                keyBlock.rows.map((row) =>
                  HGroup(
                    row.keys.map((key) =>
                      // Button({ text: key.label, height: 50, width: 50 })
                      Button({ text: key.label, id: key.value })
                        .styleKey('controls.Button.sideMenu')
                        .size(keyWidth, keyHeight)
                        .includeInLayout(true)
                        .customData(key.value)
                        // .includeInLayout(true)
                        .onClick((event: ButtonEvent) => {
                          console.info(event.view.customData as string);
                        }),
                    )
                  ).itemSpacing(3)
                    .includeInLayout(true)
                )
              ).itemSpacing(3)
                .includeInLayout(true)
            )
          )
            .itemSpacing(keyBlockSpacing)
            .includeInLayout(true)
            .onFindNextFocusable((event: INextFocusResolutionEvent): IFocusable | undefined => {
              console.info('HGroupView findNextFocusable');
              const key = (event.originView as ButtonView).customData as string;
              if (key) {
                const index = keyBlocks[1].rows.findIndex((row) => row.keys.some((k) => k.value === key));
                if (index >= 0) {
                  const nextRow = keyBlocks[1].rows[index + 1];
                  if (nextRow) {
                    const nextKey = nextRow.keys.find((k) => k.value === key);
                    if (nextKey) {
                      return this.getSubView(nextKey.value);
                    }
                  }
                }
              }
              return undefined; // or return an IFocusable instance if needed
            })
          ,
          Button({ text: 'Close Keyboard', color: 'red' })
            .styleKey('controls.Button.sideMenu')
            .size(width - 2 * padding, 50)
            .includeInLayout(true)
            .onClick(() => {
              console.info('Close keyboard dialog');
            }),
        ])
          .id('keysGroup')
          .includeInLayout(true)
          .translation([padding, padding]),
      ]).includeInLayout(true),
    ];
  }

  protected override getInitialFocusId() {
    return 'keysGroup';
  }

}
