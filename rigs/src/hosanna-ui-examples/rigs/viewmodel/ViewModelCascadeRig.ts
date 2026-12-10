// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewModelCascadeRigViewStruct, ViewModelCascadeRig } from '@hs-generated/hosanna-ui-examples/rigs/viewmodel/ViewModelCascadeRig-generated-struct';

export { ViewModelCascadeRigViewStruct, ViewModelCascadeRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { CascadeScreenViewModel } from './viewmodel-cascade-models';

export type ViewModelCascadeRigState = ViewState;

/**
 * Proves the model side of MVVM: a view holds a screen model, the screen model
 * observes a playback model, and the playback model observes a player. The
 * view reads only its own model; changes two levels down still re-render it.
 *
 * The model runs a self-check on start and prints each result on screen and
 * to the log with the `[VM-CASCADE]` prefix.
 *
 * Play and rewind are handled by the model: play advances the player, rewind
 * asks for focus on the first button. The view has no key handler. Moving
 * focus with the remote is reported to the model and shown on screen.
 */
@view('ViewModelCascadeRig')
export class ViewModelCascadeRigView extends BaseExampleScreenView<ViewModelCascadeRigState> {
  override viewModel = this.createViewModel();

  private renderCount = 0;

  protected override createViewModel(): CascadeScreenViewModel {
    return new CascadeScreenViewModel();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    this.renderCount++;
    const vm = this.viewModel;
    const checkLines = vm.checkLines;

    return [
      VGroup([
        Label({
          id: 'viewModelCascadeTitle',
          text: 'ViewModel cascade: view -> screen model -> playback model -> player',
          width: 1700,
          height: 44,
        }),
        Label({
          id: 'viewModelCascadeHeadline',
          text: `Now playing: ${vm.headline}`,
          width: 1700,
          height: 40,
        }),
        Label({
          id: 'viewModelCascadeCounts',
          text: `Cascades received: ${vm.cascadeCount}   Renders: ${this.renderCount}   Keys handled by model: ${vm.keyCount}   Focus reported: ${vm.reportedFocus}`,
          width: 1700,
          height: 36,
        }),
        HGroup([
          Button({ id: 'viewModelCascadeAdvance', text: 'Advance 10s', width: 260, height: 54 })
            .onClick(() => { vm.advance(); }),
          Button({ id: 'viewModelCascadeRename', text: 'Rename title', width: 260, height: 54 })
            .onClick(() => { vm.renameTitle(); }),
          Button({ id: 'viewModelCascadeSwap', text: 'Swap player', width: 260, height: 54 })
            .onClick(() => { vm.swapPlayer(); }),
          Button({ id: 'viewModelCascadeClear', text: 'Clear player', width: 260, height: 54 })
            .onClick(() => { vm.clearPlayer(); }),
          Button({ id: 'viewModelCascadeRecheck', text: 'Run self-check', width: 280, height: 54 })
            .onClick(() => { vm.runSelfCheck(); }),
          Button({ id: 'viewModelCascadeFocusSwap', text: 'Focus "Swap"', width: 260, height: 54 })
            .onClick(() => { vm.focusOn('viewModelCascadeSwap'); }),
        ]).itemSpacing(12),
        Label({
          id: 'viewModelCascadeSummary',
          text: `Self-check: ${vm.passedCount} passed, ${vm.failedCount} failed`,
          color: vm.failedCount === 0 && vm.passedCount > 0 ? '#68d391' : '#fc8181',
          width: 1700,
          height: 40,
        }),
        Label({
          id: 'viewModelCascadeChecks',
          text: checkLines.length > 0 ? checkLines.join('\n') : '(self-check has not run)',
          wrap: true,
          width: 1700,
          height: 740,
        }),
      ])
        .itemSpacing(10)
        .translation([80, 60]),
    ];
  }
}
