// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PosterEffectRecipesRigViewStruct, PosterEffectRecipesRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/PosterEffectRecipesRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { PosterEffectRecipesRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/PosterEffectRecipesRig-generated-struct';
export { PosterEffectRecipesRigViewStruct, PosterEffectRecipesRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { FragmentView } from '@hs-src/hosanna-ui/views/controls/FragmentView';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ISGNEffect, ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';

interface RecipeCase {
  id: string;
  title: string;
  classification: string;
  notes: string;
}

@view('PosterEffectRecipesRig')
export class PosterEffectRecipesRigView extends BaseExampleScreenView<PosterEffectRecipesRigState> {
  @state private index = 0;
  @state private midpoint = false;
  @state private capability = 'Checking Effect support';

  override onAppear(): void {
    super.onAppear();
    const poster = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    this.capability = !poster.hasField('effect') ? 'Effect unavailable on this OS'
      : CreateObject<ISGNEffect>('roSGNode', 'Effect').supported ? 'Effect.supported: true' : 'Effect.supported: false';
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const cases = this.appConfig.get<RecipeCase[]>('effectRecipeFixtures.cases');
    if (!cases || cases.length === 0) throw new Error('Effect recipe fixtures are missing');
    const item = cases[this.index];
    const key = `effectRecipeFixtures.cases.${this.index}`;
    return [
      Rectangle({ width: 1920, height: 1080, color: '#394658' }),
      Label({ id: 'effectRecipeTitle', text: `${this.index + 1}/${cases.length} ${item.title}`, width: 1680, height: 70, fontKey: 'LargeBold,38' }).translation([120,80]),
      Label({ id: 'effectRecipeClassification', text: item.classification, width: 1680, height: 50, fontKey: 'Medium,28' }).translation([120,170]),
      Label({ id: 'effectRecipeCapability', text: this.capability, width: 740, height: 40, fontKey: 'Medium,24' }).translation([1060,170]),
      Label({ text: 'Generated/reference', width: 740, height: 50, fontKey: 'Medium,28' }).translation([140,270]),
      Label({ text: 'Effect candidate', width: 740, height: 50, fontKey: 'Medium,28' }).translation([1060,270]),
      FragmentView({ id: `effectRecipeReference-${item.id}`, fragmentStyleKey: `${key}.reference`, width: 700, height: 450, viewStatus: this.midpoint ? ViewStatus.Focused : ViewStatus.Normal }).translation([140,350]),
      FragmentView({ id: `effectRecipeCandidate-${item.id}`, fragmentStyleKey: `${key}.candidate`, width: 700, height: 450, viewStatus: this.midpoint ? ViewStatus.Focused : ViewStatus.Normal }).translation([1060,350]),
      Label({ id: 'effectRecipeNotes', text: item.notes, width: 1680, height: 110, wrap: true, fontKey: 'Medium,26' }).translation([120,810]),
      HGroup([
        Button({ id: 'effectRecipePrevious', text: 'Previous', width: 300, height: 64 }).onClick(() => { this.index = (this.index + cases.length - 1) % cases.length; this.midpoint = false; }),
        Button({ id: 'effectRecipeNext', text: 'Next', width: 300, height: 64 }).isInitialFocus().onClick(() => { this.index = (this.index + 1) % cases.length; this.midpoint = false; }),
        Button({ id: 'effectRecipeMidpoint', text: this.midpoint ? 'Reset position' : 'Move to midpoint', width: 380, height: 64 }).onClick(() => { this.midpoint = !this.midpoint; }),
      ]).itemSpacing(40).translation([120,960]),
    ];
  }
}
