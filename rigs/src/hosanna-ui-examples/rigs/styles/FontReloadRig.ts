// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FontReloadRigViewStruct, FontReloadRig } from '@hs-generated/hosanna-ui-examples/rigs/styles/FontReloadRig-generated-struct';
export { FontReloadRigViewStruct, FontReloadRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label, LabelView } from '@hs-src/hosanna-ui/views/primitives/Label';
import { SimpleLabel, SimpleLabelView } from '@hs-src/hosanna-ui/views/primitives/SimpleLabel';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('FontReloadRig')
export class FontReloadRigView extends BaseExampleScreenView<ViewState> {
  @state private samplesMounted = true;
  @state private preset = 'A';
  @state private result = 'Release samples, apply B, check reuse; then repeat with A.';
  private previousLabel?: LabelView;
  private previousSimpleLabel?: SimpleLabelView;
  private items = [{ id: 'font-reload-item', title: 'DynamicCell: Same alias, new font' }];
  private dataSource = new CollectionViewDataSource([{
    id: 'font-reload-row',
    data: {},
    settingsKey: 'rows.fontReloadProof',
    items: this.items,
  }]);

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({ text: 'Font reload: same alias and pooled views', fontKey: '~theme.fonts.heading-40', translation: [80, 80], width: 1600, height: 60 }),
      HGroup([
        Button({ id: 'fontReloadRelease', text: 'Release samples', width: 300, height: 64 })
          .isInitialFocus(true).onClick(() => this.releaseSamples()),
        Button({ id: 'fontReloadApplyB', text: 'Apply B and reuse', width: 320, height: 64 })
          .onClick(() => this.applyPreset('B')),
        Button({ id: 'fontReloadApplyA', text: 'Apply A and reuse', width: 320, height: 64 })
          .onClick(() => this.applyPreset('A')),
        Button({ id: 'fontReloadInspect', text: 'Check reuse', width: 240, height: 64 })
          .onClick(() => this.inspectReuse()),
      ]).translation([80, 170]).itemSpacing(20),
      Label({ id: 'fontReloadStatus', text: `Preset ${this.preset}; style revision ${this.appConfig.getStyleLayoutRevision()}; mounted ${this.samplesMounted}. ${this.result}`, fontKey: '~theme.fonts.text-regular-24', translation: [80, 260], width: 1700, height: 100, wrap: true }),
      ...(this.samplesMounted ? [
        Label({ id: 'fontReloadLabel', text: 'Label: Same alias, new font', fontKey: 'theme.fonts.fontReloadProof', translation: [80, 390], width: 1500, height: 80 }),
        SimpleLabel({ id: 'fontReloadSimpleLabel', text: 'SimpleLabel: Same alias, new font', fontKey: 'theme.fonts.fontReloadProof', translation: [80, 490], width: 1500, height: 80 }),
        CollectionView({ id: 'fontReloadCollection', dataSource: this.dataSource, translation: [80, 590], width: 1500, height: 140, canReceiveFocus: false }),
      ] : []),
    ];
  }

  private releaseSamples(): void {
    if (!this.samplesMounted) return;
    this.previousLabel = this.getSubView<LabelView>('fontReloadLabel');
    this.previousSimpleLabel = this.getSubView<SimpleLabelView>('fontReloadSimpleLabel');
    this.samplesMounted = false;
    this.result = 'Samples released through the normal view lifecycle. Choose A or B.';
  }

  private applyPreset(preset: string): void {
    if (this.samplesMounted) {
      this.result = 'Release samples before applying the next preset.';
      return;
    }
    const font = this.appConfig.get<string>(`theme.fonts.fontReload${preset}`);
    if (!font) return;
    this.appConfig.updateBranch('theme.fonts.fontReloadProof', font);
    this.appConfig.resetCache();
    this.preset = preset;
    this.samplesMounted = true;
    this.result = 'Same font alias and cell style. Check the rendered samples and reuse.';
  }

  private inspectReuse(): void {
    const label = this.getSubView<LabelView>('fontReloadLabel');
    const simpleLabel = this.getSubView<SimpleLabelView>('fontReloadSimpleLabel');
    this.result = `Pooled Label: ${label !== undefined && label === this.previousLabel}; SimpleLabel: ${simpleLabel !== undefined && simpleLabel === this.previousSimpleLabel}.`;
  }

  override onUnmount(): void {
    const font = this.appConfig.get<string>('theme.fonts.fontReloadA');
    if (font) {
      this.appConfig.updateBranch('theme.fonts.fontReloadProof', font);
      this.appConfig.resetCache();
    }
    this.previousLabel = undefined;
    this.previousSimpleLabel = undefined;
    super.onUnmount();
  }
}
