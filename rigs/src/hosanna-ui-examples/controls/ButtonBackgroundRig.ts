// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ButtonBackgroundRigViewStruct, ButtonBackgroundRig } from '@hs-generated/hosanna-ui-examples/controls/ButtonBackgroundRig-generated-struct';

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

export { ButtonBackgroundRigViewStruct, ButtonBackgroundRig }

import { ViewState, ViewStruct, FocusEvent } from '@hs-src/hosanna-ui/views/lib/view-api';


import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { Button, ButtonView } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { ISGNNode, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
// import { HGroup } from '@hs-src/hosanna-ui/src/hosanna-ui/views/groups/HGroup';
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ButtonBackgroundRigState extends ViewState {
}

@view('ButtonBackgroundRig')
export class ButtonBackgroundRigView extends BaseExampleScreenView<ButtonBackgroundRigState> {
  @state private activationCount = 0;
  @state private wide = false;
  @state private rendererAudit = 'Waiting for button renderers';
  private auditTimer?: ReturnType<typeof setInterval>;

  override onAppear(): void {
    super.onAppear();
    this.auditTimer = setInterval(() => this.updateRendererAudit(), 500);
  }

  override onDisappear(): void {
    if (this.auditTimer !== undefined) clearInterval(this.auditTimer);
    this.auditTimer = undefined;
    super.onDisappear();
  }

  private countRenderers(node: ISGNNode): { assets: number; effects: number } {
    const kind = node.subtype();
    const counts = { assets: kind === 'Poster' || kind === 'MaskGroup' ? 1 : 0,
      effects: node.hasField('effect') && (node as ISGNRectangle).effect ? 1 : 0 };
    for (let i = 0; i < node.getChildCount(); i++) {
      const child = this.countRenderers(node.getChild(i));
      counts.assets += child.assets;
      counts.effects += child.effects;
    }
    return counts;
  }

  private updateRendererAudit(): void {
    const reports: string[] = [];
    for (const id of ['effectButton', 'hybridButton', 'imageButton']) {
      const button = this.getSubView<ButtonView>(id, true);
      const renderer = button?.getSubView('backgroundImage', true)?.renderer;
      if (renderer) {
        const count = this.countRenderers(renderer);
        reports.push(`${id}: images=${count.assets} effects=${count.effects}`);
      }
    }
    const report = reports.join(' | ');
    if (report !== this.rendererAudit) this.rendererAudit = report;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Spacer({ height: 100 }),
        Label({ text: '#1551 Follow: native Effects / hybrid / generated image', width: 1400, height: 40, color: '#FFFFFFFF', fontKey: 'Medium,28' }),
        HGroup([
          Button({ id: 'effectButton', text: 'Follow', width: this.wide ? 400 : 296, height: 80 })
            .styleKey('controls.Button.pr1551ButtonNative').isInitialFocus()
            .onClick(() => this.activationCount++),
          Button({ id: 'hybridButton', text: 'Follow', width: this.wide ? 400 : 296, height: 80 })
            .styleKey('controls.Button.pr1551ButtonHybrid').onClick(() => this.activationCount++),
          Button({ id: 'imageButton', text: 'Follow', width: this.wide ? 400 : 296, height: 80 })
            .styleKey('controls.Button.pr1551ButtonImage').onClick(() => this.activationCount++),
        ]).itemSpacing(40),
        Button({ id: 'shadowImageButton', text: 'GENERATED SHADOW', width: 710, height: 80, backgroundImageStyleKey: 'buttonShadowFigmaDeep' })
          .styleKey('controls.Button.rokuShadowDiagnostic').onClick(() => this.activationCount++),
        HGroup([
          Button({ id: 'playButton' }).height(64).text('Resize').width(200)
            .onClick(() => { this.wide = !this.wide; this.activationCount++; }),
          Button({ id: 'restart' })
            .height(64)
            .collapsed(true)
            .text('Restart')
            .width(200),
        ]),
        HGroup([
          Button({ id: 'playButton2' }).height(64).text('Continue').width(200),
          Button({ id: 'restart2' })
            .height(64)
            .collapsed(true)
            .text('Restart')
            .width(200),
        ])
          .onFocus((event: FocusEvent) => {
            event.nextFocusId = 'playButton2';
          })
      ]).translation([300, 100])

        .itemSpacing(30),
      Label({ id: 'buttonBackgroundAudit', text: this.rendererAudit, width: 1560, height: 45, color: '#FFFFFFFF', fontKey: 'Medium,20' }).translation([220, 850]),
      Label({
        id: 'buttonActivationStatus',
        text: `Activated: ${this.activationCount}`,
      }).translation([300, 760]),
    ];
  }
}
