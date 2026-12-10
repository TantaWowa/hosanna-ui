// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { StateAnimationRigViewStruct, StateAnimationRig } from '@hs-generated/hosanna-ui-examples/rigs/animation/StateAnimationRig-generated-struct';
export { StateAnimationRigViewStruct, StateAnimationRig };
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button, ButtonView } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { colorsEqual } from '@hs-src/hosanna-bridge-core/color';
import { ISGNPoster, ISGNLabel } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('StateAnimationRig')
export class StateAnimationRigView extends BaseExampleScreenView<ViewState> {
  @inject() private systemService!: ISystemService;
  @state private selected = false;
  @state private destinationStatus = ViewStatus.Normal;
  @state private report = 'Choose a state below. Each completed transition reports its observed points and rate.';
  @state private previousReport = '';
  private sampler?: ReturnType<typeof setInterval>;
  private lastStatus = 'normal';
  private lastOpacity = -1;
  private lastScale = -1;
  private lastLabel = -1;
  private lastTranslation = 0;
  private lastBackgroundColor: number | string = 0;
  private lastTextColor: number | string = 0;
  private startedAt = 0;
  private lastPointAt = 0;
  private points = 0;
  private measuring = false;
  private fromStatus = 'normal';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [VGroup([
      Label({ text: 'Configured state animations', width: 1700, height: 60, fontKey: 'Medium,40' }),
      Label({ text: 'Blue: normal  /  Cyan: focused  /  Purple: selected  /  Orange: selectedFocused', width: 1700, height: 45, fontKey: 'Medium,26' }),
      Label({ text: 'Left/Right moves focus; Down/Up switches rows. Card OK toggles selection. All transitions: 250ms.', width: 1700, height: 40, fontKey: 'Medium,24' }),
      HGroup([
        Group([Button({ id: 'stateAnimationCard', text: this.selected ? 'SELECTED — OK to clear' : 'CARD — OK to select', width: 680, height: 180,
          styleKey: 'controls.Button.stateAnimationProof', viewStatus: this.destinationStatus, scaleRotateCenter: [340, 90] })
          .onClick(() => {
            this.selected = !this.selected;
            this.destinationStatus = this.selected ? ViewStatus.FocusSelected : ViewStatus.Focused;
          })
          .onFocus(() => { this.destinationStatus = this.selected ? ViewStatus.FocusSelected : ViewStatus.Focused; })
          .onBlur(() => { this.destinationStatus = this.selected ? ViewStatus.Selected : ViewStatus.Normal; })
          .onInputEvent(event => this.navigate(event, Key.Down, 'stateAnimationNormal'))]).size(820, 210),
        Button({ id: 'stateAnimationPark', text: 'Outside card (blur)', width: 300, height: 64 }).isInitialFocus()
          .onFocus(() => { this.destinationStatus = this.selected ? ViewStatus.Selected : ViewStatus.Normal; })
          .onInputEvent(event => this.navigate(event, Key.Down, 'stateAnimationNormal')),
      ]).itemSpacing(100),
      Label({ id: 'stateAnimationStatus', text: `Destination state: ${this.destinationStatus === ViewStatus.FocusSelected ? 'selectedFocused' : this.destinationStatus}`, width: 1700, height: 50, fontKey: 'Medium,30' }),
      HGroup([
        Button({ id: 'stateAnimationNormal', text: 'Normal', width: 300, height: 65, styleKey: 'controls.Button.stateAnimationDestination', scaleRotateCenter: [150, 32.5] }).onClick(() => this.choose(false, false)).onInputEvent(event => this.navigate(event, Key.Up, 'stateAnimationPark')),
        Button({ id: 'stateAnimationFocused', text: 'Focused', width: 300, height: 65, styleKey: 'controls.Button.stateAnimationDestination', scaleRotateCenter: [150, 32.5] }).onClick(() => this.choose(false, true)).onInputEvent(event => this.navigate(event, Key.Up, 'stateAnimationPark')),
        Button({ id: 'stateAnimationSelected', text: 'Selected', width: 300, height: 65, styleKey: 'controls.Button.stateAnimationDestination', scaleRotateCenter: [150, 32.5] }).onClick(() => this.choose(true, false)).onInputEvent(event => this.navigate(event, Key.Up, 'stateAnimationPark')),
        Button({ id: 'stateAnimationCombined', text: 'Selected + focused', width: 350, height: 65, styleKey: 'controls.Button.stateAnimationDestination', scaleRotateCenter: [175, 32.5] }).onClick(() => this.choose(true, true)).onInputEvent(event => this.navigate(event, Key.Up, 'stateAnimationPark')),
      ]).itemSpacing(30),
      Label({ id: 'stateAnimationReport', text: this.report, width: 1700, height: 90, fontKey: 'Medium,28' }),
      Label({ id: 'stateAnimationPrevious', text: this.previousReport, width: 1700, height: 90, fontKey: 'Medium,26' }),
      Label({ text: '6 animated props: opacity, scale, X position, label opacity, background color, text color.', width: 1700, height: 40, fontKey: 'Medium,22' }),
      Label({ text: 'Approx. rate = observed points / elapsed time. Observer runs every 8ms; this is not display FPS.', width: 1700, height: 40, fontKey: 'Medium,22' }),
      Label({ text: 'Reports update after completion to avoid interrupting the animation with a parent rerender.', width: 1700, height: 40, fontKey: 'Medium,22' }),
    ]).translation([70, 70]).itemSpacing(24)];
  }

  private navigate(event: HsInputEvent, key: Key, targetId: string): void {
    if (event.key !== key) return;
    event.preventDefault = true;
    const target = this.getSubView(targetId, true);
    if (target) this.focusManager.setFocus(target);
  }

  private choose(selected: boolean, focused: boolean): void {
    this.selected = selected;
    this.destinationStatus = focused
      ? (selected ? ViewStatus.FocusSelected : ViewStatus.Focused)
      : (selected ? ViewStatus.Selected : ViewStatus.Normal);
  }

  override onAppear(): void {
    super.onAppear();
    if (this.sampler === undefined) this.sampler = setInterval(() => this.sample(), 8);
  }

  private sample(): void {
    const card = this.getSubView<ButtonView>('stateAnimationCard', true);
    const renderer = card?.renderer;
    const label = card?.getSubViewRenderer<ISGNLabel>('sgLabel');
    const background = card?.getSubViewRenderer<ISGNPoster>('backgroundImage');
    if (!card || !renderer || !label || !background) return;
    const status = this.destinationStatus === ViewStatus.FocusSelected ? 'selectedFocused' : this.destinationStatus;
    const now = this.systemService.now();
    if (status !== this.lastStatus) {
      if (this.measuring) this.finish('interrupted');
      this.fromStatus = this.lastStatus;
      this.lastStatus = status;
      this.startedAt = now;
      this.lastPointAt = now;
      this.points = 0;
      this.measuring = this.lastOpacity >= 0;
    }
    const opacity = renderer.opacity;
    const scale = renderer.scale[0];
    const labelOpacity = label.opacity;
    const translation = renderer.translation[0];
    const backgroundColor = background.blendColor ?? '#FFFFFFFF';
    const textColor = label.color;
    const changed = Math.abs(opacity - this.lastOpacity) > 0.00001
      || Math.abs(scale - this.lastScale) > 0.00001 || Math.abs(labelOpacity - this.lastLabel) > 0.00001
      || Math.abs(translation - this.lastTranslation) > 0.00001
      || !colorsEqual(backgroundColor, this.lastBackgroundColor) || !colorsEqual(textColor, this.lastTextColor);
    if (this.measuring && changed) {
      this.points++;
      this.lastPointAt = now;
    }
    this.lastOpacity = opacity;
    this.lastScale = scale;
    this.lastLabel = labelOpacity;
    this.lastTranslation = translation;
    this.lastBackgroundColor = backgroundColor;
    this.lastTextColor = textColor;
    const targetScale = card.getField('scale') as number[];
    const targetOpacity = card.getField('opacity') as number;
    const targetLabel = card.getField('labelOpacity') as number;
    const targetTranslation = card.getField('translation') as number[];
    if (this.measuring && this.points > 0 && targetScale
      && Math.abs(opacity - targetOpacity) < 0.00001 && Math.abs(scale - targetScale[0]) < 0.00001
      && Math.abs(labelOpacity - targetLabel) < 0.00001
      && Math.abs(translation - targetTranslation[0]) < 0.00001
      && colorsEqual(backgroundColor, card.getField('backgroundColor') as string)
      && colorsEqual(textColor, card.getField('color') as string)) this.finish('completed');
  }

  private finish(outcome: string): void {
    const elapsed = Math.max(1, this.lastPointAt - this.startedAt);
    const rate = Math.round(this.points * 1000 / elapsed);
    this.previousReport = this.report;
    this.report = `${this.fromStatus} -> ${this.lastStatus}: ${outcome} | ${this.points} points in ${elapsed}ms | approx. ${rate} updates/sec | X=${Math.round(this.lastTranslation)}`;
    this.measuring = false;
  }

  private stopSampler(): void {
    if (this.sampler !== undefined) clearInterval(this.sampler);
    this.sampler = undefined;
    this.measuring = false;
  }

  override onDisappear(): void { this.stopSampler(); super.onDisappear(); }
  override onUnmount(): void { this.stopSampler(); super.onUnmount(); }
}
